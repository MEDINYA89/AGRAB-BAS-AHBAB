'use strict';

const config = require('../config');

// إزالة المحارف الخفية التي تُستخدم لتجاوز الفلاتر أو حقن اتجاهات نص مضللة
const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
// إزالة التشكيل العربي والتطويل
const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * تطبيع النص العربي لمنع التحايل على الفلتر عبر التشكيل أو تغيير أشكال الحروف أو التطويل
 */
function normalizeArabic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/(.)\1{2,}/g, '$1$1'); // تقليص التكرار المبالغ مثل "ككككلمة" -> "ككلمة"
}

/**
 * نسخة مضغوطة لإسقاط الفواصل المخادعة مثل: "ك.ل.م.ة" أو "كـ لـ مـ ة"
 */
function compactNormalized(text) {
  return normalizeArabic(text)
    .replace(/(.)\1+/g, '$1')
    .replace(/[\s._\-*•|/\\]+/g, '');
}

// قائمة كلمات مسيئة ومصطلحات استغلال/ابتزاز (قابلة للتوسيع بسهولة)
const BANNED_TERMS_RAW = [
  // عبارات إباحية/تحرش/ابتزاز عربية شائعة
  'سكس',
  'اباحي',
  'اباحية',
  'عاهره',
  'قحبه',
  'شرموطه',
  'شرموط',
  'منيوك',
  'خول',
  'عرص',
  'ابن الكلب',
  'ابن الشرموطه',
  'يلعن دينك',
  'كس امك',
  'كسمك',
  'زبك',
  'زبي',
  'طيزك',
  'نيك',
  'انيك',
  'منيك',
  'بزاز',
  'فيديو كول ساخن',
  'مقابل مال',
  'شحن رصيد',
  // عبارات إنجليزية مسيئة شائعة
  'porn',
  'nudes',
  'fuck you',
  'motherfucker',
  'bitch',
  'whore',
  'slut'
];

const NORMALIZED_BANNED_TERMS = BANNED_TERMS_RAW.map((term) => ({
  raw: term,
  norm: normalizeArabic(term),
  compact: compactNormalized(term)
}));

// أنماط الروابط والاحتيال والتواصل الخارجي (Anti-Phishing & Anti-Leak)
const URL_REGEX =
  /\b(?:https?:\/\/|www\.)[^\s<>"{}|\\^`[\]]+|\b(?:t\.me|wa\.me|bit\.ly|tinyurl\.com|cutt\.ly|shorturl\.at|discord\.gg|snapchat\.com|instagram\.com|tiktok\.com|telegram\.me)\/[^\s]*/gi;

const SUSPICIOUS_DOMAIN_REGEX =
  /(?<![@\w.-])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|net|org|io|me|ly|gg|xyz|tk|ml|ga|cf|ru|info|biz|top|click|site|online)\b(?:\/[^\s]*)?/gi;

// أنماط تسريب البيانات الشخصية (Anti-Doxxing / Anti-PII Leak)
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
// أرقام الهواتف (تغطي الأرقام العربية والإنجليزية مع فواصل مثل +966 50 123 4567 أو 079-123-4567)
const PHONE_REGEX = /(?:\+|00)?[\d٠-٩][\d٠-٩\s\-().]{7,16}[\d٠-٩]/g;
// حسابات التواصل الخارجي مثل @username
const HANDLE_REGEX = /(?:^|\s)@[a-zA-Z0-9_.-]{3,30}\b/g;

