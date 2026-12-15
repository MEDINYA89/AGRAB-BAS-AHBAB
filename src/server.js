'use strict';

/**
 * خادم منصة «أغراب بس أحباب» — Express + Socket.io + لوحة التحكم + منظومة الحماية
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const express = require('express');
const fs = require('fs');
const http = require('http');
const path = require('path');
const helmet = require('helmet');
const { Server } = require('socket.io');

const config = require('./config');
const {
  extractClientIp,
  hashClientIp,
  detectCountryFromHeaders,
  resolveCountryFromIp,
  generateEphemeralSessionId,
  verifyTurnstileToken
} = require('./security/identity');
const {
  issueClientToken,
  verifyClientToken,
  isAllowedOriginUrl,
  createAntiCloneMiddleware
} = require('./security/antiClone');
const {
  safeComparePassword,
  createAdminSession,
  getAuthenticatedSession,
  destroyAdminSession,
  verifyCsrfHeader,
  checkLoginLockout,
  recordFailedLogin,
  clearLoginAttempts,
  setAdminCookie,
  clearAdminCookie
} = require('./security/adminAuth');
const { createHttpRateLimiter, prototypePollutionGuard } = require('./security/httpRateLimiter');
const { verifyTotp, generateBase32Secret } = require('./security/totp');
const { validateMediaDataUrl } = require('./security/mediaValidator');
const { RateLimiter } = require('./security/rateLimiter');
const { inspectAndSanitizeMessage } = require('./security/contentFilter');
const { Matchmaker } = require('./matchmaking/matcher');
const { GameEngine } = require('./games/gameEngine');
const { CardArenaManager } = require('./games/cardArena');
const { AnalyticsStore } = require('./analytics/store');
const { AccountsStore, USER_COOKIE_NAME, verifyUserToken, parseCookies } = require('./accounts/store');
const { createCloudSync } = require('./storage/cloudSync');

function createAppServer() {
  const app = express();
  app.disable('x-powered-by');

  if (config.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  const rateLimiter = new RateLimiter();
  const matchmaker = new Matchmaker();
  const gameEngine = new GameEngine();
  const cardArena = new CardArenaManager();
  const analytics = new AnalyticsStore();
  const accounts = new AccountsStore();
  const cloudSync = createCloudSync();
  analytics.onMutated = () => cloudSync.scheduleAnalyticsPush(analytics);
  accounts.onMutated = () => cloudSync.scheduleAccountsPush(accounts);
  if (cloudSync.enabled) {
    cloudSync.hydrateStores(analytics, accounts).catch(() => {});
  }
  // تتبع آخر نشاط لكل غرفة نشطة لإنهاء الغرف الخاملة تلقائياً (AFK Auto-Cleanup)
  const roomActivity = new Map(); // roomId -> { lastActivityAt, warned, socketA, socketB }
  // الديوانيات الجماعية حسب الدولة (مؤقتة بالكامل في الذاكرة RAM فقط — آخر 30 رسالة لكل ديوانية)
  const MAX_PUBLIC_HISTORY = 30;
  // socketId -> { roomKey, roomChannel, sessionId, nickname, country, ipHash }
  const publicRoomMembers = new Map();
  // ephemeral sessionId -> { socketId, ipHash }
  const publicSessionToSocket = new Map();
  // countryCode ('ALL','JO','SA',...) -> Array<msg>
  const diwaniyaHistories = new Map();
  // قنوات الدردشة الصوتية الجماعية داخل الديوانيات (WebRTC P2P Mesh مجاني — حتى 8 متحدثين متزامنين بكل ديوانية)
  const MAX_LOUNGE_VOICE_PEERS = 8;
  const publicVoiceChannels = new Map(); // roomKey -> Map<socketId, { socketId, sessionId, nickname, country, muted }>
  let lastBroadcastInfo = null;

  // تتبع غرف وطابور دردشة الفيديو العشوائية (WebRTC P2P Signaling فقط — صفر استهلاك فيديو على الخادم)
  const videoQueue = []; // Array<{ socketId, ipHash, country, matchScope, lockCountry, joinedAt }>
  const videoRooms = new Map(); // roomId -> { roomId, socketA, socketB, ipHashA, ipHashB, countryA, countryB, createdAt }
  const socketToVideoRoom = new Map(); // socketId -> roomId
  const videoActiveSockets = new Set(); // كل المتواجدين حالياً داخل قسم الفيديو (بما في ذلك أثناء الانتقال)
  // مخزن مؤقت في الذاكرة RAM فقط للقطة واحدة لحظة الإبلاغ الفعلي (تُحذف تلقائياً بعد 24 ساعة أو عند مسح السجل)
  const videoReportEvidence = new Map(); // evidenceId -> { dataUrl, ipHash, reasonLabel, country, createdAt }
  const MAX_EVIDENCE_ITEMS = 40;
  const EVIDENCE_TTL_MS = 24 * 60 * 60 * 1000;

  function pruneVideoReportEvidence() {
    const now = Date.now();
    for (const [id, item] of videoReportEvidence.entries()) {
      if (now - item.createdAt > EVIDENCE_TTL_MS) {
        videoReportEvidence.delete(id);
      }
    }
    while (videoReportEvidence.size > MAX_EVIDENCE_ITEMS) {
      const oldestKey = videoReportEvidence.keys().next().value;
      if (!oldestKey) break;
      videoReportEvidence.delete(oldestKey);
    }
  }

  const REPORT_REASON_LABELS = {
    profanity: 'ألفاظ غير لائقة / إساءة',
    harassment: 'تحرش أو محتوى إباحي',
    spam: 'إزعاج أو سبام / روابط',
    scam: 'انتحال أو احتيال',
    other: 'مخالفة أخرى'
  };

  function resolveReportReasonLabel(rawReason) {
    const key = String(rawReason || '').trim().toLowerCase();
    return REPORT_REASON_LABELS[key] || REPORT_REASON_LABELS.other;
  }

  function getDiwaniyaChannel(countryCode) {
    return `diwaniya_${countryCode}`;
  }

  function getDiwaniyaCounts() {
    const counts = {};
    for (const member of publicRoomMembers.values()) {
      counts[member.roomKey] = (counts[member.roomKey] || 0) + 1;
    }
    return counts;
  }

  function getDiwaniyaCount(roomKey) {
    let n = 0;
    for (const member of publicRoomMembers.values()) {
      if (member.roomKey === roomKey) n += 1;
    }
    return n;
  }

  // محددات معدل طلبات HTTP لحماية المشروع بالكامل من الإغراق والسبام
  const globalHttpLimiter = createHttpRateLimiter({ windowMs: 60 * 1000, maxRequests: 140 });
  const configHttpLimiter = createHttpRateLimiter({ windowMs: 60 * 1000, maxRequests: 35 });
  const authHttpLimiter = createHttpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
    message: 'Too many authentication attempts. Please try again later.'
  });
  const adminLoginLimiter = createHttpRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 12,
    message: 'محاولات دخول كثيرة جداً. يرجى المحاولة لاحقاً.'
  });

  // --- ترويسات أمنية صارمة ومنع التسريب (Helmet + Strict CSP + HSTS) ---
  const connectSources = ["'self'", 'ws:', 'wss:', ...config.ALLOWED_ORIGINS];
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://challenges.cloudflare.com'],
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          mediaSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: connectSources,
          frameSrc: ['https://challenges.cloudflare.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.IS_PROD ? [] : null
        }
      },
      hsts: config.IS_PROD
        ? { maxAge: 31536000, includeSubDomains: true, preload: true }
        : false,
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(globalHttpLimiter);
  app.use(express.json({ limit: '128kb' }));
  app.use(prototypePollutionGuard);

  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), payment=()');
    next();
  });

  app.use(
    createAntiCloneMiddleware({
      isEnabled: () => analytics.settings.antiCloneEnabled,
      onBlocked: (req, note) => {
        const ipHash = hashClientIp(extractClientIp(req));
        const country = detectCountryFromHeaders(req.headers).code;
        analytics.recordIncident('clone_blocked', { ipHash, country, note });
      }
    })
  );

  // CORS صارم للمسارات البرمجية
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.ALLOWED_ORIGINS.length > 0) {
      if (config.ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      } else {
        return res.status(403).json({ error: 'Origin not allowed' });
      }
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, noarchive, nosnippet');
    next();
  });

  // نقطة فحص الصحة لمنصات الاستضافة المجانية
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      uptimeSec: Math.floor(process.uptime())
    });
  });

  function getAppUpdatePayload() {
    const s = analytics.settings;
    return {
      latestVersion: s.appLatestVersion || '7.0',
      latestVersionCode: Number(s.appLatestVersionCode) || 16,
      minVersionCode: Number(s.appMinVersionCode) || 1,
      forceUpdate: Boolean(s.appForceUpdate),
      message: s.appUpdateMessage || 'New update available for Aghrab Global.',
      downloadUrl: s.appDownloadUrl || 'https://aghrab-bas-ahbab.onrender.com/downloads/aghrab-bas-ahbab.apk'
    };
  }

  // نقطة فحص حالة الصيانة والتحديثات الفورية لتطبيق الأندرويد (APK) والويب
  app.get('/api/app-status', (_req, res) => {
    res.status(200).json({
      ok: true,
      online: getRealOnlineCount(),
      maintenance: {
        enabled: Boolean(analytics.settings.maintenanceMode),
        message: analytics.settings.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.'
      },
      appUpdate: getAppUpdatePayload()
    });
  });

  // نقطة لوحة المتصدرين (أبطال الشدّة والأكثر تفاعلاً — تشجيع العودة اليومية)
  app.get('/api/leaderboard', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const leaders = accounts.getLeaderboard(5).map((item) => {
      const c = config.WORLD_COUNTRIES.find((x) => x.code === item.countryCode) || config.WORLD_COUNTRIES[0];
      return { ...item, flag: (c && c.flag) || '🌍' };
    });
    res.json({ ok: true, leaders });
  });

  // نقاط محرّك الدعوات الفيروسية (?ref=CODE) + قائمة طاولات الشدّة المفتوحة الآن
  app.post('/api/referral/track', configHttpLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const code = req.body && req.body.code;
    const rawIp = extractClientIp(req);
    const ipHash = hashClientIp(rawIp);
    const result = analytics.recordReferralVisit(code, ipHash);
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: 'Invalid referral code' });
    }
    return res.json(result);
  });

  app.get('/api/referral/stats', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const code = req.query && req.query.code;
    const stats = analytics.getReferralStats(code);
    return res.json({ ok: true, ...stats });
  });

  app.get('/api/card-rooms/open', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, tables: cardArena.getOpenPublicTables() });
  });

  // إعدادات آمنة للعميل + تسجيل الزيارة (بدون IP خام) + إصدار رمز مصافحة موقّع + كشف الدولة حصراً من الـ IP
  app.get('/api/config', configHttpLimiter, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawIp = extractClientIp(req);
    const detectedCountry = await resolveCountryFromIp(rawIp, req.headers);
    const ipHash = hashClientIp(rawIp);
    const clientToken = issueClientToken(ipHash, req.headers['user-agent']);
    const banStatus = rateLimiter.isBanned(ipHash);

    analytics.recordVisit(ipHash, detectedCountry.code);

    res.json({
      detectedCountry,
      countries: config.WORLD_COUNTRIES,
      modes: config.CHAT_MODES,
      turnstileSiteKey: config.TURNSTILE_SITE_KEY || null,
      maxMessageLength: config.RATE_LIMITS.maxMessageLength,
      clientToken,
      banStatus: banStatus.banned
        ? {
            banned: true,
            remainingMinutes: Math.ceil(banStatus.remainingSec / 60),
            reason: banStatus.reason || 'مخالفة سياسة الأمان والأخلاق',
            severe: Boolean(banStatus.severe)
          }
        : { banned: false },
      maintenanceMode: analytics.settings.maintenanceMode,
      maintenanceMessage: analytics.settings.maintenanceMessage,
      appUpdate: getAppUpdatePayload(),
      piiShieldDefaultEnabled: analytics.settings.piiShieldDefaultEnabled,
      publicRoomEnabled: analytics.settings.publicRoomEnabled !== false,
      mediaSharingEnabled: analytics.settings.mediaSharingEnabled !== false,
      videoChatEnabled: analytics.settings.videoChatEnabled !== false,
      publicRoomCount: publicRoomMembers.size,
      diwaniyaCounts: getDiwaniyaCounts(),
      cardArenaCounts: cardArena.getQueueCounts(),
      cardOpenTables: cardArena.getOpenPublicTables(),
      videoRoomsCount: videoRooms.size,
      videoUsersCount: getVideoLiveUsersCount(),
      totalVisits: analytics.getTotalVisitsSinceLaunch()
    });
  });

  // =========================================================================
  // مسارات لوحة التحكم الإدارية المحصّنة (مسار مخصص + CSRF + IP/UA Binding + 2FA)
  // =========================================================================
  const distPublicDir = path.join(__dirname, '..', 'dist', 'public');
  const rawPublicDir = path.join(__dirname, '..', 'public');
  const staticDir = config.IS_PROD && fs.existsSync(distPublicDir) ? distPublicDir : rawPublicDir;

  // منع الوصول المباشر لملف admin.html عبر الاستاتيك؛ الدخول حصراً عبر ADMIN_PATH
  app.get('/admin.html', (_req, res) => res.status(404).send('Not Found'));
  if (config.ADMIN_PATH !== '/admin') {
    app.get('/admin', (_req, res) => res.status(404).send('Not Found'));
  }

  app.get(config.ADMIN_PATH, (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(staticDir, 'admin.html'));
  });

  app.post('/api/admin/login', adminLoginLimiter, (req, res) => {
    const ipHash = hashClientIp(extractClientIp(req));
    const country = detectCountryFromHeaders(req.headers).code;
    const lock = checkLoginLockout(ipHash);
    if (lock.locked) {
      return res.status(429).json({
        ok: false,
        error: `تم قفل تسجيل الدخول مؤقتاً بسبب محاولات خاطئة متكررة. حاول بعد ${lock.remainingMin} دقيقة.`
      });
    }

    const password = req.body && req.body.password;
    const totpCode = req.body && req.body.totpCode;

    if (!safeComparePassword(password, config.ADMIN_PASSWORD)) {
      recordFailedLogin(ipHash);
      analytics.recordIncident('admin_login_failed', {
        ipHash,
        country,
        note: 'محاولة دخول خاطئة للوحة التحكم (كلمة مرور غير صحيحة)'
      });
      return res.status(401).json({ ok: false, error: 'كلمة المرور غير صحيحة.' });
    }

    if (config.ADMIN_TOTP_SECRET && !verifyTotp(config.ADMIN_TOTP_SECRET, totpCode)) {
      recordFailedLogin(ipHash);
      analytics.recordIncident('admin_login_failed', {
        ipHash,
        country,
        note: 'فشل رمز المصادقة الثنائية (2FA) للوحة التحكم'
      });
      return res.status(401).json({
        ok: false,
        requires2FA: true,
        error: 'رمز المصادقة الثنائية (6 أرقام) غير صحيح.'
      });
    }

    clearLoginAttempts(ipHash);
    const { cookieToken, csrfToken } = createAdminSession(req);
    setAdminCookie(res, cookieToken);
    return res.json({
      ok: true,
      csrfToken,
      twoFactorEnabled: Boolean(config.ADMIN_TOTP_SECRET),
      usingDefaultPassword: config.ADMIN_PASSWORD_IS_DEFAULT
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    destroyAdminSession(req);
    clearAdminCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/admin/session', (req, res) => {
    const session = getAuthenticatedSession(req);
    res.json({
      authenticated: Boolean(session),
      csrfToken: session ? session.csrfToken : null,
      twoFactorEnabled: Boolean(config.ADMIN_TOTP_SECRET),
      adminPath: session ? config.ADMIN_PATH : null,
      usingDefaultPassword: config.ADMIN_PASSWORD_IS_DEFAULT
    });
  });

  function requireAdmin(req, res, next) {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'انتهت الجلسة أو غير مصرح. يرجى تسجيل الدخول.' });
    }
    if (req.method !== 'GET' && !verifyCsrfHeader(req, session)) {
      return res.status(403).json({ ok: false, error: 'فشل التحقق الأمني (CSRF). يرجى تحديث الصفحة.' });
    }
    req.adminSession = session;
    return next();
  }

  // خادم HTTP + Socket.io (نعرّفه قبل مسار بث الإعلانات حتى يتمكن المشرف من البث المباشر)
  const server = http.createServer(app);

  const io = new Server(server, {
    maxHttpBufferSize: 1.2 * 1024 * 1024, // 1.2 MB لدعم الصور المضغوطة والرسائل الصوتية القصيرة بأمان
    pingTimeout: 30000, // مهلة 30 ثانية لمنع فصل الاتصال أثناء نافذة إذن الكاميرا على الهواتف
    pingInterval: 20000,
    transports: ['polling', 'websocket'],
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.ALLOWED_ORIGINS.length === 0) return callback(null, true);
        if (config.ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
        return callback(new Error('CORS_NOT_ALLOWED'));
      },
      methods: ['GET', 'POST']
    }
  });

  // حساب العدد الفعلي الحقيقي للمتصلين الموثّقين فقط (بدون أي جلسات شبحية أو مصافحات معلّقة)
  function getRealOnlineCount(excludeSocketId = null) {
    let count = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.connected && s.id !== excludeSocketId) count += 1;
    }
    return count;
  }

  function getOnlineBreakdown(excludeSocketId = null) {
    let online = 0;
    let apkUsers = 0;
    let webUsers = 0;
    for (const s of io.sockets.sockets.values()) {
      if (!s.connected || s.id === excludeSocketId) continue;
      online += 1;
      if (s.data && s.data.clientType === 'apk') {
        apkUsers += 1;
      } else {
        webUsers += 1;
      }
    }
    return { online, apkUsers, webUsers };
  }

  function getLiveIpConnectionCount(ipHash) {
    let count = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.connected && s.data && s.data.ipHash === ipHash) count += 1;
    }
    return count;
  }

  function getOnlineUserIds(excludeSocketId = null) {
    const set = new Set();
    for (const s of io.sockets.sockets.values()) {
      if (s.connected && s.id !== excludeSocketId && s.data && s.data.userId) {
        set.add(s.data.userId);
      }
    }
    return set;
  }

  function getSocketsForUser(userId) {
    const list = [];
    for (const s of io.sockets.sockets.values()) {
      if (s.connected && s.data && s.data.userId === userId) {
        list.push(s);
      }
    }
    return list;
  }

  function pushFriendsRefresh(userId, excludeSocketId = null) {
    const onlineIds = getOnlineUserIds(excludeSocketId);
    for (const s of getSocketsForUser(userId)) {
      if (s.id === excludeSocketId) continue;
      s.emit('friends_updated', {
        friends: accounts.getFriendsList(userId, onlineIds),
        unreadTotal: accounts.getTotalUnread(userId)
      });
    }
  }

  function notifyFriendsOfPresenceChange(userId, excludeSocketId = null) {
    const user = accounts.usersById.get(userId);
    if (!user || !Array.isArray(user.friends)) return;
    for (const fid of user.friends) {
      pushFriendsRefresh(fid, excludeSocketId);
    }
  }

  // =========================================================================
  // مسارات الحسابات الاختيارية والأصدقاء بالتوافق المتبادل والمراسلة الخاصة
  // =========================================================================
  app.get('/api/auth/me', (req, res) => {
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.json({ ok: true, user: null, friends: [], unreadTotal: 0 });
    }
    const onlineIds = getOnlineUserIds();
    return res.json({
      ok: true,
      user: accounts.toPublicUser(user),
      friends: accounts.getFriendsList(user.id, onlineIds),
      unreadTotal: accounts.getTotalUnread(user.id)
    });
  });

  app.post('/api/auth/register', authHttpLimiter, async (req, res) => {
    const body = req.body || {};
    const ipCountry = await resolveCountryFromIp(extractClientIp(req), req.headers);
    const result = accounts.register({
      username: body.username,
      displayName: body.displayName,
      password: body.password,
      countryCode: ipCountry.code
    });
    if (!result.ok) {
      return res.status(400).json(result);
    }
    accounts.setSessionCookie(res, result.token);
    return res.status(201).json({
      ok: true,
      user: result.user,
      socketAuthToken: result.token,
      friends: [],
      unreadTotal: 0
    });
  });

  app.post('/api/auth/login', authHttpLimiter, (req, res) => {
    const body = req.body || {};
    const result = accounts.login({
      username: body.username,
      password: body.password
    });
    if (!result.ok) {
      return res.status(401).json(result);
    }
    accounts.setSessionCookie(res, result.token);
    const onlineIds = getOnlineUserIds();
    return res.json({
      ok: true,
      user: result.user,
      socketAuthToken: result.token,
      friends: accounts.getFriendsList(result.user.id, onlineIds),
      unreadTotal: accounts.getTotalUnread(result.user.id)
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    accounts.clearSessionCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/friends', (req, res) => {
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ ok: false, errorEn: 'Sign in required.', errorAr: 'يرجى تسجيل الدخول.' });
    }
    const onlineIds = getOnlineUserIds();
    return res.json({
      ok: true,
      friends: accounts.getFriendsList(user.id, onlineIds),
      unreadTotal: accounts.getTotalUnread(user.id)
    });
  });

  app.get('/api/friends/:friendId/messages', (req, res) => {
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ ok: false, errorEn: 'Sign in required.', errorAr: 'يرجى تسجيل الدخول.' });
    }
    const friendId = String(req.params.friendId || '').trim();
    const messages = accounts.getThreadMessages(user.id, friendId);
    if (!messages) {
      return res.status(403).json({ ok: false, errorEn: 'Not mutual friends.', errorAr: 'لستما صديقين متوافقين.' });
    }
    return res.json({ ok: true, messages, unreadTotal: accounts.getTotalUnread(user.id) });
  });

  app.post('/api/friends/remove', (req, res) => {
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ ok: false, errorEn: 'Sign in required.', errorAr: 'يرجى تسجيل الدخول.' });
    }
    const friendId = String((req.body && req.body.friendId) || '').trim();
    if (!friendId) {
      return res.status(400).json({ ok: false, errorEn: 'Invalid friend.', errorAr: 'معرّف غير صالح.' });
    }
    accounts.removeFriend(user.id, friendId);
    pushFriendsRefresh(user.id);
    pushFriendsRefresh(friendId);
    return res.json({
      ok: true,
      friends: accounts.getFriendsList(user.id, getOnlineUserIds()),
      unreadTotal: accounts.getTotalUnread(user.id)
    });
  });

  // غرف الشدّة المحفوظة للمستخدمين المسجّلين (العودة واللعب مع نفس الأصدقاء)
  app.get('/api/card-rooms/mine', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.json({ ok: true, authenticated: false, rooms: [] });
    }
    return res.json({
      ok: true,
      authenticated: true,
      rooms: accounts.getSavedRoomsForUser(user.id, getOnlineUserIds())
    });
  });

  app.post('/api/card-rooms/leave', (req, res) => {
    const user = accounts.getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ ok: false, errorEn: 'Sign in required.', errorAr: 'يرجى تسجيل الدخول.' });
    }
    const roomCode = String((req.body && req.body.roomCode) || '').trim();
    accounts.removeUserFromSavedRoom(user.id, roomCode);
    return res.json({
      ok: true,
      rooms: accounts.getSavedRoomsForUser(user.id, getOnlineUserIds())
    });
  });

  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const allowedPeriods = ['today', '7d', '30d', 'all'];
    const period = allowedPeriods.includes(req.query.period) ? req.query.period : 'today';
    const report = analytics.getReportForPeriod(period);
    const breakdown = getOnlineBreakdown();

    res.json({
      ok: true,
      usingDefaultPassword: config.ADMIN_PASSWORD_IS_DEFAULT,
      securityPosture: {
        twoFactorEnabled: Boolean(config.ADMIN_TOTP_SECRET),
        customAdminPath: config.ADMIN_PATH !== '/admin',
        adminPath: config.ADMIN_PATH,
        strictCorsLocked: config.ALLOWED_ORIGINS.length > 0,
        turnstileEnabled: Boolean(config.TURNSTILE_SECRET_KEY),
        cloudSyncEnabled: cloudSync.enabled,
        cloudSyncStatus: cloudSync.getStatus()
      },
      live: {
        online: breakdown.online,
        apkUsers: breakdown.apkUsers,
        webUsers: breakdown.webUsers,
        activeRooms: roomActivity.size,
        activeVideoRooms:
          videoRooms.size +
          Array.from(roomActivity.values()).filter((m) => m.activeCall && m.activeCall.kind === 'video').length,
        videoUsersCount: getVideoLiveUsersCount(),
        videoWaitingQueue: videoQueue.length,
        activeVideoRoomsList: [
          ...Array.from(videoRooms.values()).map((vr) => ({
            roomId: vr.roomId,
            countryA: vr.countryA || { flag: '🌍', name: 'العالم' },
            countryB: vr.countryB || { flag: '🌍', name: 'العالم' },
            durationSec: Math.max(0, Math.floor((Date.now() - (vr.createdAt || Date.now())) / 1000))
          })),
          ...Array.from(roomActivity.entries())
            .filter(([, meta]) => meta.activeCall && meta.activeCall.kind === 'video')
            .map(([roomId, meta]) => ({
              roomId,
              countryA: meta.countryA || { flag: '🌍', name: 'العالم' },
              countryB: meta.countryB || { flag: '🌍', name: 'العالم' },
              durationSec: Math.max(0, Math.floor((Date.now() - (meta.activeCall.startedAt || Date.now())) / 1000))
            }))
        ],
        activeRoomsList: Array.from(roomActivity.entries()).map(([roomId, meta]) => {
          const nowTs = Date.now();
          return {
            roomId,
            shortId: roomId.slice(0, 12),
            countryA: meta.countryA || { flag: '🌍', name: 'الوطن العربي' },
            countryB: meta.countryB || { flag: '🌍', name: 'الوطن العربي' },
            durationSec: Math.max(0, Math.floor((nowTs - (meta.createdAt || meta.lastActivityAt)) / 1000)),
            idleSec: Math.max(0, Math.floor((nowTs - meta.lastActivityAt) / 1000)),
            activeGame: meta.activeGame || null
          };
        }),
        publicRoomUsers: publicRoomMembers.size,
        diwaniyaCounts: getDiwaniyaCounts(),
        diwaniyaStoredMsgs: Array.from(diwaniyaHistories.values()).reduce((s, arr) => s + arr.length, 0),
        waitingQueue: matchmaker.getQueueLength(),
        activeCardTables: cardArena.tables.size,
        cardWaitingQueue: cardArena.getQueueCounts().waitingTotal,
        activeCardTablesList: Array.from(cardArena.tables.values()).map((tbl) => ({
          tableId: tbl.tableId,
          gameType: tbl.gameType,
          maxPlayers: tbl.maxPlayers,
          status: tbl.status,
          inviteCode: tbl.inviteCode || null,
          playersCount: tbl.players.length,
          playersSummary: tbl.players.map((p) => `${(p.country && p.country.flag) || '🌍'} ${p.displayName}`).join(' • '),
          durationSec: Math.max(0, Math.floor((Date.now() - tbl.createdAt) / 1000))
        })),
        activeBans: rateLimiter.listActiveBans().length,
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        uptimeSec: Math.floor(process.uptime())
      },
      accountsStats: accounts.getStats(),
      lastBroadcast: lastBroadcastInfo,
      report,
      settings: analytics.settings,
      bans: rateLimiter.listActiveBans(),
      countriesMeta: config.WORLD_COUNTRIES
    });
  });

  // توليد مفتاح مصادقة ثنائية (Google Authenticator) لنسخه إلى متغير البيئة ADMIN_TOTP_SECRET
  app.post('/api/admin/totp/generate', requireAdmin, (_req, res) => {
    const secret = generateBase32Secret(20);
    const otpauthUrl = `otpauth://totp/AghrabBasAhbab:Admin?secret=${secret}&issuer=AghrabBasAhbab`;
    res.json({ ok: true, secret, otpauthUrl });
  });

  app.post('/api/admin/settings', requireAdmin, (req, res) => {
    const updated = analytics.updateSettings(req.body || {});
    io.emit('platform_policy_update', {
      maintenanceMode: updated.maintenanceMode,
      maintenanceMessage: updated.maintenanceMessage,
      appUpdate: getAppUpdatePayload(),
      piiShieldDefaultEnabled: updated.piiShieldDefaultEnabled,
      publicRoomEnabled: updated.publicRoomEnabled !== false,
      mediaSharingEnabled: updated.mediaSharingEnabled !== false,
      shaddaArenaEnabled: updated.shaddaArenaEnabled !== false,
      mutualFriendsEnabled: updated.mutualFriendsEnabled !== false,
      videoChatEnabled: updated.videoChatEnabled !== false
    });
    broadcastStats();
    res.json({ ok: true, settings: updated });
  });

  app.post('/api/admin/card-tables/close', requireAdmin, (req, res) => {
    const tableId = String((req.body && req.body.tableId) || '').trim();
    const tbl = cardArena.tables.get(tableId);
    if (!tbl) return res.json({ ok: true, closed: false });
    const sids = tbl.players.map((p) => p.socketId);
    if (tbl.inviteCode) cardArena.tablesByCode.delete(tbl.inviteCode);
    for (const sid of sids) {
      cardArena.socketToTable.delete(sid);
      const s = io.sockets.sockets.get(sid);
      if (s) {
        s.emit('card_opponent_left');
        s.emit('system_notice', { level: 'warn', text: 'تم إنهاء طاولة الشدّة من قِبل الإدارة.' });
      }
    }
    cardArena.tables.delete(tableId);
    broadcastStats();
    return res.json({ ok: true, closed: true });
  });

  app.post('/api/admin/video-rooms/close', requireAdmin, (req, res) => {
    const roomId = String((req.body && req.body.roomId) || '').trim();
    const room = videoRooms.get(roomId);
    if (room) {
      socketToVideoRoom.delete(room.socketA);
      socketToVideoRoom.delete(room.socketB);
      videoRooms.delete(roomId);
      accounts.clearRoomConsent(roomId);
      for (const sid of [room.socketA, room.socketB]) {
        const s = io.sockets.sockets.get(sid);
        if (s) {
          s.emit('video_partner_left', { reason: 'تم إنهاء مكالمة الفيديو من قِبل الإدارة.' });
          s.emit('system_notice', { level: 'warn', text: '🛑 تم إنهاء مكالمة الفيديو من قِبل الإدارة.' });
        }
      }
      broadcastStats();
      return res.json({ ok: true, closed: true });
    }
    const chatMeta = roomActivity.get(roomId);
    if (chatMeta && chatMeta.activeCall) {
      chatMeta.activeCall = null;
      for (const sid of [chatMeta.socketA, chatMeta.socketB]) {
        const s = io.sockets.sockets.get(sid);
        if (s) {
          s.emit('chat_call_ended', { reason: 'admin_closed' });
          s.emit('system_notice', { level: 'warn', text: '🛑 تم إنهاء المكالمة من قِبل الإدارة.' });
        }
      }
      broadcastStats();
      return res.json({ ok: true, closed: true });
    }
    return res.json({ ok: true, closed: false });
  });

  app.post('/api/admin/public-room/clear', requireAdmin, (req, res) => {
    const targetRoom = req.body && req.body.roomKey;
    if (targetRoom && targetRoom !== 'ALL_ROOMS') {
      diwaniyaHistories.delete(String(targetRoom));
      io.to(getDiwaniyaChannel(String(targetRoom))).emit('public_room_cleared', {
        text: '🧹 قامت الإدارة بمسح سجل رسائل هذه الديوانية.'
      });
      return res.json({ ok: true, clearedRoom: String(targetRoom) });
    }
    diwaniyaHistories.clear();
    for (const roomKey of new Set(Array.from(publicRoomMembers.values()).map((m) => m.roomKey))) {
      io.to(getDiwaniyaChannel(roomKey)).emit('public_room_cleared', {
        text: '🧹 قامت الإدارة بمسح سجل رسائل الديوانيات.'
      });
    }
    res.json({ ok: true, clearedRoom: 'ALL_ROOMS' });
  });

  app.post('/api/admin/rooms/close', requireAdmin, (req, res) => {
    const roomId = String((req.body && req.body.roomId) || '').trim();
    const meta = roomActivity.get(roomId);
    if (!meta) {
      return res.json({ ok: true, closed: false });
    }
    const sockA = io.sockets.sockets.get(meta.socketA);
    const sockB = io.sockets.sockets.get(meta.socketB);
    matchmaker.leaveRoom(meta.socketA);
    gameEngine.clearRoom(roomId);
    roomActivity.delete(roomId);
    const reason = 'تم إنهاء الغرفة من قِبل الإدارة.';
    if (sockA) {
      sockA.leave(roomId);
      sockA.emit('partner_disconnected', { reason });
    }
    if (sockB) {
      sockB.leave(roomId);
      sockB.emit('partner_disconnected', { reason });
    }
    broadcastStats();
    return res.json({ ok: true, closed: true });
  });

  app.post('/api/admin/bans/ban', requireAdmin, (req, res) => {
    const ipHash = String((req.body && req.body.ipHash) || '').trim();
    const minutes = Number((req.body && req.body.minutes) || 30);
    if (!ipHash) {
      return res.status(400).json({ ok: false, error: 'بصمة المستخدم غير صالحة.' });
    }
    rateLimiter.manualBan(ipHash, minutes);
    let kicked = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.data && s.data.ipHash === ipHash) {
        s.emit('system_notice', {
          level: 'error',
          text: '🚫 تم تقييد جلستك مؤقتاً من قِبل إدارة المنصة.'
        });
        s.disconnect(true);
        kicked += 1;
      }
    }
    return res.json({ ok: true, kicked, bans: rateLimiter.listActiveBans() });
  });

  app.post('/api/admin/incidents/clear', requireAdmin, (_req, res) => {
    const cleared = analytics.clearIncidents();
    videoReportEvidence.clear();
    return res.json({ ok: true, cleared });
  });

  // عرض لقطة إثبات واحدة فقط لبلاغ فيديو فعلي (للمشرف المصادق عليه فقط — مخزنة مؤقتاً بالذاكرة RAM)
  app.get('/api/admin/evidence/:id', requireAdmin, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    pruneVideoReportEvidence();
    const id = String(req.params.id || '').trim();
    const item = videoReportEvidence.get(id);
    if (!item) {
      return res.status(404).json({ ok: false, error: 'اللقطة غير متوفرة أو انتهت صلاحيتها المؤقتة.' });
    }
    return res.json({
      ok: true,
      evidence: {
        id,
        dataUrl: item.dataUrl,
        ipHash: item.ipHash,
        reasonLabel: item.reasonLabel,
        country: item.country,
        createdAt: item.createdAt
      }
    });
  });

  app.get('/api/admin/backup', requireAdmin, (_req, res) => {
    const backup = analytics.exportBackup();
    backup.accounts = accounts.exportBackup();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aghrab-backup.json"');
    return res.send(JSON.stringify(backup, null, 2));
  });

  app.post('/api/admin/backup/restore', requireAdmin, (req, res) => {
    const result = analytics.importBackup(req.body);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    if (req.body && req.body.accounts) {
      accounts.importBackup(req.body.accounts);
    }
    io.emit('platform_policy_update', {
      maintenanceMode: analytics.settings.maintenanceMode,
      maintenanceMessage: analytics.settings.maintenanceMessage,
      appUpdate: getAppUpdatePayload(),
      piiShieldDefaultEnabled: analytics.settings.piiShieldDefaultEnabled,
      publicRoomEnabled: analytics.settings.publicRoomEnabled !== false,
      mediaSharingEnabled: analytics.settings.mediaSharingEnabled !== false
    });
    return res.json({ ok: true, settings: analytics.settings });
  });

  app.post('/api/admin/bans/unban', requireAdmin, (req, res) => {
    const ipHash = req.body && req.body.ipHash;
    if (ipHash === 'ALL') {
      const cleared = rateLimiter.clearAllBans();
      return res.json({ ok: true, cleared, bans: rateLimiter.listActiveBans() });
    }
    const removed = rateLimiter.unban(String(ipHash || ''));
    return res.json({ ok: true, removed, bans: rateLimiter.listActiveBans() });
  });

  app.post('/api/admin/broadcast', requireAdmin, (req, res) => {
    const message = String((req.body && req.body.message) || '').trim().slice(0, 260);
    if (!message) {
      return res.status(400).json({ ok: false, error: 'يرجى كتابة نص الإعلان أولاً.' });
    }
    const sentTo = getRealOnlineCount();
    const sentAt = new Date().toISOString();
    lastBroadcastInfo = { text: message, sentTo, sentAt };
    io.emit('admin_broadcast', {
      text: message,
      sentAt: Date.now()
    });
    return res.json({ ok: true, sentTo, lastBroadcast: lastBroadcastInfo });
  });

  app.get('/api/admin/export', requireAdmin, (req, res) => {
    const allowedPeriods = ['today', '7d', '30d', 'all'];
    const period = allowedPeriods.includes(req.query.period) ? req.query.period : '7d';
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const report = analytics.getReportForPeriod(period);

    if (format === 'csv') {
      const header = 'التاريخ,الزيارات,المطابقات,الرسائل\n';
      const rows = report.timeline
        .map((r) => `${r.date},${r.visits},${r.matches},${r.messages}`)
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="aghrab-report-${period}.csv"`);
      return res.send(`\uFEFF${header}${rows}\n`);
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aghrab-report-${period}.json"`);
    return res.send(JSON.stringify(report, null, 2));
  });

  // تقديم ملفات الواجهة الثابتة مع التحقق الفوري (ETag) لملفات JS/CSS/HTML وترويسة تحميل APK الرسمية
  app.use(
    express.static(staticDir, {
      etag: true,
      dotfiles: 'ignore',
      setHeaders: (res, filePath) => {
        if (/\.apk$/i.test(filePath)) {
          res.setHeader('Content-Type', 'application/vnd.android.package-archive');
          res.setHeader('Content-Disposition', 'attachment; filename="aghrab-bas-ahbab.apk"');
          res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.(?:html|js|css)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'no-cache');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        }
      }
    })
  );

  // =========================================================================
  // منطق الاتصال اللحظي Socket.io
  // =========================================================================
  function getVideoLiveUsersCount(excludeSocketId = null) {
    let activeCount = 0;
    for (const sid of Array.from(videoActiveSockets)) {
      if (sid === excludeSocketId) continue;
      const s = io.sockets.sockets.get(sid);
      if (s && s.connected) {
        activeCount += 1;
      } else {
        videoActiveSockets.delete(sid);
      }
    }
    return Math.max(activeCount, videoRooms.size * 2 + videoQueue.length);
  }

  function broadcastStats(excludeSocketId = null) {
    io.emit('platform_stats', {
      online: getRealOnlineCount(excludeSocketId),
      waiting: matchmaker.getQueueLength(),
      activeRooms: roomActivity.size,
      publicRoomCount: publicRoomMembers.size,
      diwaniyaCounts: getDiwaniyaCounts(),
      cardArenaCounts: cardArena.getQueueCounts(),
      cardOpenTables: cardArena.getOpenPublicTables(),
      videoRoomsCount: videoRooms.size,
      videoUsersCount: getVideoLiveUsersCount(excludeSocketId),
      totalVisits: analytics.getTotalVisitsSinceLaunch()
    });
  }

  function getPublicVoiceRoster(roomKey) {
    const ch = publicVoiceChannels.get(roomKey);
    if (!ch) return [];
    return Array.from(ch.values()).map((p) => ({
      sessionId: p.sessionId,
      nickname: p.nickname,
      country: p.country,
      muted: Boolean(p.muted)
    }));
  }

  function leavePublicVoiceChannel(socket) {
    const member = publicRoomMembers.get(socket.id);
    // مسح المستخدم من أي قناة صوتية ينتمي إليها
    for (const [roomKey, ch] of publicVoiceChannels.entries()) {
      const existing = ch.get(socket.id);
      if (!existing) continue;
      ch.delete(socket.id);
      const roomChannel = getDiwaniyaChannel(roomKey);
      for (const peer of ch.values()) {
        const ps = io.sockets.sockets.get(peer.socketId);
        if (ps && ps.connected) {
          ps.emit('public_voice_peer_left', { sessionId: existing.sessionId });
        }
      }
      if (ch.size === 0) publicVoiceChannels.delete(roomKey);
      io.to(roomChannel).emit('public_voice_roster', {
        roomKey,
        roster: getPublicVoiceRoster(roomKey)
      });
    }
    return Boolean(member);
  }

  function leavePublicRoom(socket) {
    leavePublicVoiceChannel(socket);
    const member = publicRoomMembers.get(socket.id);
    if (!member) return;
    socket.leave(member.roomChannel);
    publicRoomMembers.delete(socket.id);
    publicSessionToSocket.delete(member.sessionId);
    io.to(member.roomChannel).emit('public_room_stats', {
      roomKey: member.roomKey,
      count: getDiwaniyaCount(member.roomKey)
    });
    broadcastStats();
  }

  function sanitizeGuestNickname(raw, fallbackSeed) {
    const base = String(raw || '')
      .trim()
      .replace(/[^\u0600-\u06FFa-zA-Z0-9_\s-]/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 18);
    if (base.length >= 2) {
      const check = inspectAndSanitizeMessage(base, {
        strictPrivacy: true,
        profanityFilter: true,
        blockLinks: true,
        customBannedWords: analytics.settings.customBannedWords
      });
      if (check.allowed && !check.piiRedacted) {
        return check.cleanedText;
      }
    }
    const suffix = String(fallbackSeed || Math.floor(100 + Math.random() * 899)).slice(0, 4);
    return `غريب_${suffix}`;
  }

  function emitMatchResult(match) {
    const { roomId, seeker, partner, commonTags, mode, strictPrivacy, wasRelaxed } = match;
    const seekerSocket = io.sockets.sockets.get(seeker.socketId);
    const partnerSocket = io.sockets.sockets.get(partner.socketId);

    if (!seekerSocket || !partnerSocket) {
      matchmaker.leaveRoom(seeker.socketId);
      if (seekerSocket) seekerSocket.emit('waiting', { message: 'جاري البحث عن متصل آخر...' });
      if (partnerSocket) partnerSocket.emit('waiting', { message: 'جاري البحث عن متصل آخر...' });
      return;
    }

    seekerSocket.join(roomId);
    partnerSocket.join(roomId);
    const nowTs = Date.now();
    roomActivity.set(roomId, {
      createdAt: nowTs,
      lastActivityAt: nowTs,
      warned: false,
      socketA: seeker.socketId,
      socketB: partner.socketId,
      countryA: seeker.country,
      countryB: partner.country,
      activeGame: null
    });
    analytics.recordMatch();

    const modeInfo = config.CHAT_MODES[mode] || config.CHAT_MODES.general;

    seekerSocket.emit('matched', {
      partnerCountry: partner.country,
      commonTags,
      mode: modeInfo,
      strictPrivacy,
      wasRelaxed
    });

    partnerSocket.emit('matched', {
      partnerCountry: seeker.country,
      commonTags,
      mode: modeInfo,
      strictPrivacy,
      wasRelaxed
    });

    broadcastStats();
  }

  function disconnectFromCurrentRoom(socket, notifyPartner = true, reasonText = null) {
    const roomInfo = matchmaker.leaveRoom(socket.id);
    if (!roomInfo) {
      broadcastStats();
      return;
    }

    socket.leave(roomInfo.roomId);
    gameEngine.clearRoom(roomInfo.roomId);
    accounts.clearRoomConsent(roomInfo.roomId);
    roomActivity.delete(roomInfo.roomId);

    const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
    if (partnerSocket) {
      partnerSocket.leave(roomInfo.roomId);
      partnerSocket.emit('chat_call_ended', { reason: 'partner_left' });
      if (notifyPartner) {
        partnerSocket.emit('partner_disconnected', {
          reason: reasonText || 'غادر الطرف الآخر المحادثة.'
        });
      }
    }
    broadcastStats();
  }

  function touchRoomActivity(roomId) {
    const entry = roomActivity.get(roomId);
    if (entry) {
      entry.lastActivityAt = Date.now();
      entry.warned = false;
    }
  }

  const relaxInterval = setInterval(() => {
    const relaxedMatches = matchmaker.sweepRelaxedMatches();
    for (const m of relaxedMatches) {
      emitMatchResult(m);
    }
  }, 2000);
  if (typeof relaxInterval.unref === 'function') {
    relaxInterval.unref();
  }

  // فحص الغرف الخاملة كل 15 ثانية (حل مشكلة عدم نشاط المستخدمين AFK)
  const idleRoomInterval = setInterval(() => {
    const now = Date.now();
    for (const [roomId, meta] of roomActivity.entries()) {
      const idleMs = now - meta.lastActivityAt;
      if (idleMs >= config.ROOM_IDLE_TIMEOUT_MS) {
        const sockA = io.sockets.sockets.get(meta.socketA);
        const sockB = io.sockets.sockets.get(meta.socketB);
        matchmaker.leaveRoom(meta.socketA);
        gameEngine.clearRoom(roomId);
        roomActivity.delete(roomId);
        const reason = 'تم إغلاق الغرفة تلقائياً بعد 4 دقائق من عدم النشاط.';
        if (sockA) {
          sockA.leave(roomId);
          sockA.emit('partner_disconnected', { reason });
        }
        if (sockB) {
          sockB.leave(roomId);
          sockB.emit('partner_disconnected', { reason });
        }
        broadcastStats();
      } else if (!meta.warned && idleMs >= config.ROOM_IDLE_WARN_MS) {
        meta.warned = true;
        io.to(roomId).emit('system_notice', {
          level: 'warn',
          text: '⏳ لم يحدث نشاط منذ 3 دقائق. أرسل رسالة أو حركة لعب للاستمرار وإلا ستُغلق الغرفة بعد دقيقة.'
        });
      }
    }
  }, 15000);
  if (typeof idleRoomInterval.unref === 'function') {
    idleRoomInterval.unref();
  }

  // --- Middleware أمني قبل قبول اتصال Socket.io ---
  io.use(async (socket, next) => {
    const origin = socket.handshake.headers.origin;
    const host = socket.handshake.headers.host;
    if (origin && !isAllowedOriginUrl(origin, host)) {
      return next(new Error('نطاق غير مصرح له بالاتصال بالخادم.'));
    }

    const rawIp = extractClientIp(socket.handshake);
    const ipHash = hashClientIp(rawIp);

    const token = socket.handshake.auth && socket.handshake.auth.token;
    const tokenCheck = verifyClientToken(token, ipHash, socket.handshake.headers['user-agent']);
    if (!tokenCheck.valid) {
      return next(new Error(tokenCheck.reason));
    }

    const liveForIp = getLiveIpConnectionCount(ipHash);
    const reg = rateLimiter.registerConnection(ipHash, liveForIp);
    if (!reg.allowed) {
      return next(new Error(reg.reason));
    }

    const ua = String(socket.handshake.headers['user-agent'] || '');
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const authUserId = verifyUserToken(cookies[USER_COOKIE_NAME]);
    socket.data.ipHash = ipHash;
    socket.data.userId = authUserId && accounts.usersById.has(authUserId) ? authUserId : null;
    socket.data.clientType = ua.includes('AghrabAndroidApp') ? 'apk' : 'web';
    socket.data.sessionId = generateEphemeralSessionId();
    // اعتماد الدولة حصراً من الـ IP الحقيقي للعميل ومنع أي اختيار يدوي مزوّر
    socket.data.detectedCountry = await resolveCountryFromIp(rawIp, socket.handshake.headers);
    socket.data.verifiedHuman = !config.TURNSTILE_SECRET_KEY;
    socket.data._tempTurnstileIp = config.TURNSTILE_SECRET_KEY ? rawIp : null;

    next();
  });

  io.on('connection', (socket) => {
    broadcastStats();
    if (socket.data.userId) {
      notifyFriendsOfPresenceChange(socket.data.userId);
    }

    // ربط الجلسة الحية فور تسجيل الدخول أو إنشاء حساب جديد
    socket.on('auth_sync', (token, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const uid = verifyUserToken(token);
      if (!uid || !accounts.usersById.has(uid)) {
        return done({ ok: false });
      }
      socket.data.userId = uid;
      notifyFriendsOfPresenceChange(uid);
      pushFriendsRefresh(uid);
      return done({ ok: true, user: accounts.toPublicUser(accounts.usersById.get(uid)) });
    });

    socket.on('auth_logout_sync', () => {
      const prevUid = socket.data.userId;
      socket.data.userId = null;
      if (prevUid) notifyFriendsOfPresenceChange(prevUid);
    });

    // =========================================================================
    // التوافق المتبادل للتسجيل وإعادة التراسل بين الطرفين (Mutual Consent -> Friends)
    // =========================================================================
    function finalizeAndNotifyLink(res) {
      if (!res || !res.ok) return;
      if (res.status === 'friends_linked') {
        const sockA = io.sockets.sockets.get(res.socketA);
        const sockB = io.sockets.sockets.get(res.socketB);
        if (sockA) sockA.emit('mutual_friend_linked', { friend: res.userB });
        if (sockB) sockB.emit('mutual_friend_linked', { friend: res.userA });
        pushFriendsRefresh(res.userA.id);
        pushFriendsRefresh(res.userB.id);
      } else if (res.status === 'waiting_partner_account' && res.partnerSocketId) {
        const pSock = io.sockets.sockets.get(res.partnerSocketId);
        if (pSock) pSock.emit('mutual_partner_ready');
      }
    }

    socket.on('mutual_connect_request', (ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.mutualFriendsEnabled === false) {
        return done({ ok: false, errorEn: 'Mutual friends feature is temporarily paused by admin.', errorAr: 'ميزة التوافق والأصدقاء متوقفة مؤقتاً من قِبل الإدارة.' });
      }
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) {
        return done({ ok: false, errorEn: 'Not in an active chat.', errorAr: 'لست في محادثة نشطة حالياً.' });
      }
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (!partnerSocket) {
        return done({ ok: false, errorEn: 'Partner disconnected.', errorAr: 'غادر الطرف الآخر.' });
      }

      const outcome = accounts.requestMutualConsent(roomInfo.roomId, socket.id, roomInfo.partnerSocketId);
      if (outcome.status === 'waiting_partner') {
        partnerSocket.emit('mutual_connect_partner_requested');
        return done({ ok: true, status: 'waiting_partner' });
      }

      const { connectionToken } = outcome;
      socket.emit('mutual_connect_agreed', { connectionToken, alreadySignedIn: Boolean(socket.data.userId) });
      partnerSocket.emit('mutual_connect_agreed', {
        connectionToken,
        alreadySignedIn: Boolean(partnerSocket.data.userId)
      });

      // ربط فوري تلقائي لأي طرف مسجّل دخول بالفعل!
      if (socket.data.userId) {
        const r1 = accounts.attachAccountToConnection(connectionToken, socket.id, socket.data.userId);
        finalizeAndNotifyLink(r1);
      }
      if (partnerSocket.data.userId) {
        const r2 = accounts.attachAccountToConnection(connectionToken, partnerSocket.id, partnerSocket.data.userId);
        finalizeAndNotifyLink(r2);
      }

      return done({ ok: true, status: 'agreed', connectionToken });
    });

    socket.on('mutual_finalize_friend', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (!socket.data.userId) {
        return done({ ok: false, errorEn: 'Please sign in or register first.', errorAr: 'يرجى تسجيل الدخول أو إنشاء حساب أولاً.' });
      }
      const res = accounts.attachAccountToConnection(payload.connectionToken, socket.id, socket.data.userId);
      if (!res.ok) return done(res);
      finalizeAndNotifyLink(res);
      return done({ ok: true, status: res.status });
    });

    // مكالمات الصوت والفيديو المباشرة (WebRTC P2P مجانية 100% + تحقّق +18 + بلاغ صارم باللقطة) داخل الدردشة الثنائية العشوائية
    socket.on('chat_call_request', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, errorEn: 'Platform under maintenance.', errorAr: analytics.settings.maintenanceMessage });
      }
      const kind = payload && payload.kind === 'video' ? 'video' : 'audio';
      if (kind === 'video') {
        if (analytics.settings.videoChatEnabled === false) {
          return done({ ok: false, errorEn: 'Video calls are temporarily paused by admin.', errorAr: 'مكالمات الفيديو متوقفة مؤقتاً من قِبل الإدارة.' });
        }
        if (payload.ageConfirmed18 !== true) {
          return done({ ok: false, errorEn: 'You must confirm you are 18+ to start a video call.', errorAr: 'يجب تأكيد أن عمرك 18 عاماً فأكثر قبل بدء مكالمة الفيديو.' });
        }
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, errorEn: 'Session restricted.', errorAr: 'جلستك مقيدة مؤقتاً.' });
      }
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) {
        return done({ ok: false, errorEn: 'Not in an active chat.', errorAr: 'لست في محادثة نشطة حالياً.' });
      }
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (!partnerSocket || !partnerSocket.connected) {
        return done({ ok: false, errorEn: 'Partner disconnected.', errorAr: 'غادر الطرف الآخر.' });
      }
      touchRoomActivity(roomInfo.roomId);
      partnerSocket.emit('chat_call_incoming', { kind });
      return done({ ok: true, kind });
    });

    socket.on('chat_call_accept', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const kind = payload && payload.kind === 'video' ? 'video' : 'audio';
      if (kind === 'video' && payload.ageConfirmed18 !== true) {
        return done({ ok: false, errorEn: 'You must confirm you are 18+ to accept a video call.', errorAr: 'يجب تأكيد أن عمرك 18 عاماً فأكثر لقبول مكالمة الفيديو.' });
      }
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) {
        return done({ ok: false, errorEn: 'Not in an active chat.', errorAr: 'لست في محادثة نشطة حالياً.' });
      }
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (!partnerSocket || !partnerSocket.connected) {
        return done({ ok: false, errorEn: 'Partner disconnected.', errorAr: 'غادر الطرف الآخر.' });
      }
      const meta = roomActivity.get(roomInfo.roomId);
      if (meta) meta.activeCall = { kind, startedAt: Date.now() };
      touchRoomActivity(roomInfo.roomId);
      partnerSocket.emit('chat_call_accepted', { kind });
      broadcastStats();
      return done({ ok: true, kind });
    });

    socket.on('chat_call_decline', () => {
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (partnerSocket && partnerSocket.connected) {
        partnerSocket.emit('chat_call_declined');
      }
    });

    socket.on('chat_call_signal', (payload = {}) => {
      if (!payload || !payload.data || typeof payload.data !== 'object') return;
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;
      const serialized = JSON.stringify(payload.data);
      if (serialized.length > 24576) return;
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (partnerSocket && partnerSocket.connected) {
        touchRoomActivity(roomInfo.roomId);
        partnerSocket.emit('chat_call_signal', { data: payload.data });
      }
    });

    socket.on('chat_call_end', () => {
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;
      const meta = roomActivity.get(roomInfo.roomId);
      if (meta) meta.activeCall = null;
      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      if (partnerSocket && partnerSocket.connected) {
        partnerSocket.emit('chat_call_ended', { reason: 'hangup' });
      }
      broadcastStats();
    });

    // بلاغ فيديو صارم من داخل مكالمة الدردشة العشوائية (لقطة إثبات واحدة عند البلاغ فقط + حظر فوري من كامل المنصة)
    socket.on('chat_call_video_report', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return done({ ok: false });
      const meta = roomActivity.get(roomInfo.roomId);
      if (meta) {
        if (!meta.videoReportedBy) meta.videoReportedBy = new Set();
        if (meta.videoReportedBy.has(socket.data.ipHash)) return done({ ok: false });
        meta.videoReportedBy.add(socket.data.ipHash);
      }

      const partnerId = roomInfo.partnerSocketId;
      const partnerSocket = io.sockets.sockets.get(partnerId);
      const partnerIpHash = (partnerSocket && partnerSocket.data && partnerSocket.data.ipHash) || roomInfo.partnerIpHash;
      const partnerCountryCode =
        (partnerSocket && partnerSocket.data && partnerSocket.data.detectedCountry && partnerSocket.data.detectedCountry.code) || 'ALL';

      const RULES = {
        nudity: { baseMinutes: 1440, severe: true, labelAr: '🔞 تعري أو محتوى إباحي / غير أخلاقي', labelEn: 'Nudity or explicit sexual content' },
        underage: { baseMinutes: 1440, severe: true, labelAr: '🚸 قاصر / طفل أقل من 18 عاماً', labelEn: 'Underage / minor under 18' },
        harassment: { baseMinutes: 120, severe: true, labelAr: '⚠️ تحرش أو سلوك غير لائق بالفيديو', labelEn: 'Harassment or inappropriate video behavior' },
        profanity: { baseMinutes: 120, severe: false, labelAr: '🤬 ألفاظ مسيئة أو خطاب كراهية', labelEn: 'Abusive language or hate speech' },
        spam: { baseMinutes: 120, severe: false, labelAr: '📢 إزعاج أو احتيال', labelEn: 'Spam or scam' }
      };
      const rawKey = String((payload && payload.reason) || 'nudity').trim().toLowerCase();
      const rule = RULES[rawKey] || RULES.nudity;

      matchmaker.blockPair(socket.data.ipHash, partnerIpHash, socket.id, partnerId);
      const banOutcome = rateLimiter.strictBan(partnerIpHash, rule.baseMinutes, rule.labelAr, rule.severe);
      const durLabelAr =
        banOutcome.durationMinutes >= 1440
          ? `${Math.round(banOutcome.durationMinutes / 1440)} يوم`
          : `${Math.round(banOutcome.durationMinutes / 60)} ساعة`;

      let savedEvidenceId = null;
      if (payload && typeof payload.evidenceSnapshot === 'string' && payload.evidenceSnapshot.length <= 220000) {
        const checkedSnap = validateMediaDataUrl('image', payload.evidenceSnapshot);
        if (checkedSnap && checkedSnap.ok && checkedSnap.dataUrl) {
          pruneVideoReportEvidence();
          savedEvidenceId = `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
          videoReportEvidence.set(savedEvidenceId, {
            dataUrl: checkedSnap.dataUrl,
            ipHash: partnerIpHash,
            reasonLabel: rule.labelAr,
            country: partnerCountryCode,
            createdAt: Date.now()
          });
        }
      }

      analytics.recordIncident('video_violation', {
        ipHash: partnerIpHash,
        country: partnerCountryCode,
        evidenceId: savedEvidenceId,
        note: `فيديو (دردشة عشوائية) — ${rule.labelAr} ← حظر فوري (${durLabelAr} • مخالفة #${banOutcome.strikes})${savedEvidenceId ? ' • 📸 لقطة إثبات مرفقة' : ''}`
      });

      disconnectFromCurrentRoom(socket, false);

      let kickedCount = 0;
      for (const s of io.sockets.sockets.values()) {
        if (s.data && s.data.ipHash === partnerIpHash) {
          disconnectFromCurrentRoom(s, true, 'تم طرد الطرف الآخر وحظره من المنصة لمخالفة سياسة الأمان.');
          leavePublicRoom(s);
          leaveCardTableCleanly(s, true);
          leaveVideoRoomCleanly(s, true, null, true);
          s.emit('platform_banned', {
            reasonAr: rule.labelAr,
            reasonEn: rule.labelEn,
            remainingMinutes: banOutcome.durationMinutes,
            severe: rule.severe
          });
          s.emit('system_notice', {
            level: 'error',
            text: `🚫 تم منعك من دخول المنصة فوراً (${durLabelAr}) بسبب: ${rule.labelAr}`
          });
          s.disconnect(true);
          kickedCount += 1;
        }
      }

      return done({
        ok: true,
        bannedMinutes: banOutcome.durationMinutes,
        kicked: kickedCount,
        reasonAr: rule.labelAr,
        reasonEn: rule.labelEn
      });
    });

    // المراسلة الخاصة المباشرة بين الأصدقاء المتوافقين فقط
    socket.on('dm_send', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const fromUserId = socket.data.userId;
      if (!fromUserId) {
        return done({ ok: false, errorEn: 'Please sign in first.', errorAr: 'يرجى تسجيل الدخول أولاً.' });
      }
      const toUserId = String(payload.toUserId || '').trim();
      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) {
        return done({ ok: false, errorEn: 'Slow down! Too many messages.', errorAr: rate.reason });
      }

      const check = inspectAndSanitizeMessage(payload.text, {
        strictPrivacy: false, // الأصدقاء المتوافقون يتراسلون بحرية مع بقاء فلتر الإساءة والروابط
        profanityFilter: analytics.settings.profanityFilterEnabled,
        blockLinks: analytics.settings.linkBlockerEnabled,
        customBannedWords: analytics.settings.customBannedWords
      });
      if (!check.allowed) {
        return done({ ok: false, errorEn: 'Message blocked by safety filter.', errorAr: check.blockedReason });
      }

      const res = accounts.sendDirectMessage(fromUserId, toUserId, check.cleanedText);
      if (!res.ok) return done(res);

      analytics.recordMessage();
      const fromUser = accounts.toPublicUser(accounts.usersById.get(fromUserId));
      for (const s of getSocketsForUser(toUserId)) {
        s.emit('dm_receive', { fromUser, message: res.message });
      }
      pushFriendsRefresh(toUserId);
      pushFriendsRefresh(fromUserId);
      return done({ ok: true, message: res.message });
    });

    socket.on('dm_mark_read', (friendId) => {
      if (socket.data.userId && friendId) {
        accounts.clearUnread(socket.data.userId, String(friendId));
        pushFriendsRefresh(socket.data.userId);
      }
    });

    // =========================================================================
    // ساحة الشدّة العالمية (ثنائي 2P ورباعي 4P + روابط دعوة ?shadda=CODE + تحدّي الأصدقاء)
    // =========================================================================
    function emitCardTableState(table, eventName = 'card_table_update') {
      table.players.forEach((p, idx) => {
        const s = io.sockets.sockets.get(p.socketId);
        if (s) s.emit(eventName, cardArena.buildStateForSeat(table, idx));
      });
    }

    function pushSavedRoomsRefresh(userIds = []) {
      const online = getOnlineUserIds();
      for (const uid of new Set(userIds.filter(Boolean))) {
        const rooms = accounts.getSavedRoomsForUser(uid, online);
        for (const s of io.sockets.sockets.values()) {
          if (s.data && s.data.userId === uid) {
            s.emit('saved_card_rooms_updated', { rooms });
          }
        }
      }
    }

    function syncSavedRoomForTable(table) {
      if (!table || !Array.isArray(table.players)) return null;
      const registeredIds = Array.from(
        new Set(table.players.map((p) => p.userId).filter((id) => id && accounts.usersById.has(id)))
      );
      if (!registeredIds.length) return null;
      if (!table.inviteCode && registeredIds.length < 2) return null;
      if (!table.inviteCode) {
        table.inviteCode = `S${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      }
      const saved = accounts.saveOrUpdateCardRoom({
        roomCode: table.inviteCode,
        gameType: table.gameType,
        maxPlayers: table.maxPlayers,
        ownerUserId: registeredIds[0],
        memberIds: registeredIds
      });
      if (saved) {
        pushSavedRoomsRefresh(saved.memberIds);
      }
      return saved;
    }

    function emitCardTableWaiting(table) {
      const payload = cardArena.buildWaitingPayload(table);
      table.players.forEach((p) => {
        const s = io.sockets.sockets.get(p.socketId);
        if (s) s.emit('card_table_waiting', payload);
      });
    }

    function leaveCardTableCleanly(sock, notifyPartner = true) {
      const left = cardArena.leaveTable(sock.id);
      if (!left) return;
      if (left.waitingUpdated && left.table) {
        emitCardTableWaiting(left.table);
        broadcastStats();
        return;
      }
      accounts.clearRoomConsent(left.tableId);
      if (notifyPartner && Array.isArray(left.remainingSocketIds)) {
        for (const sid of left.remainingSocketIds) {
          const pSock = io.sockets.sockets.get(sid);
          if (pSock) pSock.emit('card_opponent_left');
        }
      }
      broadcastStats();
    }

    function buildCardPlayerMeta(sock) {
      const u = sock.data.userId ? accounts.usersById.get(sock.data.userId) : null;
      return {
        socketId: sock.id,
        ipHash: sock.data.ipHash,
        userId: sock.data.userId || null,
        displayName: u ? u.displayName : `Player_${sock.data.sessionId.slice(0, 4)}`,
        country: sock.data.detectedCountry || config.WORLD_COUNTRIES[0]
      };
    }

    socket.on('card_join_queue', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, errorEn: 'Platform under maintenance.', errorAr: analytics.settings.maintenanceMessage });
      }
      if (analytics.settings.shaddaArenaEnabled === false) {
        return done({ ok: false, errorEn: 'Shadda section is temporarily paused by admin.', errorAr: 'قسم الشدّة متوقف مؤقتاً من قِبل الإدارة.' });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, errorEn: 'Session temporarily restricted.', errorAr: 'جلستك مقيدة مؤقتاً.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, true);

      const gameType = String(payload.gameType || 'latsh').toLowerCase();
      const maxPlayers = Number(payload.maxPlayers) === 4 ? 4 : 2;
      const res = cardArena.enqueueOrMatch(gameType, maxPlayers, buildCardPlayerMeta(socket));
      if (!res.ok) return done(res);

      if (res.matched) {
        syncSavedRoomForTable(res.table);
        analytics.recordGame(gameType);
        analytics.recordMatch();
        emitCardTableState(res.table, 'card_match_started');
      }
      broadcastStats();
      return done({
        ok: true,
        matched: Boolean(res.matched),
        gameType,
        maxPlayers: res.maxPlayers || maxPlayers,
        waitingCount: res.waitingCount || 1
      });
    });

    // إنشاء طاولة شدّة خاصة برابط دعوة (?shadda=CODE) لدعوة الأصدقاء (ثنائي أو رباعي)
    socket.on('card_create_private_table', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, errorEn: 'Platform under maintenance.', errorAr: analytics.settings.maintenanceMessage });
      }
      if (analytics.settings.shaddaArenaEnabled === false) {
        return done({ ok: false, errorEn: 'Shadda section is temporarily paused by admin.', errorAr: 'قسم الشدّة متوقف مؤقتاً من قِبل الإدارة.' });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, errorEn: 'Session temporarily restricted.', errorAr: 'جلستك مقيدة مؤقتاً.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, true);

      const gameType = String(payload.gameType || 'latsh').toLowerCase();
      const maxPlayers = Number(payload.maxPlayers) === 4 ? 4 : 2;
      const res = cardArena.createPrivateLinkTable(gameType, maxPlayers, buildCardPlayerMeta(socket));
      if (!res.ok) return done(res);

      syncSavedRoomForTable(res.table);
      const waitingPayload = cardArena.buildWaitingPayload(res.table);
      socket.emit('card_table_waiting', waitingPayload);
      broadcastStats();
      return done({ ok: true, table: waitingPayload });
    });

    // إعادة فتح غرفة شدّة محفوظة للمسجّلين بنفس الكود وإرسال إشعار دعوة فوري للأعضاء المتصلين
    socket.on('card_reopen_saved_room', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (!socket.data.userId) {
        return done({ ok: false, errorEn: 'Please sign in first.', errorAr: 'يرجى تسجيل الدخول أولاً.' });
      }
      if (analytics.settings.maintenanceMode || analytics.settings.shaddaArenaEnabled === false) {
        return done({ ok: false, errorEn: 'Shadda is temporarily unavailable.', errorAr: 'قسم الشدّة متوقف مؤقتاً.' });
      }
      const code = String((payload && payload.roomCode) || '').trim().toUpperCase();
      const saved = accounts.getSavedRoom(code);
      if (!saved || !saved.memberIds.includes(socket.data.userId)) {
        return done({ ok: false, errorEn: 'Saved room not found.', errorAr: 'الغرفة المحفوظة غير موجودة.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, true);

      const hostMeta = buildCardPlayerMeta(socket);
      const res = cardArena.createPrivateLinkTable(saved.gameType, saved.maxPlayers, hostMeta, saved.roomCode);
      if (!res.ok) return done(res);

      syncSavedRoomForTable(res.table);
      if (res.started) {
        analytics.recordGame(res.table.gameType);
        analytics.recordMatch();
        emitCardTableState(res.table, 'card_match_started');
      } else {
        emitCardTableWaiting(res.table);
        // إرسال إشعار فوري لجميع أعضاء هذه الغرفة المحفوظة المتصلين الآن
        const alreadySeated = new Set(res.table.players.map((p) => p.socketId));
        for (const memberId of saved.memberIds) {
          if (memberId === socket.data.userId) continue;
          for (const s of io.sockets.sockets.values()) {
            if (s.data && s.data.userId === memberId && !alreadySeated.has(s.id)) {
              s.emit('card_saved_room_ping', {
                roomCode: saved.roomCode,
                gameType: saved.gameType,
                maxPlayers: saved.maxPlayers,
                fromName: hostMeta.displayName
              });
            }
          }
        }
      }
      broadcastStats();
      return done({ ok: true, started: Boolean(res.started), table: cardArena.buildWaitingPayload(res.table) });
    });

    // الانضمام إلى طاولة شدّة خاصة عبر رابط الدعوة (?shadda=CODE)
    socket.on('card_join_private_table', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, errorEn: 'Platform under maintenance.', errorAr: analytics.settings.maintenanceMessage });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, errorEn: 'Session temporarily restricted.', errorAr: 'جلستك مقيدة مؤقتاً.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, true);

      const code = String(payload.code || '').trim();
      const res = cardArena.joinPrivateLinkTable(code, buildCardPlayerMeta(socket));
      if (!res.ok) return done(res);

      syncSavedRoomForTable(res.table);
      if (res.started) {
        analytics.recordGame(res.table.gameType);
        analytics.recordMatch();
        emitCardTableState(res.table, 'card_match_started');
      } else {
        emitCardTableWaiting(res.table);
      }
      broadcastStats();
      return done({ ok: true, started: Boolean(res.started), table: cardArena.buildWaitingPayload(res.table) });
    });

    socket.on('card_leave', () => {
      leaveCardTableCleanly(socket, true);
    });

    socket.on('card_action', (action = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const res = cardArena.handleAction(socket.id, action);
      if (!res.ok) return done(res);
      // تسجيل الفوز في سجل الغرفة المحفوظة عند انتهاء الجولة
      if (res.table && res.table.inviteCode && res.table.game) {
        const g = res.table.game;
        const isOver = g.phase === 'round_over' || Boolean(g.finished);
        if (isOver && !res.table._roundSaved) {
          res.table._roundSaved = true;
          const winnerIds = [];
          res.table.players.forEach((p, idx) => {
            const st = cardArena.buildStateForSeat(res.table, idx);
            if (p.userId && st && st.state && st.state.roundWinner === 'you') {
              winnerIds.push(p.userId);
            }
          });
          const updatedRoom = accounts.recordSavedRoomRound(res.table.inviteCode, winnerIds);
          if (updatedRoom) pushSavedRoomsRefresh(updatedRoom.memberIds);
        }
      }
      emitCardTableState(res.table, 'card_table_update');
      return done({ ok: true });
    });

    socket.on('card_rematch', (ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const res = cardArena.requestRematch(socket.id);
      if (!res.ok) return done({ ok: false });
      if (res.started) {
        if (res.table) res.table._roundSaved = false;
        emitCardTableState(res.table, 'card_table_update');
        return done({ ok: true, started: true });
      }
      for (const sid of res.otherSocketIds || []) {
        const pSock = io.sockets.sockets.get(sid);
        if (pSock) pSock.emit('card_rematch_requested', { votesCount: res.votesCount, needed: res.needed });
      }
      return done({ ok: true, started: false });
    });

    socket.on('card_chat', (rawText, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const table = cardArena.getTableForSocket(socket.id);
      if (!table) return done({ ok: false });
      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) return done({ ok: false, errorEn: 'Slow down!', errorAr: rate.reason });

      const check = inspectAndSanitizeMessage(rawText, {
        strictPrivacy: analytics.settings.piiShieldDefaultEnabled,
        profanityFilter: analytics.settings.profanityFilterEnabled,
        blockLinks: analytics.settings.linkBlockerEnabled,
        customBannedWords: analytics.settings.customBannedWords
      });
      if (!check.allowed) return done({ ok: false, errorEn: 'Blocked by filter.', errorAr: check.blockedReason });

      const sender = table.players.find((p) => p.socketId === socket.id);
      const sentAt = Date.now();
      for (const p of table.players) {
        if (p.socketId === socket.id) continue;
        const pSock = io.sockets.sockets.get(p.socketId);
        if (pSock) {
          pSock.emit('card_chat_receive', {
            senderName: sender ? sender.displayName : 'Player',
            text: check.cleanedText,
            sentAt
          });
        }
      }
      return done({ ok: true, text: check.cleanedText, sentAt });
    });

    // توافق الطرفين داخل طاولة الشدّة للعودة للعب معاً لاحقاً
    socket.on('card_mutual_connect', (ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.mutualFriendsEnabled === false) {
        return done({ ok: false, errorEn: 'Mutual friends feature is temporarily paused.', errorAr: 'ميزة التوافق والأصدقاء متوقفة مؤقتاً من قِبل الإدارة.' });
      }
      const table = cardArena.getTableForSocket(socket.id);
      if (!table || table.status !== 'playing') return done({ ok: false, errorEn: 'Not at an active table.', errorAr: 'لست على طاولة نشطة.' });
      const myIdx = table.players.findIndex((p) => p.socketId === socket.id);
      const targetIdx = table.maxPlayers === 4 ? (myIdx + 2) % 4 : (myIdx + 1) % 2;
      const partner = table.players[targetIdx];
      const pSock = partner ? io.sockets.sockets.get(partner.socketId) : null;
      if (!pSock) return done({ ok: false, errorEn: 'Player left.', errorAr: 'غادر اللاعب.' });

      const consentKey = `${table.tableId}_${[socket.id, pSock.id].sort().join('_')}`;
      const outcome = accounts.requestMutualConsent(consentKey, socket.id, pSock.id);
      if (outcome.status === 'waiting_partner') {
        pSock.emit('card_mutual_partner_requested');
        return done({ ok: true, status: 'waiting_partner' });
      }

      const { connectionToken } = outcome;
      socket.emit('mutual_connect_agreed', { connectionToken, alreadySignedIn: Boolean(socket.data.userId) });
      pSock.emit('mutual_connect_agreed', { connectionToken, alreadySignedIn: Boolean(pSock.data.userId) });

      if (socket.data.userId) {
        finalizeAndNotifyLink(accounts.attachAccountToConnection(connectionToken, socket.id, socket.data.userId));
      }
      if (pSock.data.userId) {
        finalizeAndNotifyLink(accounts.attachAccountToConnection(connectionToken, pSock.id, pSock.data.userId));
      }
      return done({ ok: true, status: 'agreed', connectionToken });
    });

    // دعوة صديق متوافق عليه لجولة شدّة خاصة مباشرة من قائمة الأصدقاء
    socket.on('card_friend_invite', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const fromUserId = socket.data.userId;
      const toUserId = String(payload.toUserId || '').trim();
      const gameType = String(payload.gameType || 'latsh').toLowerCase();
      if (!fromUserId || !accounts.areFriends(fromUserId, toUserId)) {
        return done({ ok: false, errorEn: 'You can only invite mutual friends.', errorAr: 'يمكنك دعوة الأصدقاء المتوافق معهم فقط.' });
      }
      const targetSockets = getSocketsForUser(toUserId);
      if (!targetSockets.length) {
        return done({ ok: false, errorEn: 'Your friend is offline right now.', errorAr: 'صديقك غير متصل حالياً.' });
      }
      const fromUser = accounts.usersById.get(fromUserId);
      const inv = cardArena.createFriendInvite({
        gameType,
        fromUserId,
        fromSocketId: socket.id,
        fromName: fromUser ? fromUser.displayName : 'Friend',
        fromCountry: socket.data.detectedCountry || config.WORLD_COUNTRIES[0],
        toUserId
      });
      if (!inv) return done({ ok: false, errorEn: 'Invalid game.', errorAr: 'لعبة غير صالحة.' });

      for (const ts of targetSockets) {
        ts.emit('card_friend_invite_received', {
          inviteId: inv.inviteId,
          gameType: inv.gameType,
          fromName: inv.fromName,
          fromCountry: inv.fromCountry
        });
      }
      return done({ ok: true, inviteId: inv.inviteId });
    });

    socket.on('card_friend_invite_accept', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const myUserId = socket.data.userId;
      if (!myUserId) return done({ ok: false });
      const inv = cardArena.consumeFriendInvite(payload.inviteId, myUserId);
      if (!inv) {
        return done({ ok: false, errorEn: 'Invite expired.', errorAr: 'انتهت صلاحية الدعوة.' });
      }
      const inviterSock = io.sockets.sockets.get(inv.fromSocketId);
      if (!inviterSock || !inviterSock.connected) {
        return done({ ok: false, errorEn: 'Friend disconnected.', errorAr: 'انقطع اتصال صديقك.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      disconnectFromCurrentRoom(inviterSock, true);
      leavePublicRoom(inviterSock);
      leaveCardTableCleanly(inviterSock, true);

      const table = cardArena.createTable({
        gameType: inv.gameType,
        maxPlayers: 2,
        players: [buildCardPlayerMeta(inviterSock), buildCardPlayerMeta(socket)],
        isFriendMatch: true,
        isPrivateLink: true
      });
      syncSavedRoomForTable(table);
      emitCardTableState(table, 'card_match_started');
      broadcastStats();
      return done({ ok: true, tableId: table.tableId });
    });

    socket.on('verify_human', async (token, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (socket.data.verifiedHuman) {
        return done({ ok: true });
      }
      const res = await verifyTurnstileToken(token, socket.data._tempTurnstileIp);
      if (res.success) {
        socket.data.verifiedHuman = true;
        socket.data._tempTurnstileIp = null;
        return done({ ok: true });
      }
      return done({ ok: false, error: res.reason });
    });

    socket.on('start_search', (payload = {}) => {
      if (analytics.settings.maintenanceMode) {
        return socket.emit('system_notice', {
          level: 'warn',
          text: `🚧 ${analytics.settings.maintenanceMessage}`
        });
      }

      const rate = rateLimiter.checkActionRate(socket.id);
      if (!rate.allowed) {
        return socket.emit('system_notice', { level: 'warn', text: rate.reason });
      }
      if (!socket.data.verifiedHuman) {
        return socket.emit('system_notice', {
          level: 'error',
          text: 'يرجى إكمال التحقق الأمني قبل بدء الدردشة.'
        });
      }

      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return socket.emit('system_notice', {
          level: 'error',
          text: 'حساب جلستك مقيد مؤقتاً بسبب بلاغات متكررة.'
        });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);

      // اعتماد الدولة حصراً من الـ IP الحقيقي للعميل (ممنوع التزوير أو الاختيار اليدوي)
      const country = socket.data.detectedCountry || config.WORLD_COUNTRIES[0];
      analytics.recordCountryActivity(country.code);
      const matchScope = payload.matchScope === 'same_country' ? 'same_country' : 'all';
      const lockCountry = Boolean(payload.lockCountry);
      const mode = config.sanitizeMode(payload.mode);
      const tags = config.sanitizeTags(payload.tags);
      const strictPrivacy =
        payload.strictPrivacy !== undefined
          ? Boolean(payload.strictPrivacy)
          : analytics.settings.piiShieldDefaultEnabled;

      const seeker = {
        socketId: socket.id,
        ipHash: socket.data.ipHash,
        country,
        matchScope,
        lockCountry,
        mode,
        tags,
        strictPrivacy,
        joinedAt: Date.now()
      };

      socket.data.lastPrefs = seeker;

      const result = matchmaker.enqueueOrMatch(seeker);
      if (result.matched) {
        emitMatchResult(result);
      } else {
        socket.emit('waiting', {
          mode: config.CHAT_MODES[mode],
          country,
          tags,
          matchScope
        });
        broadcastStats();
      }
    });

    socket.on('cancel_search', () => {
      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
    });

    const VALID_TEXT_EFFECTS = new Set(['normal', 'neon', 'fire', 'gold', 'rainbow', 'bounce']);
    const VALID_STICKER_IDS = new Set([
      'fire', 'laugh', 'heart', 'party', 'clap', 'cool', 'salute', 'crown',
      'coffee', 'rose', 'rocket', 'shadda', 'wow', 'music', 'hands', 'gg', 'sparkle', 'broken'
    ]);

    function sanitizeTextEffect(raw) {
      const k = String(raw || 'normal').trim().toLowerCase();
      return VALID_TEXT_EFFECTS.has(k) ? k : 'normal';
    }

    socket.on('send_message', (payload, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) {
        return done({ ok: false, error: 'لست متصلاً بشخص حالياً.' });
      }

      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) {
        socket.emit('system_notice', { level: 'warn', text: rate.reason });
        return done({ ok: false, error: rate.reason });
      }

      const isObj = payload && typeof payload === 'object';
      const stickerId = isObj && payload.stickerId ? String(payload.stickerId).trim().toLowerCase() : null;
      if (stickerId && VALID_STICKER_IDS.has(stickerId)) {
        analytics.recordMessage();
        touchRoomActivity(roomInfo.roomId);
        const sentAt = Date.now();
        socket.to(roomInfo.roomId).emit('receive_message', { kind: 'sticker', stickerId, sentAt });
        return done({ ok: true, kind: 'sticker', stickerId, sentAt });
      }

      const rawText = isObj ? payload.text : payload;
      const effect = isObj ? sanitizeTextEffect(payload.effect) : 'normal';

      const check = inspectAndSanitizeMessage(rawText, {
        strictPrivacy: roomInfo.strictPrivacy && analytics.settings.piiShieldDefaultEnabled,
        profanityFilter: analytics.settings.profanityFilterEnabled,
        blockLinks: analytics.settings.linkBlockerEnabled,
        customBannedWords: analytics.settings.customBannedWords
      });

      if (!check.allowed) {
        if (check.violationType === 'profanity_blocked' || check.violationType === 'link_blocked') {
          const note =
            check.violationType === 'link_blocked'
              ? 'حجب رابط خارجي'
              : check.matchedWord
                ? `حجب كلمة مسيئة: «${check.matchedWord}»`
                : 'حجب كلمة مسيئة';
          analytics.recordIncident(check.violationType, {
            ipHash: socket.data.ipHash,
            country: (socket.data.lastPrefs && socket.data.lastPrefs.country.code) || 'ALL',
            note
          });
        }
        socket.emit('system_notice', { level: 'warn', text: check.blockedReason });
        return done({ ok: false, error: check.blockedReason });
      }

      if (check.piiRedacted) {
        analytics.recordIncident('pii_redacted', {
          ipHash: socket.data.ipHash,
          country: (socket.data.lastPrefs && socket.data.lastPrefs.country.code) || 'ALL',
          note: 'إخفاء بيانات شخصية لحماية المستخدم'
        });
      }

      analytics.recordMessage();
      touchRoomActivity(roomInfo.roomId);

      const sentAt = Date.now();

      socket.to(roomInfo.roomId).emit('receive_message', {
        text: check.cleanedText,
        effect,
        sentAt
      });

      if (check.warnings && check.warnings.length > 0) {
        socket.emit('system_notice', {
          level: 'info',
          text: `🛡️ ${check.warnings.join(' ')}`
        });
      }

      return done({
        ok: true,
        cleanedText: check.cleanedText,
        effect,
        sentAt
      });
    });

    // إرسال صورة مضغوطة أو رسالة صوتية مؤقتة في الدردشة الثنائية (بلا تخزين)
    socket.on('send_media', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.mediaSharingEnabled === false) {
        return done({ ok: false, error: 'مشاركة الصور والصوتيات معطّلة مؤقتاً من قِبل الإدارة.' });
      }
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) {
        return done({ ok: false, error: 'لست متصلاً بشخص حالياً.' });
      }

      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) {
        return done({ ok: false, error: rate.reason });
      }

      const check = validateMediaDataUrl(payload.kind, payload.dataUrl);
      if (!check.valid) {
        return done({ ok: false, error: check.reason });
      }

      const durationSec = Math.min(35, Math.max(0, Math.round(Number(payload.durationSec) || 0)));
      const sentAt = Date.now();
      analytics.recordMessage();
      touchRoomActivity(roomInfo.roomId);

      socket.to(roomInfo.roomId).emit('receive_media', {
        kind: check.kind,
        dataUrl: check.dataUrl,
        durationSec,
        sentAt
      });

      return done({
        ok: true,
        kind: check.kind,
        dataUrl: check.dataUrl,
        durationSec,
        sentAt
      });
    });

    socket.on('typing', (isTyping) => {
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (roomInfo) {
        if (isTyping) touchRoomActivity(roomInfo.roomId);
        socket.to(roomInfo.roomId).emit('partner_typing', Boolean(isTyping));
      }
    });

    socket.on('skip', () => {
      const rate = rateLimiter.checkActionRate(socket.id);
      if (!rate.allowed) {
        return socket.emit('system_notice', { level: 'warn', text: rate.reason });
      }
      disconnectFromCurrentRoom(socket, true, 'انتقل الطرف الآخر إلى محادثة جديدة.');

      const prefs = socket.data.lastPrefs;
      if (!prefs) {
        return socket.emit('waiting', { mode: config.CHAT_MODES.general });
      }

      const freshSeeker = { ...prefs, joinedAt: Date.now() };
      const result = matchmaker.enqueueOrMatch(freshSeeker);
      if (result.matched) {
        emitMatchResult(result);
      } else {
        socket.emit('waiting', {
          mode: config.CHAT_MODES[freshSeeker.mode],
          country: freshSeeker.country,
          tags: freshSeeker.tags,
          matchScope: freshSeeker.matchScope
        });
        broadcastStats();
      }
    });

    socket.on('report', (payload = {}) => {
      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;

      const reasonLabel = resolveReportReasonLabel(
        typeof payload === 'string' ? payload : payload && payload.reason
      );

      matchmaker.blockPair(
        socket.data.ipHash,
        roomInfo.partnerIpHash,
        socket.id,
        roomInfo.partnerSocketId
      );
      const reportOutcome = rateLimiter.recordReport(socket.data.ipHash, roomInfo.partnerIpHash);

      analytics.recordIncident('report', {
        ipHash: roomInfo.partnerIpHash,
        country: (socket.data.lastPrefs && socket.data.lastPrefs.country.code) || 'ALL',
        note: reportOutcome.bannedNow
          ? `بلاغ (${reasonLabel}) — أدى لحظر مؤقت تلقائي`
          : `بلاغ ثنائي: ${reasonLabel}`
      });

      const partnerSocket = io.sockets.sockets.get(roomInfo.partnerSocketId);
      disconnectFromCurrentRoom(socket, true, 'تم إنهاء المحادثة من قِبل الطرف الآخر.');

      if (reportOutcome.bannedNow && partnerSocket) {
        partnerSocket.emit('system_notice', {
          level: 'error',
          text: 'تم تقييد جلستك مؤقتاً بسبب تلقي عدة بلاغات مخالفة.'
        });
        partnerSocket.disconnect(true);
      }

      socket.emit('reported_success', {
        text: '🚫 تم تسجيل البلاغ وحظر هذا المستخدم من الظهور لك مجدداً.'
      });
    });

    // الألعاب السبعة (بما فيها الشطرنج والشدّة الثنائية)
    socket.on('game_start', (gameType) => {
      const rate = rateLimiter.checkActionRate(socket.id);
      if (!rate.allowed) {
        return socket.emit('system_notice', { level: 'warn', text: rate.reason });
      }

      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;
      touchRoomActivity(roomInfo.roomId);

      if (['icebreaker', 'wyr', 'rps', 'ttt', 'c4', 'chess', 'basra'].includes(gameType)) {
        analytics.recordGame(gameType);
        const rMeta = roomActivity.get(roomInfo.roomId);
        if (rMeta) rMeta.activeGame = gameType;
      }

      if (gameType === 'icebreaker') {
        const card = gameEngine.triggerIcebreaker(roomInfo.roomId);
        io.to(roomInfo.roomId).emit('game_event', card);
      } else if (gameType === 'wyr') {
        const card = gameEngine.startWouldYouRather(roomInfo.roomId);
        io.to(roomInfo.roomId).emit('game_event', card);
      } else if (gameType === 'rps') {
        const card = gameEngine.startRPS(roomInfo.roomId);
        io.to(roomInfo.roomId).emit('game_event', card);
      } else if (gameType === 'ttt') {
        const payload = gameEngine.startTicTacToe(roomInfo.roomId, socket.id, roomInfo.partnerSocketId);
        io.to(payload.xSocketId).emit('game_event', payload.forX);
        io.to(payload.oSocketId).emit('game_event', payload.forO);
      } else if (gameType === 'c4') {
        const payload = gameEngine.startConnectFour(roomInfo.roomId, socket.id, roomInfo.partnerSocketId);
        io.to(payload.rSocketId).emit('game_event', payload.forR);
        io.to(payload.ySocketId).emit('game_event', payload.forY);
      } else if (gameType === 'chess') {
        const payload = gameEngine.startChess(roomInfo.roomId, socket.id, roomInfo.partnerSocketId);
        io.to(payload.wSocketId).emit('game_event', payload.forW);
        io.to(payload.bSocketId).emit('game_event', payload.forB);
      } else if (gameType === 'basra') {
        const payload = gameEngine.startBasra(roomInfo.roomId, socket.id, roomInfo.partnerSocketId);
        io.to(payload.p1SocketId).emit('game_event', payload.forP1);
        io.to(payload.p2SocketId).emit('game_event', payload.forP2);
      }
    });

    socket.on('game_move', (payload = {}) => {
      const rate = rateLimiter.checkActionRate(socket.id);
      if (!rate.allowed) return;

      const roomInfo = matchmaker.getRoomInfo(socket.id);
      if (!roomInfo) return;
      touchRoomActivity(roomInfo.roomId);

      const { type, gameId, move } = payload;

      if (type === 'wyr') {
        const res = gameEngine.voteWouldYouRather(
          roomInfo.roomId,
          socket.id,
          roomInfo.partnerSocketId,
          gameId,
          move
        );
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        if (res.resolved) {
          socket.emit('game_update', { type: 'wyr_result', gameId, ...res.forMe });
          io.to(roomInfo.partnerSocketId).emit('game_update', {
            type: 'wyr_result',
            gameId,
            ...res.forPartner
          });
        } else {
          socket.emit('game_update', { type: 'wyr_waiting', gameId });
        }
      } else if (type === 'rps') {
        const res = gameEngine.playRPS(
          roomInfo.roomId,
          socket.id,
          roomInfo.partnerSocketId,
          gameId,
          move
        );
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        if (res.resolved) {
          socket.emit('game_update', { type: 'rps_result', gameId, ...res.forMe });
          io.to(roomInfo.partnerSocketId).emit('game_update', {
            type: 'rps_result',
            gameId,
            ...res.forPartner
          });
        } else {
          socket.emit('game_update', { type: 'rps_waiting', gameId });
        }
      } else if (type === 'ttt') {
        const res = gameEngine.playTicTacToe(roomInfo.roomId, socket.id, gameId, move);
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        const p = res.payload;
        io.to(p.xSocketId).emit('game_update', p.forX);
        io.to(p.oSocketId).emit('game_update', p.forO);
      } else if (type === 'c4') {
        const res = gameEngine.playConnectFour(roomInfo.roomId, socket.id, gameId, move);
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        const p = res.payload;
        io.to(p.rSocketId).emit('game_update', p.forR);
        io.to(p.ySocketId).emit('game_update', p.forY);
      } else if (type === 'chess') {
        const res = gameEngine.playChess(roomInfo.roomId, socket.id, gameId, move);
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        const p = res.payload;
        io.to(p.wSocketId).emit('game_update', p.forW);
        io.to(p.bSocketId).emit('game_update', p.forB);
      } else if (type === 'basra') {
        const res = gameEngine.playBasra(roomInfo.roomId, socket.id, gameId, move);
        if (res.error) return socket.emit('system_notice', { level: 'warn', text: res.error });
        const p = res.payload;
        io.to(p.p1SocketId).emit('game_update', p.forP1);
        io.to(p.p2SocketId).emit('game_update', p.forP2);
      }
    });

    // =========================================================================
    // الديوانيات الجماعية حسب كل دولة (مؤقتة في الذاكرة وبنفس منظومة الحماية)
    // =========================================================================
    socket.on('join_public_room', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, error: `🚧 ${analytics.settings.maintenanceMessage}` });
      }
      if (analytics.settings.publicRoomEnabled === false) {
        return done({ ok: false, error: 'الديوانيات مغلقة مؤقتاً من قِبل الإدارة.' });
      }
      if (!socket.data.verifiedHuman) {
        return done({ ok: false, error: 'يرجى إكمال التحقق الأمني أولاً.' });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, error: 'جلستك مقيدة مؤقتاً بسبب بلاغات متكررة.' });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);

      // اعتماد دولة وهوية المستخدم حصراً من الـ IP الحقيقي للعميل (ممنوع التزوير)
      const userCountry = socket.data.detectedCountry || config.WORLD_COUNTRIES[0];
      analytics.recordCountryActivity(userCountry.code);
      // دولة الديوانية المطلوبة (يمكنه دخول ديوانية دولته أو أي دولة أخرى في العالم أو العامة ALL، بينما علمه الفعلي يبقى من IP)
      const roomCountry = config.sanitizeCountry(payload.roomCountry || userCountry.code);
      const roomKey = roomCountry.code;
      const roomChannel = getDiwaniyaChannel(roomKey);

      const seed = socket.data.sessionId.replace(/\D/g, '').slice(0, 4) || String(Math.floor(100 + Math.random() * 899));
      const nickname = sanitizeGuestNickname(payload.nickname, seed);

      const member = {
        roomKey,
        roomChannel,
        roomCountry,
        sessionId: socket.data.sessionId,
        nickname,
        country: userCountry,
        ipHash: socket.data.ipHash
      };
      publicRoomMembers.set(socket.id, member);
      publicSessionToSocket.set(member.sessionId, { socketId: socket.id, ipHash: socket.data.ipHash });
      socket.join(roomChannel);

      const roomCount = getDiwaniyaCount(roomKey);
      io.to(roomChannel).emit('public_room_stats', { roomKey, count: roomCount });
      broadcastStats();

      return done({
        ok: true,
        mySessionId: member.sessionId,
        nickname: member.nickname,
        country: member.country,
        roomCountry,
        count: roomCount,
        voiceRoster: getPublicVoiceRoster(roomKey),
        history: diwaniyaHistories.get(roomKey) || []
      });
    });

    socket.on('leave_public_room', () => {
      leavePublicRoom(socket);
    });

    // الدردشة الصوتية الجماعية داخل الديوانيات (WebRTC P2P Mesh مجاني 100% — حتى 8 متحدثين في كل ديوانية)
    socket.on('public_voice_join', (ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode || analytics.settings.publicRoomEnabled === false) {
        return done({ ok: false, errorEn: 'Lounge voice is temporarily unavailable.', errorAr: 'الدردشة الصوتية بالديوانية متوقفة مؤقتاً.' });
      }
      const member = publicRoomMembers.get(socket.id);
      if (!member) {
        return done({ ok: false, errorEn: 'Join a country lounge first.', errorAr: 'ادخل إلى ديوانية أولاً.' });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({ ok: false, errorEn: 'Session restricted.', errorAr: 'جلستك مقيدة مؤقتاً.' });
      }

      let ch = publicVoiceChannels.get(member.roomKey);
      if (!ch) {
        ch = new Map();
        publicVoiceChannels.set(member.roomKey, ch);
      }
      if (!ch.has(socket.id) && ch.size >= MAX_LOUNGE_VOICE_PEERS) {
        return done({
          ok: false,
          errorEn: `Voice stage is full (${MAX_LOUNGE_VOICE_PEERS}/${MAX_LOUNGE_VOICE_PEERS} speakers).`,
          errorAr: `منصة الصوت ممتلئة حالياً (${MAX_LOUNGE_VOICE_PEERS}/${MAX_LOUNGE_VOICE_PEERS} متحدثين).`
        });
      }

      const existingPeers = Array.from(ch.values())
        .filter((p) => p.socketId !== socket.id)
        .map((p) => ({
          sessionId: p.sessionId,
          nickname: p.nickname,
          country: p.country,
          muted: Boolean(p.muted)
        }));

      const myVoicePeer = {
        socketId: socket.id,
        sessionId: member.sessionId,
        nickname: member.nickname,
        country: member.country,
        muted: false
      };
      ch.set(socket.id, myVoicePeer);

      for (const peer of ch.values()) {
        if (peer.socketId === socket.id) continue;
        const ps = io.sockets.sockets.get(peer.socketId);
        if (ps && ps.connected) {
          ps.emit('public_voice_peer_joined', {
            sessionId: myVoicePeer.sessionId,
            nickname: myVoicePeer.nickname,
            country: myVoicePeer.country,
            muted: false
          });
        }
      }

      const roster = getPublicVoiceRoster(member.roomKey);
      io.to(member.roomChannel).emit('public_voice_roster', {
        roomKey: member.roomKey,
        roster
      });

      return done({
        ok: true,
        mySessionId: member.sessionId,
        peers: existingPeers,
        roster
      });
    });

    socket.on('public_voice_signal', (payload = {}) => {
      if (!payload || !payload.targetSessionId || !payload.data || typeof payload.data !== 'object') return;
      const member = publicRoomMembers.get(socket.id);
      if (!member) return;
      const ch = publicVoiceChannels.get(member.roomKey);
      if (!ch || !ch.has(socket.id)) return;
      if (JSON.stringify(payload.data).length > 24576) return;

      const targetSessionId = String(payload.targetSessionId).trim();
      for (const peer of ch.values()) {
        if (peer.sessionId === targetSessionId) {
          const ts = io.sockets.sockets.get(peer.socketId);
          if (ts && ts.connected) {
            ts.emit('public_voice_signal', {
              fromSessionId: member.sessionId,
              data: payload.data
            });
          }
          break;
        }
      }
    });

    socket.on('public_voice_mute', (payload = {}) => {
      const member = publicRoomMembers.get(socket.id);
      if (!member) return;
      const ch = publicVoiceChannels.get(member.roomKey);
      const entry = ch ? ch.get(socket.id) : null;
      if (!entry) return;
      entry.muted = Boolean(payload && payload.muted);
      io.to(member.roomChannel).emit('public_voice_roster', {
        roomKey: member.roomKey,
        roster: getPublicVoiceRoster(member.roomKey)
      });
    });

    socket.on('public_voice_leave', () => {
      leavePublicVoiceChannel(socket);
    });

    socket.on('public_send_message', (payload, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const member = publicRoomMembers.get(socket.id);
      if (!member) {
        return done({ ok: false, error: 'أنت لست داخل أي ديوانية.' });
      }
      if (analytics.settings.publicRoomEnabled === false) {
        return done({ ok: false, error: 'الديوانيات مغلقة مؤقتاً.' });
      }

      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) {
        return done({ ok: false, error: rate.reason });
      }

      const isObj = payload && typeof payload === 'object';
      const stickerId = isObj && payload.stickerId ? String(payload.stickerId).trim().toLowerCase() : null;
      if (stickerId && VALID_STICKER_IDS.has(stickerId)) {
        analytics.recordMessage();
        const msg = {
          id: `pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          roomKey: member.roomKey,
          senderSessionId: member.sessionId,
          nickname: member.nickname,
          country: member.country,
          kind: 'sticker',
          stickerId,
          sentAt: Date.now()
        };
        let history = diwaniyaHistories.get(member.roomKey);
        if (!history) {
          history = [];
          diwaniyaHistories.set(member.roomKey, history);
        }
        history.push(msg);
        if (history.length > MAX_PUBLIC_HISTORY) history.shift();
        io.to(member.roomChannel).emit('public_receive_message', msg);
        return done({ ok: true });
      }

      const rawText = isObj ? payload.text : payload;
      const effect = isObj ? sanitizeTextEffect(payload.effect) : 'normal';

      const check = inspectAndSanitizeMessage(rawText, {
        strictPrivacy: analytics.settings.piiShieldDefaultEnabled,
        profanityFilter: analytics.settings.profanityFilterEnabled,
        blockLinks: analytics.settings.linkBlockerEnabled,
        customBannedWords: analytics.settings.customBannedWords
      });

      if (!check.allowed) {
        if (check.violationType === 'profanity_blocked' || check.violationType === 'link_blocked') {
          const detail =
            check.violationType === 'link_blocked'
              ? 'حجب رابط'
              : check.matchedWord
                ? `حجب كلمة مسيئة: «${check.matchedWord}»`
                : 'حجب كلمة مسيئة';
          analytics.recordIncident(check.violationType, {
            ipHash: socket.data.ipHash,
            country: member.country.code,
            note: `ديوانية ${member.roomCountry.name}: ${detail}`
          });
        }
        return done({ ok: false, error: check.blockedReason });
      }

      if (check.piiRedacted) {
        analytics.recordIncident('pii_redacted', {
          ipHash: socket.data.ipHash,
          country: member.country.code,
          note: `ديوانية ${member.roomCountry.name}: إخفاء بيانات شخصية`
        });
      }

      analytics.recordMessage();

      const msg = {
        id: `pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roomKey: member.roomKey,
        senderSessionId: member.sessionId,
        nickname: member.nickname,
        country: member.country,
        text: check.cleanedText,
        effect,
        sentAt: Date.now()
      };

      let history = diwaniyaHistories.get(member.roomKey);
      if (!history) {
        history = [];
        diwaniyaHistories.set(member.roomKey, history);
      }
      history.push(msg);
      if (history.length > MAX_PUBLIC_HISTORY) {
        history.shift();
      }

      io.to(member.roomChannel).emit('public_receive_message', msg);

      return done({
        ok: true,
        warning: check.warnings && check.warnings.length > 0 ? `🛡️ ${check.warnings.join(' ')}` : null
      });
    });

    // إرسال صورة أو ملف صوتي داخل ديوانية الدولة (مؤقت في الذاكرة فقط)
    socket.on('public_send_media', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.mediaSharingEnabled === false) {
        return done({ ok: false, error: 'مشاركة الصور والصوتيات معطّلة مؤقتاً من قِبل الإدارة.' });
      }
      const member = publicRoomMembers.get(socket.id);
      if (!member) {
        return done({ ok: false, error: 'أنت لست داخل أي ديوانية.' });
      }
      if (analytics.settings.publicRoomEnabled === false) {
        return done({ ok: false, error: 'الديوانيات مغلقة مؤقتاً.' });
      }

      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) {
        return done({ ok: false, error: rate.reason });
      }

      const check = validateMediaDataUrl(payload.kind, payload.dataUrl);
      if (!check.valid) {
        return done({ ok: false, error: check.reason });
      }

      analytics.recordMessage();
      const durationSec = Math.min(35, Math.max(0, Math.round(Number(payload.durationSec) || 0)));
      const msg = {
        id: `pmed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roomKey: member.roomKey,
        senderSessionId: member.sessionId,
        nickname: member.nickname,
        country: member.country,
        kind: check.kind,
        dataUrl: check.dataUrl,
        durationSec,
        sentAt: Date.now()
      };

      let history = diwaniyaHistories.get(member.roomKey);
      if (!history) {
        history = [];
        diwaniyaHistories.set(member.roomKey, history);
      }
      history.push(msg);
      if (history.length > MAX_PUBLIC_HISTORY) {
        history.shift();
      }

      io.to(member.roomChannel).emit('public_receive_message', msg);
      return done({ ok: true });
    });

    socket.on('public_report_user', (targetOrPayload, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const member = publicRoomMembers.get(socket.id);
      const targetSessionId =
        typeof targetOrPayload === 'object' && targetOrPayload !== null
          ? targetOrPayload.targetSessionId
          : targetOrPayload;
      const reasonLabel = resolveReportReasonLabel(
        typeof targetOrPayload === 'object' && targetOrPayload !== null
          ? targetOrPayload.reason
          : 'other'
      );
      if (!member || !targetSessionId || targetSessionId === member.sessionId) {
        return done({ ok: false, error: 'لا يمكن الإبلاغ عن هذه الرسالة.' });
      }
      const target = publicSessionToSocket.get(String(targetSessionId));
      if (!target) {
        return done({ ok: true, text: 'تم تسجيل البلاغ.' });
      }

      const outcome = rateLimiter.recordReport(socket.data.ipHash, target.ipHash);
      analytics.recordIncident('report', {
        ipHash: target.ipHash,
        country: member.country.code,
        note: outcome.bannedNow
          ? `ديوانية ${member.roomCountry.name}: بلاغ (${reasonLabel}) — أدى لحظر مؤقت تلقائي`
          : `ديوانية ${member.roomCountry.name}: بلاغ (${reasonLabel})`
      });

      if (outcome.bannedNow) {
        const targetSock = io.sockets.sockets.get(target.socketId);
        if (targetSock) {
          leavePublicRoom(targetSock);
          targetSock.emit('system_notice', {
            level: 'error',
            text: 'تم تقييد جلستك مؤقتاً بسبب بلاغات متكررة في الغرفة الجماعية.'
          });
          targetSock.disconnect(true);
        }
      }

      return done({ ok: true, text: '🚫 تم تسجيل البلاغ ضد هذا المشارك بنجاح.' });
    });

    // =========================================================================
    // دردشة الفيديو العشوائية (WebRTC P2P Signaling فقط — استهلاك شبه صفر على الخادم)
    // =========================================================================
    function removeFromVideoQueue(sockId) {
      const idx = videoQueue.findIndex((q) => q.socketId === sockId);
      if (idx !== -1) {
        videoQueue.splice(idx, 1);
        return true;
      }
      return false;
    }

    function leaveVideoRoomCleanly(sock, notifyPartner = true, reasonText = null, exitedVideoMode = false) {
      const wasQueued = removeFromVideoQueue(sock.id);
      const wasActive = exitedVideoMode ? videoActiveSockets.delete(sock.id) : false;
      const vRoomId = socketToVideoRoom.get(sock.id);
      if (!vRoomId) {
        if (wasQueued || wasActive) broadcastStats();
        return;
      }
      const room = videoRooms.get(vRoomId);
      socketToVideoRoom.delete(sock.id);
      if (!room) return;
      const partnerId = room.socketA === sock.id ? room.socketB : room.socketA;
      socketToVideoRoom.delete(partnerId);
      videoRooms.delete(vRoomId);
      accounts.clearRoomConsent(vRoomId);
      if (notifyPartner) {
        const pSock = io.sockets.sockets.get(partnerId);
        if (pSock) {
          pSock.emit('video_partner_left', { reason: reasonText || '' });
        }
      }
      broadcastStats();
    }

    function matchOrQueueVideo(sock, prefs) {
      removeFromVideoQueue(sock.id);
      const myCountry = sock.data.detectedCountry || config.WORLD_COUNTRIES[0];
      const matchIdx = videoQueue.findIndex((other) => {
        if (other.socketId === sock.id) return false;
        if (matchmaker.isPairBlocked(sock.data.ipHash, other.ipHash, sock.id, other.socketId)) return false;
        if (prefs.lockCountry && myCountry.code !== 'ALL' && other.country.code !== myCountry.code) return false;
        if (other.lockCountry && other.country.code !== 'ALL' && myCountry.code !== other.country.code) return false;
        return true;
      });

      if (matchIdx !== -1) {
        const [partner] = videoQueue.splice(matchIdx, 1);
        const pSock = io.sockets.sockets.get(partner.socketId);
        if (!pSock || !pSock.connected) {
          return matchOrQueueVideo(sock, prefs);
        }
        const vRoomId = `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        const room = {
          roomId: vRoomId,
          socketA: partner.socketId,
          socketB: sock.id,
          ipHashA: partner.ipHash,
          ipHashB: sock.data.ipHash,
          countryA: partner.country,
          countryB: myCountry,
          createdAt: Date.now()
        };
        videoRooms.set(vRoomId, room);
        socketToVideoRoom.set(partner.socketId, vRoomId);
        socketToVideoRoom.set(sock.id, vRoomId);
        analytics.recordMatch();

        pSock.emit('video_matched', {
          roomId: vRoomId,
          isInitiator: true,
          partnerCountry: myCountry
        });
        sock.emit('video_matched', {
          roomId: vRoomId,
          isInitiator: false,
          partnerCountry: partner.country
        });
        broadcastStats();
        return { matched: true };
      }

      videoQueue.push({
        socketId: sock.id,
        ipHash: sock.data.ipHash,
        country: myCountry,
        matchScope: prefs.matchScope,
        lockCountry: prefs.lockCountry,
        joinedAt: Date.now()
      });
      sock.emit('video_waiting', { waitingCount: videoQueue.length });
      broadcastStats();
      return { matched: false };
    }

    socket.on('video_start_search', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.maintenanceMode) {
        return done({ ok: false, errorEn: 'Platform under maintenance.', errorAr: analytics.settings.maintenanceMessage });
      }
      if (analytics.settings.videoChatEnabled === false) {
        return done({ ok: false, errorEn: 'Video chat is temporarily paused by admin.', errorAr: 'دردشة الفيديو متوقفة مؤقتاً من قِبل الإدارة.' });
      }
      if (!payload || payload.ageConfirmed18 !== true) {
        return done({
          ok: false,
          errorEn: '🔞 You must confirm you are 18+ to enter Live Video Chat.',
          errorAr: '🔞 يجب تأكيد أن عمرك 18 عاماً فأكثر لدخول دردشة الفيديو (يُمنع دخول الأطفال).'
        });
      }
      const ban = rateLimiter.isBanned(socket.data.ipHash);
      if (ban.banned) {
        return done({
          ok: false,
          errorEn: '🚫 Access to the platform is blocked due to a policy violation.',
          errorAr: '🚫 تم منعك من دخول المنصة بسبب مخالفة سياسة الأمان والأخلاق.'
        });
      }

      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, false);
      videoActiveSockets.add(socket.id);

      const prefs = {
        matchScope: payload.matchScope === 'same_country' ? 'same_country' : 'all',
        lockCountry: Boolean(payload.lockCountry)
      };
      socket.data.lastVideoPrefs = prefs;
      matchOrQueueVideo(socket, prefs);
      return done({ ok: true });
    });

    socket.on('video_signal', (payload = {}) => {
      const vRoomId = socketToVideoRoom.get(socket.id);
      if (!vRoomId) return;
      const room = videoRooms.get(vRoomId);
      if (!room) return;
      const partnerId = room.socketA === socket.id ? room.socketB : room.socketA;
      const pSock = io.sockets.sockets.get(partnerId);
      if (!pSock) return;
      // تمرير إشارات WebRTC فقط بدون أي تخزين
      if (payload.type === 'offer' || payload.type === 'answer') {
        pSock.emit('video_signal', { type: payload.type, sdp: payload.sdp });
      } else if (payload.type === 'ice' && payload.candidate) {
        pSock.emit('video_signal', { type: 'ice', candidate: payload.candidate });
      }
    });

    socket.on('video_chat_msg', (rawText, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const vRoomId = socketToVideoRoom.get(socket.id);
      const room = vRoomId ? videoRooms.get(vRoomId) : null;
      if (!room) return done({ ok: false });
      const rate = rateLimiter.checkMessageRate(socket.id);
      if (!rate.allowed) return done({ ok: false, errorEn: 'Slow down!', errorAr: rate.reason });

      const check = inspectAndSanitizeMessage(rawText, {
        strictPrivacy: analytics.settings.piiShieldDefaultEnabled,
        profanityFilter: analytics.settings.profanityFilterEnabled,
        blockLinks: analytics.settings.linkBlockerEnabled,
        customBannedWords: analytics.settings.customBannedWords
      });
      if (!check.allowed) {
        if (check.violationType === 'profanity_blocked' || check.violationType === 'link_blocked') {
          analytics.recordIncident(check.violationType, {
            ipHash: socket.data.ipHash,
            country: (socket.data.detectedCountry && socket.data.detectedCountry.code) || 'ALL',
            note: check.matchedWord ? `فيديو — حجب كلمة مسيئة: «${check.matchedWord}»` : 'فيديو — حجب مخالفة'
          });
        }
        return done({ ok: false, errorEn: 'Message blocked by safety filter.', errorAr: check.blockedReason });
      }

      const partnerId = room.socketA === socket.id ? room.socketB : room.socketA;
      const pSock = io.sockets.sockets.get(partnerId);
      const sentAt = Date.now();
      analytics.recordMessage();
      if (pSock) {
        pSock.emit('video_chat_receive', { text: check.cleanedText, sentAt });
      }
      return done({ ok: true, text: check.cleanedText, sentAt });
    });

    socket.on('video_skip', () => {
      videoActiveSockets.add(socket.id);
      leaveVideoRoomCleanly(socket, true, null, false);
      const prefs = socket.data.lastVideoPrefs || { matchScope: 'all', lockCountry: false };
      matchOrQueueVideo(socket, prefs);
    });

    socket.on('video_leave', () => {
      leaveVideoRoomCleanly(socket, true, null, true);
    });

    socket.on('video_report', (payload = {}, ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      const vRoomId = socketToVideoRoom.get(socket.id);
      const room = vRoomId ? videoRooms.get(vRoomId) : null;
      if (!room) return done({ ok: false });

      const partnerId = room.socketA === socket.id ? room.socketB : room.socketA;
      const partnerIpHash = room.socketA === socket.id ? room.ipHashB : room.ipHashA;
      const partnerCountryCode =
        (room.socketA === socket.id ? room.countryB && room.countryB.code : room.countryA && room.countryA.code) || 'ALL';

      // منع تكرار البلاغ لنفس الغرفة أكثر من مرة
      if (!room.reportedBy) room.reportedBy = new Set();
      if (room.reportedBy.has(socket.data.ipHash)) return done({ ok: false });
      room.reportedBy.add(socket.data.ipHash);

      const VIDEO_VIOLATION_RULES = {
        nudity: {
          baseMinutes: 1440, // 24 ساعة فوراً (وتصعد إلى 7 أيام عند التكرار)
          severe: true,
          labelAr: '🔞 تعري أو محتوى إباحي / غير أخلاقي',
          labelEn: 'Nudity or explicit sexual content'
        },
        underage: {
          baseMinutes: 1440, // 24 ساعة فوراً لحماية الأطفال
          severe: true,
          labelAr: '🚸 قاصر / طفل أقل من 18 عاماً',
          labelEn: 'Underage / minor under 18'
        },
        harassment: {
          baseMinutes: 120, // ساعتان فوراً (وتصعد لـ 24 ساعة عند التكرار)
          severe: true,
          labelAr: '⚠️ تحرش أو سلوك غير لائق بالفيديو',
          labelEn: 'Harassment or inappropriate video behavior'
        },
        profanity: {
          baseMinutes: 120,
          severe: false,
          labelAr: '🤬 ألفاظ مسيئة أو خطاب كراهية',
          labelEn: 'Abusive language or hate speech'
        },
        spam: {
          baseMinutes: 120,
          severe: false,
          labelAr: '📢 إزعاج أو احتيال',
          labelEn: 'Spam or scam'
        }
      };

      const rawKey = String((payload && payload.reason) || 'nudity').trim().toLowerCase();
      const rule = VIDEO_VIOLATION_RULES[rawKey] || VIDEO_VIOLATION_RULES.nudity;

      matchmaker.blockPair(socket.data.ipHash, partnerIpHash, socket.id, partnerId);

      // تطبيق حظر فوري وصارم على مستوى المنصة بالكامل (وليس فقط غرفة الفيديو)
      const banOutcome = rateLimiter.strictBan(
        partnerIpHash,
        rule.baseMinutes,
        rule.labelAr,
        rule.severe
      );

      const durLabelAr =
        banOutcome.durationMinutes >= 1440
          ? `${Math.round(banOutcome.durationMinutes / 1440)} يوم`
          : `${Math.round(banOutcome.durationMinutes / 60)} ساعة`;

      // حفظ لقطة إثبات واحدة فقط في الذاكرة RAM عند إرسال بلاغ فعلي (بعد فحصها أمنياً)
      let savedEvidenceId = null;
      if (payload && typeof payload.evidenceSnapshot === 'string' && payload.evidenceSnapshot.length <= 220000) {
        const checkedSnap = validateMediaDataUrl('image', payload.evidenceSnapshot);
        if (checkedSnap && checkedSnap.ok && checkedSnap.dataUrl) {
          pruneVideoReportEvidence();
          savedEvidenceId = `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
          videoReportEvidence.set(savedEvidenceId, {
            dataUrl: checkedSnap.dataUrl,
            ipHash: partnerIpHash,
            reasonLabel: rule.labelAr,
            country: partnerCountryCode,
            createdAt: Date.now()
          });
        }
      }

      analytics.recordIncident('video_violation', {
        ipHash: partnerIpHash,
        country: partnerCountryCode,
        evidenceId: savedEvidenceId,
        note: `فيديو — ${rule.labelAr} ← حظر فوري من المنصة (${durLabelAr} • مخالفة #${banOutcome.strikes})${savedEvidenceId ? ' • 📸 لقطة إثبات مرفقة' : ''}`
      });

      leaveVideoRoomCleanly(socket, true, null, false);

      // طرد جميع اتصالات المخالف من كامل المنصة فوراً (فيديو + دردشة + شدّة + ديوانيات)
      let kickedCount = 0;
      for (const s of io.sockets.sockets.values()) {
        if (s.data && s.data.ipHash === partnerIpHash) {
          disconnectFromCurrentRoom(s, true, 'تم طرد الطرف الآخر وحظره من المنصة لمخالفة سياسة الأمان.');
          leavePublicRoom(s);
          leaveCardTableCleanly(s, true);
          leaveVideoRoomCleanly(s, true, null, true);
          s.emit('platform_banned', {
            reasonAr: rule.labelAr,
            reasonEn: rule.labelEn,
            remainingMinutes: banOutcome.durationMinutes,
            severe: rule.severe
          });
          s.emit('system_notice', {
            level: 'error',
            text: `🚫 تم منعك من دخول المنصة فوراً (${durLabelAr}) بسبب: ${rule.labelAr}`
          });
          s.disconnect(true);
          kickedCount += 1;
        }
      }

      done({
        ok: true,
        bannedMinutes: banOutcome.durationMinutes,
        kicked: kickedCount,
        reasonAr: rule.labelAr,
        reasonEn: rule.labelEn
      });

      const prefs = socket.data.lastVideoPrefs || { matchScope: 'all', lockCountry: false };
      matchOrQueueVideo(socket, prefs);
    });

    socket.on('video_mutual_connect', (ack) => {
      const done = typeof ack === 'function' ? ack : () => {};
      if (analytics.settings.mutualFriendsEnabled === false) {
        return done({ ok: false, errorEn: 'Mutual friends paused.', errorAr: 'التوافق متوقف مؤقتاً.' });
      }
      const vRoomId = socketToVideoRoom.get(socket.id);
      const room = vRoomId ? videoRooms.get(vRoomId) : null;
      if (!room) return done({ ok: false });
      const partnerId = room.socketA === socket.id ? room.socketB : room.socketA;
      const pSock = io.sockets.sockets.get(partnerId);
      if (!pSock) return done({ ok: false });

      const outcome = accounts.requestMutualConsent(vRoomId, socket.id, pSock.id);
      if (outcome.status === 'waiting_partner') {
        pSock.emit('video_mutual_partner_requested');
        return done({ ok: true, status: 'waiting_partner' });
      }
      const { connectionToken } = outcome;
      socket.emit('mutual_connect_agreed', { connectionToken, alreadySignedIn: Boolean(socket.data.userId) });
      pSock.emit('mutual_connect_agreed', { connectionToken, alreadySignedIn: Boolean(pSock.data.userId) });
      if (socket.data.userId) {
        finalizeAndNotifyLink(accounts.attachAccountToConnection(connectionToken, socket.id, socket.data.userId));
      }
      if (pSock.data.userId) {
        finalizeAndNotifyLink(accounts.attachAccountToConnection(connectionToken, pSock.id, pSock.data.userId));
      }
      return done({ ok: true, status: 'agreed', connectionToken });
    });

    socket.on('disconnect', () => {
      const prevUid = socket.data.userId;
      disconnectFromCurrentRoom(socket, true);
      leavePublicRoom(socket);
      leaveCardTableCleanly(socket, true);
      leaveVideoRoomCleanly(socket, true, null, true);
      rateLimiter.releaseConnection(socket.data.ipHash, socket.id);
      broadcastStats(socket.id);
      if (prevUid) notifyFriendsOfPresenceChange(prevUid, socket.id);
    });
  });

  app.use((_err, _req, res, _next) => {
    res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم.' });
  });

  function close() {
    clearInterval(relaxInterval);
    clearInterval(idleRoomInterval);
    globalHttpLimiter.destroy();
    configHttpLimiter.destroy();
    authHttpLimiter.destroy();
    adminLoginLimiter.destroy();
    rateLimiter.destroy();
    analytics.destroy();
    accounts.destroy();
    return Promise.resolve(cloudSync.flushAll(analytics, accounts)).finally(() => {}).then(
      () =>
        new Promise((resolve) => {
          io.close(() => {
            server.close(() => resolve());
          });
        })
    );
  }

  return { app, server, io, analytics, accounts, rateLimiter, close };
}

if (require.main === module) {
  const { server, close } = createAppServer();
  server.listen(config.PORT, () => {
    console.log(`🚀 أغراب بس أحباب يعمل الآن على http://localhost:${config.PORT} (${config.NODE_ENV})`);
    console.log(`📊 لوحة التحكم الإدارية: http://localhost:${config.PORT}/admin`);
    if (config.ADMIN_PASSWORD_IS_DEFAULT) {
      console.log(`🔑 كلمة مرور لوحة التحكم الافتراضية للتجربة المحلية: ${config.ADMIN_PASSWORD} (غيّرها عبر ADMIN_PASSWORD عند النشر!)`);
    }
  });

  const gracefulShutdown = async () => {
    await close();
    process.exit(0);
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

module.exports = { createAppServer };
