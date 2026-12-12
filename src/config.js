'use strict';

const fs = require('fs');
const path = require('path');

// تحميل متغيرات ملف .env إن وُجد (بدون الحاجة لمكتبات خارجية)
function loadEnvFile() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // تجاهل أي خطأ قراءة غير حرج
  }
}

loadEnvFile();

const NODE_ENV = process.env.NODE_ENV || 'development';
const IS_PROD = NODE_ENV === 'production';

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ARAB_COUNTRIES = [
  { code: 'ALL', name: 'الوطن العربي', flag: '🌍' },
  { code: 'JO', name: 'الأردن', flag: '🇯🇴' },
  { code: 'SA', name: 'السعودية', flag: '🇸🇦' },
  { code: 'EG', name: 'مصر', flag: '🇪🇬' },
  { code: 'PS', name: 'فلسطين', flag: '🇵🇸' },
  { code: 'SY', name: 'سوريا', flag: '🇸🇾' },
  { code: 'LB', name: 'لبنان', flag: '🇱🇧' },
  { code: 'IQ', name: 'العراق', flag: '🇮🇶' },
  { code: 'AE', name: 'الإمارات', flag: '🇦🇪' },
  { code: 'KW', name: 'الكويت', flag: '🇰🇼' },
  { code: 'QA', name: 'قطر', flag: '🇶🇦' },
  { code: 'BH', name: 'البحرين', flag: '🇧🇭' },
  { code: 'OM', name: 'عُمان', flag: '🇴🇲' },
  { code: 'YE', name: 'اليمن', flag: '🇾🇪' },
  { code: 'MA', name: 'المغرب', flag: '🇲🇦' },
  { code: 'DZ', name: 'الجزائر', flag: '🇩🇿' },
  { code: 'TN', name: 'تونس', flag: '🇹🇳' },
  { code: 'LY', name: 'ليبيا', flag: '🇱🇾' },
  { code: 'SD', name: 'السودان', flag: '🇸🇩' },
  { code: 'MR', name: 'موريتانيا', flag: '🇲🇷' },
  { code: 'SO', name: 'الصومال', flag: '🇸🇴' },
  { code: 'DJ', name: 'جيبوتي', flag: '🇩🇯' },
  { code: 'KM', name: 'جزر القمر', flag: '🇰🇲' }
];

const COUNTRY_BY_CODE = new Map(ARAB_COUNTRIES.map((c) => [c.code, c]));
const COUNTRY_BY_NAME = new Map(ARAB_COUNTRIES.map((c) => [c.name, c]));

const CHAT_MODES = {
  general: { id: 'general', label: 'دردشة عامة', icon: '💬' },
  games: { id: 'games', label: 'ألعاب وتحديات', icon: '🎮' },
  vent: { id: 'vent', label: 'فضفضة واستماع', icon: '☕' },
  deep: { id: 'deep', label: 'نقاشات وأفكار', icon: '🧠' }
};

function sanitizeCountry(input) {
  if (typeof input !== 'string') return COUNTRY_BY_CODE.get('ALL');
  const trimmed = input.trim();
  return (
    COUNTRY_BY_CODE.get(trimmed.toUpperCase()) ||
    COUNTRY_BY_NAME.get(trimmed) ||
    COUNTRY_BY_CODE.get('ALL')
  );
}

function sanitizeMode(input) {
  if (typeof input === 'string' && Object.prototype.hasOwnProperty.call(CHAT_MODES, input)) {
    return input;
  }
  return 'general';
}

function sanitizeTags(rawTags) {
  const list = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
      ? rawTags.split(/[,،#]+/)
      : [];

  const unique = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    // تنظيف وإزالة أي رموز غير مناسبة
    const clean = item
      .trim()
      .replace(/^#+/, '')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9_\s-]/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 22);
    if (clean.length >= 2) {
      const normalizedKey = clean.toLowerCase();
      if (!unique.some((t) => t.toLowerCase() === normalizedKey)) {
        unique.push(clean);
      }
    }
    if (unique.length >= 3) break;
  }
  return unique;
}

module.exports = {
  NODE_ENV,
  IS_PROD,
  PORT: Number(process.env.PORT) || 3000,
  ALLOWED_ORIGINS,
  TRUST_PROXY: process.env.TRUST_PROXY !== '0',
  ALLOW_SELF_IP_MATCH:
    process.env.ALLOW_SELF_IP_MATCH !== undefined
      ? process.env.ALLOW_SELF_IP_MATCH === 'true'
      : true,
  TURNSTILE_SITE_KEY: (process.env.TURNSTILE_SITE_KEY || '').trim(),
  TURNSTILE_SECRET_KEY: (process.env.TURNSTILE_SECRET_KEY || '').trim(),
  IP_HASH_PEPPER: (process.env.IP_HASH_PEPPER || '').trim(),
  ADMIN_PASSWORD: (process.env.ADMIN_PASSWORD || 'admin2026').trim(),
  ADMIN_PASSWORD_IS_DEFAULT: !process.env.ADMIN_PASSWORD,
  // مسار لوحة التحكم (يمكن تخصيصه في الإنتاج لمسار سري مثل /moath-panel لإخفاء /admin تماماً)
  ADMIN_PATH: '/' + String(process.env.ADMIN_PATH || 'admin').trim().replace(/^\/+|\/+$/g, ''),
  // مفتاح المصادقة الثنائية المجانية (Google Authenticator TOTP) اختياري
  ADMIN_TOTP_SECRET: (process.env.ADMIN_TOTP_SECRET || '').trim(),
  // إعدادات إنهاء الغرف الخاملة تلقائياً لحل مشكلة عدم النشاط (AFK)
  ROOM_IDLE_WARN_MS: 3 * 60 * 1000, // تنبيه بعد 3 دقائق صمت
  ROOM_IDLE_TIMEOUT_MS: 4 * 60 * 1000, // إغلاق تلقائي بعد 4 دقائق صمت
  RATE_LIMITS: {
    maxConnectionsPerIp: Number(process.env.MAX_CONNECTIONS_PER_IP) || 30,
    maxMessagesPerWindow: Number(process.env.MAX_MESSAGES_PER_WINDOW) || 6,
    messageWindowMs: Number(process.env.MESSAGE_WINDOW_MS) || 5000,
    maxMessageLength: Number(process.env.MAX_MESSAGE_LENGTH) || 800,
    maxActionsPerWindow: 15,
    actionWindowMs: 10000,
    reportBanThreshold: 3,
    reportBanDurationMs: 15 * 60 * 1000 // 15 دقيقة حظر مؤقت في الذاكرة فقط
  },
  MATCH_RELAX_DELAY_MS: 4000,
  ARAB_COUNTRIES,
  CHAT_MODES,
  sanitizeCountry,
  sanitizeMode,
  sanitizeTags
};