// تحويل الأرقام العربية المشرقية إلى غربية للفحص الدقيق
function toLatinDigits(str) {
  return str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function findMatchedProfanity(text, extraWords = []) {
  const norm = normalizeArabic(text);
  const compact = compactNormalized(text);

  const extraNormalized = Array.isArray(extraWords)
    ? extraWords
        .filter((w) => typeof w === 'string' && w.trim().length >= 2)
        .map((w) => ({
          raw: w.trim(),
          norm: normalizeArabic(w),
          compact: compactNormalized(w)
        }))
    : [];

  const allTerms = extraNormalized.length > 0
    ? [...NORMALIZED_BANNED_TERMS, ...extraNormalized]
    : NORMALIZED_BANNED_TERMS;

  for (const term of allTerms) {
    // فحص حدود الكلمة للنص المطبع (لتفادي الإيجابيات الخاطئة في الكلمات القصيرة)
    if (term.norm.length <= 4) {
      const words = norm.split(/[\s.,!؟?،:;()"'\-_]+/).filter(Boolean);
      if (words.includes(term.norm)) {
        return term.raw;
      }
      // فحص الكلمات المفصولة بنقاط مثل س.ك.س
      const spacedPattern = term.compact.split('').join('[\\s._\\-*•]+');
      if (new RegExp(`(?:^|\\s)${spacedPattern}(?:\\s|$)`, 'i').test(norm)) {
        return term.raw;
      }
    } else {
      if (norm.includes(term.norm) || compact.includes(term.compact)) {
        return term.raw;
      }
    }
  }
  return null;
}

function containsProfanity(text, extraWords = []) {
  return Boolean(findMatchedProfanity(text, extraWords));
}

/**
 * فحص وتنظيف الرسالة قبل تمريرها للطرف الآخر
 * @param {string} rawText
 * @param {{ strictPrivacy?: boolean, profanityFilter?: boolean, blockLinks?: boolean, customBannedWords?: string[] }} options
 */
function inspectAndSanitizeMessage(rawText, options = {}) {
  const strictPrivacy = options.strictPrivacy !== false; // مفعّل افتراضياً لحماية عالية من التسريب
  const profanityFilter = options.profanityFilter !== false;
  const blockLinks = options.blockLinks !== false;
  const customBannedWords = options.customBannedWords || [];

  if (typeof rawText !== 'string') {
    return { allowed: false, violationType: 'invalid', blockedReason: 'صيغة الرسالة غير صالحة.' };
  }

  // إزالة المحارف الخفية وتحديد الطول الأقصى
  let text = rawText
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, config.RATE_LIMITS.maxMessageLength);

  if (!text) {
    return { allowed: false, violationType: 'empty', blockedReason: 'لا يمكن إرسال رسالة فارغة.' };
  }

  // 1. فحص الكلمات المسيئة والمحتوى غير اللائق
  if (profanityFilter) {
    const matchedWord = findMatchedProfanity(text, customBannedWords);
    if (matchedWord) {
      return {
        allowed: false,
        violationType: 'profanity_blocked',
        matchedWord,
        blockedReason: '🛡️ تم حجب الرسالة لاحتوائها على عبارات مخالفة لسياسة الاحترام.'
      };
    }
  }

  const warnings = [];

  // 2. حماية دائمة ضد الروابط الخبيثة والتصيد (Anti-Phishing)
  if (blockLinks && (URL_REGEX.test(text) || SUSPICIOUS_DOMAIN_REGEX.test(text))) {
    URL_REGEX.lastIndex = 0;
    SUSPICIOUS_DOMAIN_REGEX.lastIndex = 0;
    return {
      allowed: false,
      violationType: 'link_blocked',
      blockedReason: '🔒 يُمنع إرسال الروابط الخارجية حمايةً للمستخدمين من التصيّد وتسريب البيانات.'
    };
  }

  // 3. درع الخصوصية ضد تسريب البيانات الشخصية (Anti-PII Leak)
  let piiRedacted = false;
  if (strictPrivacy) {
    let redacted = text;

    if (EMAIL_REGEX.test(redacted)) {
      EMAIL_REGEX.lastIndex = 0;
      redacted = redacted.replace(EMAIL_REGEX, '[بريد مخفي لحمايتك]');
      warnings.push('تم إخفاء البريد الإلكتروني تلقائياً لحماية خصوصيتك.');
      piiRedacted = true;
    }

    // فحص أرقام الهواتف (8 أرقام على الأقل بعد حذف الفواصل)
    redacted = redacted.replace(PHONE_REGEX, (match) => {
      const digitsOnly = toLatinDigits(match).replace(/\D/g, '');
      if (digitsOnly.length >= 8 && digitsOnly.length <= 15) {
        if (!warnings.includes('تم إخفاء رقم الهاتف تلقائياً لمنع تسريب بياناتك الشخصية.')) {
          warnings.push('تم إخفاء رقم الهاتف تلقائياً لمنع تسريب بياناتك الشخصية.');
        }
        piiRedacted = true;
        return '[رقم مخفي لحمايتك]';
      }
      return match;
    });

    if (HANDLE_REGEX.test(redacted)) {
      HANDLE_REGEX.lastIndex = 0;
      redacted = redacted.replace(HANDLE_REGEX, (match) => {
        const leadingSpace = match.startsWith(' ') ? ' ' : '';
        if (!warnings.includes('تم إخفاء معرّفات الحسابات الخارجية لحماية خصوصيتك.')) {
          warnings.push('تم إخفاء معرّفات الحسابات الخارجية لحماية خصوصيتك.');
        }
        piiRedacted = true;
        return `${leadingSpace}[حساب مخفي]`;
      });
    }

    text = redacted;
  }

  return {
    allowed: true,
    cleanedText: text,
    warnings,
    piiRedacted
  };
}

module.exports = {
  normalizeArabic,
  compactNormalized,
  findMatchedProfanity,
  containsProfanity,
  inspectAndSanitizeMessage
};
