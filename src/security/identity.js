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

/**
 * تحديد دولة المستخدم تلقائياً من ترويسة Cloudflare المجانية (CF-IPCountry)
 * بدون الحاجة لأي خدمة خارجية مدفوعة أو تخزين IP
 */
function detectCountryFromHeaders(headers = {}) {
  const cfCountry = headers['cf-ipcountry'];
  if (typeof cfCountry === 'string' && cfCountry.length === 2) {
    const upper = cfCountry.toUpperCase();
    const matched = config.ARAB_COUNTRIES.find((c) => c.code === upper);
    if (matched) return matched;
  }
  return config.ARAB_COUNTRIES[0]; // الوطن العربي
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
  generateEphemeralSessionId,
  verifyTurnstileToken
};
