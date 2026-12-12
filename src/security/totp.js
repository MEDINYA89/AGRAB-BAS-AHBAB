'use strict';

/**
 * وحدة المصادقة الثنائية RFC 6238 TOTP (Google Authenticator / Authy) — مجانية 100% بدون مكتبات خارجية
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateBase32Secret(byteLength = 20) {
  const buf = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function computeTotpCode(secretBase32, counter) {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function verifyTotp(secretBase32, userCode, windowSteps = 1) {
  if (!secretBase32) return true;
  const code = String(userCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const userBuf = Buffer.from(code, 'utf8');

  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    const expected = computeTotpCode(secretBase32, currentCounter + offset);
    const expBuf = Buffer.from(expected, 'utf8');
    if (crypto.timingSafeEqual(userBuf, expBuf)) {
      return true;
    }
  }
  return false;
}

module.exports = {
  generateBase32Secret,
  computeTotpCode,
  verifyTotp
};
