'use strict';

/**
 * نظام الحسابات الاختيارية والأصدقاء بالتوافق المتبادل والمراسلة الخاصة
 * Aghrab Global / أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 *
 * - كلمات المرور مشفّرة بالكامل عبر Node.js scrypt + Salt عشوائي (صفر نصوص واضحة)
 * - لا يمكن إضافة أي شخص أو مراسلته إلا بعد توافق الطرفين معاً داخل المحادثة
 * - جلسات المستخدم موقّعة بـ HMAC-SHA256 داخل Cookie HttpOnly
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('../config');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const ACCOUNTS_PATH = path.join(DATA_DIR, 'accounts.json');
const USER_COOKIE_NAME = 'aghrab_user_sid';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_DM_PER_THREAD = 80;
const MUTUAL_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes to finish registering after agreeing

const USER_SESSION_SECRET = crypto
  .createHash('sha256')
  .update(`aghrab-user-session:${config.IP_HASH_PEPPER || config.ADMIN_PASSWORD || 'local-dev-secret'}`)
  .digest('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexKey] = parts;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hexKey, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function signUserToken(userId) {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', USER_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyUserToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!userId || !Number.isFinite(exp) || Date.now() > exp) return null;
  const expected = crypto
    .createHmac('sha256', USER_SESSION_SECRET)
    .update(`${userId}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig || '', 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return userId;
}

function makeThreadKey(u1, u2) {
  return [String(u1), String(u2)].sort().join('::');
}

class AccountsStore {
  constructor() {
    this.usersById = new Map(); // userId -> user
    this.userIdByUsername = new Map(); // lowerUsername -> userId
    this.threads = new Map(); // threadKey -> Array<dm>
    this.unreadByUser = new Map(); // userId -> Map<friendUserId, count>

    // حالة التوافق المتبادل المؤقتة (في الذاكرة فقط)
    this.roomConsent = new Map(); // roomId -> { socketA, socketB, agreed: Set<socketId>, connectionToken }
    this.pendingConnections = new Map(); // connectionToken -> { socketA, socketB, userIdA, userIdB, expiresAt, linked }

    this.saveTimer = null;
    this.cleanupTimer = setInterval(() => this.cleanupPending(), 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') this.cleanupTimer.unref();

    this.loadFromDisk();
  }

  loadFromDisk() {
    try {
      if (!fs.existsSync(ACCOUNTS_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(ACCOUNTS_PATH, 'utf8'));
      this.importBackup(raw, true);
    } catch {
      // بدء بذاكرة نظيفة
    }
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 2500);
    if (typeof this.saveTimer.unref === 'function') this.saveTimer.unref();
  }

  saveNow() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const payload = JSON.stringify(this.exportBackup(), null, 2);
      const tmp = `${ACCOUNTS_PATH}.tmp`;
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, ACCOUNTS_PATH);
    } catch {
      // استضافة مقروءة فقط — الاستمرار بالذاكرة
    }
  }

  toPublicUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      countryCode: user.countryCode || 'ALL',
      createdAt: user.createdAt
    };
  }

  validateUsername(raw) {
    const clean = String(raw || '').trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      return {
        ok: false,
        errorEn: 'Username must be 3–20 English letters, numbers, or underscore (_).',
        errorAr: 'اسم المستخدم يجب أن يكون 3–20 حرفاً إنجليزياً أو أرقاماً أو (_).'
      };
    }
    return { ok: true, value: clean, lower: clean.toLowerCase() };
  }

  register({ username, displayName, password, countryCode }) {
    const uCheck = this.validateUsername(username);
    if (!uCheck.ok) return uCheck;

    const pass = String(password || '');
    if (pass.length < 6 || pass.length > 64) {
      return {
        ok: false,
        errorEn: 'Password must be between 6 and 64 characters.',
        errorAr: 'كلمة المرور يجب أن تكون بين 6 و64 حرفاً.'
      };
    }

    if (this.userIdByUsername.has(uCheck.lower)) {
      return {
        ok: false,
        errorEn: 'This username is already taken. Choose another one.',
        errorAr: 'اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.'
      };
    }

    const safeDisplay = String(displayName || uCheck.value)
      .trim()
      .replace(/[<>]/g, '')
      .slice(0, 24) || uCheck.value;
    const country = config.sanitizeCountry(countryCode || 'ALL');

    const user = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      username: uCheck.value,
      displayName: safeDisplay,
      countryCode: country.code,
      passwordHash: hashPassword(pass),
      friends: [],
      createdAt: new Date().toISOString()
    };

    this.usersById.set(user.id, user);
    this.userIdByUsername.set(uCheck.lower, user.id);
    this.scheduleSave();

    return { ok: true, user: this.toPublicUser(user), token: signUserToken(user.id) };
  }

  login({ username, password }) {
    const lower = String(username || '').trim().toLowerCase();
    const userId = this.userIdByUsername.get(lower);
    const user = userId ? this.usersById.get(userId) : null;
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return {
        ok: false,
        errorEn: 'Invalid username or password.',
        errorAr: 'اسم المستخدم أو كلمة المرور غير صحيحة.'
      };
    }
    return { ok: true, user: this.toPublicUser(user), token: signUserToken(user.id) };
  }

  getUserFromRequest(req) {
    const cookies = parseCookies(req && req.headers && req.headers.cookie);
    const token = cookies[USER_COOKIE_NAME];
    const userId = verifyUserToken(token);
    if (!userId) return null;
    return this.usersById.get(userId) || null;
  }

  setSessionCookie(res, token) {
    const parts = [
      `${USER_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'SameSite=Lax',
      'Path=/',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    ];
    if (config.IS_PROD) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  clearSessionCookie(res) {
    const parts = [
      `${USER_COOKIE_NAME}=`,
      'HttpOnly',
      'SameSite=Lax',
      'Path=/',
      'Max-Age=0'
    ];
    if (config.IS_PROD) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  // --- التوافق المتبادل داخل المحادثة الثنائية ---
  requestMutualConsent(roomId, socketId, partnerSocketId) {
    let entry = this.roomConsent.get(roomId);
    if (!entry) {
      entry = {
        socketA: socketId,
        socketB: partnerSocketId,
        agreed: new Set(),
        connectionToken: null
      };
      this.roomConsent.set(roomId, entry);
    }
    entry.agreed.add(socketId);

    if (entry.agreed.has(entry.socketA) && entry.agreed.has(entry.socketB)) {
      if (!entry.connectionToken) {
        entry.connectionToken = crypto.randomBytes(16).toString('hex');
        this.pendingConnections.set(entry.connectionToken, {
          roomId,
          socketA: entry.socketA,
          socketB: entry.socketB,
          userIdA: null,
          userIdB: null,
          expiresAt: Date.now() + MUTUAL_TOKEN_TTL_MS,
          linked: false
        });
      }
      return {
        status: 'agreed',
        connectionToken: entry.connectionToken
      };
    }

    return { status: 'waiting_partner' };
  }

  clearRoomConsent(roomId) {
    this.roomConsent.delete(roomId);
  }

  attachAccountToConnection(connectionToken, socketId, userId) {
    const pending = this.pendingConnections.get(String(connectionToken || ''));
    if (!pending || Date.now() > pending.expiresAt) {
      return { ok: false, errorEn: 'Connection offer expired.', errorAr: 'انتهت صلاحية طلب التوافق.' };
    }
    if (!this.usersById.has(userId)) {
      return { ok: false, errorEn: 'Please sign in first.', errorAr: 'يرجى تسجيل الدخول أولاً.' };
    }

    if (pending.socketA === socketId) {
      pending.userIdA = userId;
    } else if (pending.socketB === socketId) {
      pending.userIdB = userId;
    } else if (!pending.userIdA) {
      pending.userIdA = userId;
    } else if (!pending.userIdB && pending.userIdA !== userId) {
      pending.userIdB = userId;
    } else {
      return { ok: false, errorEn: 'Invalid connection participant.', errorAr: 'طرف غير صالح في التوافق.' };
    }

    if (pending.userIdA && pending.userIdB) {
      if (pending.userIdA === pending.userIdB) {
        return { ok: false, errorEn: 'Cannot add yourself as a friend.', errorAr: 'لا يمكنك إضافة نفسك كصديق.' };
      }
      pending.linked = true;
      this.addMutualFriendship(pending.userIdA, pending.userIdB);
      const userA = this.toPublicUser(this.usersById.get(pending.userIdA));
      const userB = this.toPublicUser(this.usersById.get(pending.userIdB));
      return {
        ok: true,
        status: 'friends_linked',
        socketA: pending.socketA,
        socketB: pending.socketB,
        userA,
        userB
      };
    }

    return {
      ok: true,
      status: 'waiting_partner_account',
      partnerSocketId: pending.socketA === socketId ? pending.socketB : pending.socketA
    };
  }

  addMutualFriendship(userIdA, userIdB) {
    const a = this.usersById.get(userIdA);
    const b = this.usersById.get(userIdB);
    if (!a || !b || userIdA === userIdB) return false;
    if (!a.friends.includes(userIdB)) a.friends.unshift(userIdB);
    if (!b.friends.includes(userIdA)) b.friends.unshift(userIdA);
    this.scheduleSave();
    return true;
  }

  areFriends(userIdA, userIdB) {
    const a = this.usersById.get(userIdA);
    return Boolean(a && a.friends.includes(userIdB));
  }

  removeFriend(userId, friendUserId) {
    const a = this.usersById.get(userId);
    const b = this.usersById.get(friendUserId);
    if (a) a.friends = a.friends.filter((id) => id !== friendUserId);
    if (b) b.friends = b.friends.filter((id) => id !== userId);
    this.clearUnread(userId, friendUserId);
    this.clearUnread(friendUserId, userId);
    this.scheduleSave();
    return true;
  }

  getFriendsList(userId, onlineUserIds = new Set()) {
    const user = this.usersById.get(userId);
    if (!user) return [];
    const unreadMap = this.unreadByUser.get(userId);

    return user.friends
      .map((fid) => this.usersById.get(fid))
      .filter(Boolean)
      .map((f) => {
        const key = makeThreadKey(userId, f.id);
        const msgs = this.threads.get(key) || [];
        const last = msgs.length ? msgs[msgs.length - 1] : null;
        return {
          ...this.toPublicUser(f),
          online: onlineUserIds.has(f.id),
          unread: unreadMap ? unreadMap.get(f.id) || 0 : 0,
          lastMessage: last ? last.text.slice(0, 60) : '',
          lastSentAt: last ? last.sentAt : 0
        };
      })
      .sort((x, y) => (y.lastSentAt || 0) - (x.lastSentAt || 0));
  }

  getTotalUnread(userId) {
    const m = this.unreadByUser.get(userId);
    if (!m) return 0;
    let sum = 0;
    for (const v of m.values()) sum += v;
    return sum;
  }

  clearUnread(userId, friendUserId) {
    const m = this.unreadByUser.get(userId);
    if (m) m.delete(friendUserId);
  }

  getThreadMessages(userId, friendUserId) {
    if (!this.areFriends(userId, friendUserId)) return null;
    this.clearUnread(userId, friendUserId);
    const key = makeThreadKey(userId, friendUserId);
    return this.threads.get(key) || [];
  }

  sendDirectMessage(fromUserId, toUserId, cleanText) {
    if (!this.areFriends(fromUserId, toUserId)) {
      return {
        ok: false,
        errorEn: 'You can only message mutual friends.',
        errorAr: 'يمكنك مراسلة الأصدقاء المتوافق معهم فقط.'
      };
    }

    const msg = {
      id: `dm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      fromUserId,
      toUserId,
      text: cleanText,
      sentAt: Date.now()
    };

    const key = makeThreadKey(fromUserId, toUserId);
    let list = this.threads.get(key);
    if (!list) {
      list = [];
      this.threads.set(key, list);
    }
    list.push(msg);
    if (list.length > MAX_DM_PER_THREAD) {
      list.shift();
    }

    let unread = this.unreadByUser.get(toUserId);
    if (!unread) {
      unread = new Map();
      this.unreadByUser.set(toUserId, unread);
    }
    unread.set(fromUserId, (unread.get(fromUserId) || 0) + 1);

    this.scheduleSave();
    return { ok: true, message: msg };
  }

  getStats() {
    let pairs = 0;
    for (const u of this.usersById.values()) {
      pairs += (u.friends || []).length;
    }
    return {
      totalAccounts: this.usersById.size,
      totalFriendships: Math.floor(pairs / 2),
      totalDmThreads: this.threads.size
    };
  }

  exportBackup() {
    const users = Array.from(this.usersById.values());
    const threadsObj = {};
    for (const [k, list] of this.threads.entries()) {
      threadsObj[k] = list.slice(-MAX_DM_PER_THREAD);
    }
    return {
      version: '5.0',
      exportedAt: new Date().toISOString(),
      users,
      threads: threadsObj
    };
  }

  importBackup(payload, skipSave = false) {
    if (!payload || typeof payload !== 'object') return { ok: false };
    if (Array.isArray(payload.users)) {
      for (const u of payload.users) {
        if (!u || !u.id || !u.username || !u.passwordHash) continue;
        const cleanUser = {
          id: String(u.id),
          username: String(u.username),
          displayName: String(u.displayName || u.username),
          countryCode: String(u.countryCode || 'ALL'),
          passwordHash: String(u.passwordHash),
          friends: Array.isArray(u.friends) ? u.friends.map(String) : [],
          createdAt: u.createdAt || new Date().toISOString()
        };
        this.usersById.set(cleanUser.id, cleanUser);
        this.userIdByUsername.set(cleanUser.username.toLowerCase(), cleanUser.id);
      }
    }
    if (payload.threads && typeof payload.threads === 'object') {
      for (const [k, arr] of Object.entries(payload.threads)) {
        if (Array.isArray(arr)) {
          this.threads.set(k, arr.slice(-MAX_DM_PER_THREAD));
        }
      }
    }
    if (!skipSave) this.saveNow();
    return { ok: true };
  }

  cleanupPending() {
    const now = Date.now();
    for (const [tok, p] of this.pendingConnections.entries()) {
      if (now > p.expiresAt) this.pendingConnections.delete(tok);
    }
  }

  destroy() {
    clearInterval(this.cleanupTimer);
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.saveNow();
  }
}

module.exports = {
  AccountsStore,
  USER_COOKIE_NAME,
  verifyUserToken,
  parseCookies
};
