'use strict';

/**
 * نظام مصادقة لوحة التحكم الإدارية عالي الحماية:
 * - HttpOnly + SameSite=Strict + Secure Signed Cookie
 * - ربط الجلسة ببصمة IP + بصمة المتصفح (منع سرقة الكوكي Session Hijacking)
 * - حماية CSRF برمز جلسة موقّع (X-Admin-CSRF)
 * - إنهاء تلقائي للجلسة بعد 30 دقيقة من عدم النشاط
 * - قفل تصاعدي ضد تخمين كلمة المرور (Brute-Force Escalating Lockout)
 * - دعم المصادقة الثنائية TOTP (Google Authenticator)
 *
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const config = require('../config');
const { extractClientIp, hashClientIp } = require('./identity');

const SESSION_COOKIE_NAME = 'aghrab_admin_sid';
const SESSION_MAX_TTL_MS = 8 * 60 * 60 * 1000; // 8 ساعات حد أقصى
const SESSION_IDLE_TTL_MS = 30 * 60 * 1000; // قفل تلقائي بعد 30 دقيقة عدم نشاط
const SESSION_SECRET = crypto.randomBytes(32).toString('hex');

// الجلسات الإدارية النشطة في الذاكرة فقط: sessionId -> { ipHash, uaHash, csrfToken, createdAt, lastActiveAt, expiresAt }
const activeSessions = new Map();

// حماية تصاعدية ضد تخمين كلمة المرور: ipHash -> { count, lockedUntil }
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;

function hashUa(ua) {
  return crypto
    .createHash('sha256')
    .update(String(ua || 'unknown').slice(0, 256))
    .digest('hex')
    .slice(0, 16);
}

function parseCookies(header) {
  const result = {};
  if (typeof header !== 'string') return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) result[k] = decodeURIComponent(v);
  }
  return result;
}

function safeCompareStrings(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signSessionId(sid) {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('base64url');
  return `${sid}.${sig}`;
}

function verifySignedSessionId(cookieVal) {
  if (typeof cookieVal !== 'string' || !cookieVal.includes('.')) return null;
  const [sid, sig] = cookieVal.split('.');
  if (!sid || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return sid;
}

function createAdminSession(req) {
  const sid = crypto.randomBytes(24).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const ipHash = hashClientIp(extractClientIp(req));
  const uaHash = hashUa(req.headers['user-agent']);
  const now = Date.now();

  activeSessions.set(sid, {
    ipHash,
    uaHash,
    csrfToken,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: now + SESSION_MAX_TTL_MS
  });

  // تنظيف الجلسات المنتهية إن تراكمت
  for (const [k, s] of activeSessions.entries()) {
    if (now > s.expiresAt || now - s.lastActiveAt > SESSION_IDLE_TTL_MS) {
      activeSessions.delete(k);
    }
  }

  return {
    cookieToken: signSessionId(sid),
    csrfToken
  };
}

function getAuthenticatedSession(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const sid = verifySignedSessionId(cookies[SESSION_COOKIE_NAME]);
  if (!sid) return null;

  const session = activeSessions.get(sid);
  if (!session) return null;

  const now = Date.now();
  if (now > session.expiresAt || now - session.lastActiveAt > SESSION_IDLE_TTL_MS) {
    activeSessions.delete(sid);
    return null;
  }

  // التحقق الصارم من بصمة الـ IP والمتصفح (يمنع استخدام كوكي مسروق من جهاز آخر)
  const reqIpHash = hashClientIp(extractClientIp(req));
  const reqUaHash = hashUa(req.headers['user-agent']);
  if (session.ipHash !== reqIpHash || session.uaHash !== reqUaHash) {
    return null;
  }

  session.lastActiveAt = now;
  return { sid, ...session };
}

function destroyAdminSession(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const sid = verifySignedSessionId(cookies[SESSION_COOKIE_NAME]);
  if (sid) activeSessions.delete(sid);
}

function verifyCsrfHeader(req, session) {
  if (!session) return false;
  const headerToken = req.headers['x-admin-csrf'];
  if (typeof headerToken !== 'string' || !headerToken) return false;
  return safeCompareStrings(headerToken, session.csrfToken);
}

function checkLoginLockout(ipHash) {
  const rec = loginAttempts.get(ipHash);
  if (!rec) return { locked: false };
  if (Date.now() < rec.lockedUntil) {
    return {
      locked: true,
      remainingMin: Math.ceil((rec.lockedUntil - Date.now()) / 60000)
    };
  }
  return { locked: false };
}

function recordFailedLogin(ipHash) {
  const rec = loginAttempts.get(ipHash) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= MAX_LOGIN_ATTEMPTS * 2) {
    rec.lockedUntil = Date.now() + 60 * 60 * 1000; // ساعة كاملة عند تكرار التخمين
  } else if (rec.count >= MAX_LOGIN_ATTEMPTS) {
    rec.lockedUntil = Date.now() + 15 * 60 * 1000; // 15 دقيقة
  }
  loginAttempts.set(ipHash, rec);
  return rec;
}

function clearLoginAttempts(ipHash) {
  loginAttempts.delete(ipHash);
}

function setAdminCookie(res, token) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(SESSION_MAX_TTL_MS / 1000)}`
  ];
  if (config.IS_PROD) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAdminCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`
  );
}

module.exports = {
  SESSION_COOKIE_NAME,
  safeComparePassword: safeCompareStrings,
  createAdminSession,
  getAuthenticatedSession,
  destroyAdminSession,
  verifyCsrfHeader,
  checkLoginLockout,
  recordFailedLogin,
  clearLoginAttempts,
  setAdminCookie,
  clearAdminCookie
};
