'use strict';

/**
 * نظام مصادقة لوحة التحكم الإدارية (HttpOnly Signed Cookie + حماية ضد التخمين)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const config = require('../config');

const SESSION_COOKIE_NAME = 'aghrab_admin_sid';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 ساعة
const SESSION_SECRET = crypto.randomBytes(32).toString('hex');

// حماية ضد محاولات تخمين كلمة المرور (Brute-Force Protection)
const loginAttempts = new Map(); // ipHash -> { count, lockedUntil }
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 10 * 60 * 1000;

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

function safeComparePassword(input, expected) {
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

function createAdminSessionToken() {
  const exp = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `admin.${nonce}.${exp}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSessionToken(token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [role, nonce, expStr, sig] = parts;
  if (role !== 'admin') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const payload = `${role}.${nonce}.${expStr}`;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
  if (rec.lockedUntil > 0) {
    loginAttempts.delete(ipHash);
  }
  return { locked: false };
}

function recordFailedLogin(ipHash) {
  const rec = loginAttempts.get(ipHash) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= MAX_LOGIN_ATTEMPTS) {
    rec.lockedUntil = Date.now() + LOCKOUT_MS;
  }
  loginAttempts.set(ipHash, rec);
}

function clearLoginAttempts(ipHash) {
  loginAttempts.delete(ipHash);
}

function isAuthenticatedAdmin(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  return verifyAdminSessionToken(cookies[SESSION_COOKIE_NAME]);
}

function setAdminCookie(res, token) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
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
  safeComparePassword,
  createAdminSessionToken,
  verifyAdminSessionToken,
  checkLoginLockout,
  recordFailedLogin,
  clearLoginAttempts,
  isAuthenticatedAdmin,
  setAdminCookie,
  clearAdminCookie
};
