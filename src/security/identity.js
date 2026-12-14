'use strict';

const crypto = require('crypto');
const config = require('../config');

// مفتاح سري يومي لتشفير عناوين IP في الذاكرة فقط — يمنع تخزين أو تسريب أي IP حقيقي
let dailySecret = config.IP_HASH_PEPPER || crypto.randomBytes(32).toString('hex');
let lastRotationDay = new Date().toISOString().slice(0, 10);

function getActiveSecret() {
  if (config.IP_HASH_PEPPER) return config.IP_HASH_PEPPER;
  const today = new Date().toISOString().slice(0, 10);
  if (today !== lastRotationDay) {
    dailySecret = crypto.randomBytes(32).toString('hex');
    lastRotationDay = today;
  }
  return dailySecret;
}

/**
 * استخراج عنوان IP للعميل بأمان من Express أو Socket.io
 * يُستخدم فقط لتوليد Hash مؤقت في الذاكرة ولا يُسجّل أو يُرسل لأي مستخدم أبداً
 */
function extractClientIp(reqOrHandshake) {
  const headers = (reqOrHandshake && reqOrHandshake.headers) || {};
  if (config.TRUST_PROXY) {
    const cfIp = headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return cfIp.trim();
    }
    const xff = headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
  }
  const raw =
    (reqOrHandshake && (reqOrHandshake.ip || reqOrHandshake.address)) ||
    (reqOrHandshake && reqOrHandshake.socket && reqOrHandshake.socket.remoteAddress) ||
    'unknown';
  return String(raw).replace(/^::ffff:/, '');
}

/**
 * تحويل الـ IP إلى Hash غير قابل للعكس (HMAC-SHA256)
 */
function hashClientIp(rawIp) {
  return crypto
    .createHmac('sha256', getActiveSecret())
    .update(String(rawIp || 'unknown'))
    .digest('hex')
    .slice(0, 24);
}

// ذاكرة مؤقتة لربط بصمة الـ IP بالدولة (بدون تخزين الـ IP الخام أبداً)
const ipCountryCache = new Map(); // ipHash -> { country, expiresAt }
const IP_GEO_TTL_MS = 24 * 60 * 60 * 1000;

function isPrivateOrLoopbackIp(ip) {
  const s = String(ip || '').trim();
  if (!s || s === 'unknown' || s === '::1' || s === '127.0.0.1') return true;
  if (s.startsWith('10.') || s.startsWith('192.168.') || s.startsWith('127.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(s)) return true;
  if (s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80')) return true;
  return false;
}

/**
 * تحديد دولة المستخدم تلقائياً من ترويسات البروكسي/Cloudflare (CF-IPCountry وغيرها)
 * بدون السماح للمستخدم بتزوير الدولة يدوياً
 */
function detectCountryFromHeaders(headers = {}) {
  const raw =
    headers['cf-ipcountry'] ||
    headers['x-country-code'] ||
    headers['x-geo-country'] ||
    headers['x-vercel-ip-country'] ||
    headers['cloudfront-viewer-country'] ||
    headers['fly-client-country'];

  if (typeof raw === 'string' && raw.trim().length === 2) {
    const upper = raw.trim().toUpperCase();
    if (upper !== 'XX' && upper !== 'T1') {
      const matched = config.WORLD_COUNTRIES.find((c) => c.code === upper);
      if (matched) return matched;
    }
  }
  return config.WORLD_COUNTRIES[0]; // Worldwide (Global)
}

/**
 * تحديد الدولة من الـ IP الحقيقي (ترويسات الحافة أولاً ثم استعلام GeoIP مجاني مخبّأ ببصمة ipHash)
 */
async function resolveCountryFromIp(rawIp, headers = {}) {
  const fromHeader = detectCountryFromHeaders(headers);
  if (fromHeader && fromHeader.code !== 'ALL') {
    return fromHeader;
  }

  if (isPrivateOrLoopbackIp(rawIp)) {
    return config.WORLD_COUNTRIES[0];
  }

  const ipHash = hashClientIp(rawIp);
  const cached = ipCountryCache.get(ipHash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.country;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(rawIp)}?fields=success,country_code`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success && typeof data.country_code === 'string') {
        const matched = config.WORLD_COUNTRIES.find(
          (c) => c.code === data.country_code.trim().toUpperCase()
        );
        if (matched) {
          ipCountryCache.set(ipHash, { country: matched, expiresAt: Date.now() + IP_GEO_TTL_MS });
          if (ipCountryCache.size > 5000) {
            const firstKey = ipCountryCache.keys().next().value;
            ipCountryCache.delete(firstKey);
          }
          return matched;
        }
      }
    }
  } catch {
    // في حال تعذر الاستعلام السريع نعود للافتراضي بدون تعطيل المستخدم
  }

  return config.WORLD_COUNTRIES[0];
}

/**
 * توليد معرّف جلسة عشوائي مؤقت (يُمنع إرسال socket.id الحقيقي للطرف الآخر)
 */
function generateEphemeralSessionId() {
  return crypto.randomUUID();
}

/**
 * التحقق من رمز Cloudflare Turnstile (مجاني بالكامل) إن كان مفعّلاً في .env
 */
async function verifyTurnstileToken(token, remoteIp) {
  if (!config.TURNSTILE_SECRET_KEY) {
    return { success: true, skipped: true };
  }
  if (!token || typeof token !== 'string') {
    return { success: false, reason: 'يرجى إكمال التحقق الأمني أولاً.' };
  }
  try {
    const body = new URLSearchParams({
      secret: config.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: remoteIp || ''
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const data = await res.json();
    if (data && data.success) {
      return { success: true };
    }
    return { success: false, reason: 'فشل التحقق الأمني. يرجى المحاولة مرة أخرى.' };
  } catch {
    return { success: false, reason: 'تعذر التواصل مع خدمة التحقق الأمني مؤقتاً.' };
  }
}

module.exports = {
  extractClientIp,
  hashClientIp,
  detectCountryFromHeaders,
  resolveCountryFromIp,
  generateEphemeralSessionId,
  verifyTurnstileToken
};
