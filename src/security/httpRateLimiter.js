'use strict';

/**
 * حماية شاملة ضد إغراق طلبات HTTP وتخمين المسارات (Global HTTP Rate Limiter + Prototype Pollution Guard)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const { extractClientIp, hashClientIp } = require('./identity');

function createHttpRateLimiter({ windowMs = 60 * 1000, maxRequests = 120, message } = {}) {
  const buckets = new Map(); // ipHash -> { count, resetAt }

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets.entries()) {
      if (now >= v.resetAt) buckets.delete(k);
    }
  }, 60 * 1000);
  if (typeof cleanup.unref === 'function') cleanup.unref();

  const middleware = (req, res, next) => {
    if (req.path === '/health') return next();
    const ipHash = hashClientIp(extractClientIp(req));
    const now = Date.now();
    let entry = buckets.get(ipHash);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      buckets.set(ipHash, entry);
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: message || 'طلبات كثيرة جداً في وقت قصير. يرجى الانتظار قليلاً.'
      });
    }

    return next();
  };

  middleware.destroy = () => clearInterval(cleanup);
  return middleware;
}

/**
 * منع هجمات Prototype Pollution في مدخلات JSON
 */
function hasDangerousKeys(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return false;
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasDangerousKeys(obj[key], depth + 1)) return true;
  }
  return false;
}

function prototypePollutionGuard(req, res, next) {
  if (req.body && hasDangerousKeys(req.body)) {
    return res.status(400).json({ ok: false, error: 'مدخلات غير صالحة.' });
  }
  return next();
}

module.exports = {
  createHttpRateLimiter,
  prototypePollutionGuard
};
