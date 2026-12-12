'use strict';

/**
 * منظومة الحماية ضد السرقة والتقليد والنسخ الآلي (Anti-Clone & Anti-Hotlink)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const config = require('../config');

// مفتاح توقيع رموز مصافحة WebSocket (ثابت عبر إعادة تشغيل الخادم عند وجود ADMIN_PASSWORD أو IP_HASH_PEPPER حتى لا تنقطع جلسات المتصلين عند التحديث)
const HANDSHAKE_SECRET = crypto
  .createHash('sha256')
  .update(`aghrab-ws-handshake:${config.IP_HASH_PEPPER || config.ADMIN_PASSWORD || crypto.randomBytes(32).toString('hex')}`)
  .digest('hex');
const TOKEN_TTL_MS = 60 * 60 * 1000; // صلاحية ساعة كاملة مع تجديد تلقائي صامت من العميل

// أدوات نسخ المواقع وسحب الكود الآلي المعروفة (Site Copiers & Scrapers)
const CLONER_UA_REGEX =
  /(?:httrack|webcopier|sitesucker|teleport|cyotek|offline explorer|webzip|blackwidow|wget|scrapy|go-http-client|python-requests|libwww-perl|nikto|sqlmap|acunetix|masscan)/i;

// مسارات حساسة ومسارات فحص الثغرات الشائعة التي تستهدفها البوتات
const SENSITIVE_PATH_REGEX =
  /(?:^\/\.|\.(?:env|git|bak|sql|log|map|php|asp|aspx|jsp|cgi)$|^\/(?:src|scripts|tests|deploy|legal|android-app|node_modules|package\.json|LICENSE|wp-admin|wp-content|wp-includes|phpmyadmin|pma|actuator|cgi-bin|vendor\/phpunit))/i;

function hashUa(ua) {
  return crypto
    .createHash('sha256')
    .update(String(ua || 'unknown').slice(0, 256))
    .digest('hex')
    .slice(0, 16);
}

/**
 * إصدار رمز مصافحة موقّع (HMAC-SHA256) مرتبط ببصمة الـ IP وبصمة المتصفح ووقت الإصدار
 * حتى لو نسخ شخص الواجهة إلى موقع آخر، لن يتمكن من توليد رمز صالح أو استغلال خادمك
 */
function issueClientToken(ipHash, userAgent) {
  const exp = Date.now() + TOKEN_TTL_MS;
  const uaHash = hashUa(userAgent);
  const payload = `${ipHash}.${uaHash}.${exp}`;
  const sig = crypto
    .createHmac('sha256', HANDSHAKE_SECRET)
    .update(payload)
    .digest('base64url');
  return `${exp}.${sig}`;
}

/**
 * التحقق من صحة رمز المصافحة عند اتصال Socket.io
 */
function verifyClientToken(token, ipHash, userAgent) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, reason: 'رمز الجلسة الأمني مفقود أو غير صالح.' };
  }
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) {
    return { valid: false, reason: 'انتهت صلاحية الجلسة، يرجى تحديث الصفحة.' };
  }
  const uaHash = hashUa(userAgent);
  const payload = `${ipHash}.${uaHash}.${exp}`;
  const expectedSig = crypto
    .createHmac('sha256', HANDSHAKE_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig || '', 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'اتصال غير مصرح به.' };
  }
  return { valid: true };
}

/**
 * فحص ما إذا كان النطاق (Origin أو Referer) مصرحاً له
 */
function isAllowedOriginUrl(urlStr, hostHeader) {
  if (!urlStr) return true;
  try {
    const parsed = new URL(urlStr);
    // نفس النطاق الحالي دائماً مسموح
    if (hostHeader && parsed.host.toLowerCase() === String(hostHeader).toLowerCase()) {
      return true;
    }
    if (config.ALLOWED_ORIGINS.length > 0) {
      return config.ALLOWED_ORIGINS.includes(parsed.origin);
    }
    if (!config.IS_PROD && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Express Middleware:
 * 1) منع أدوات نسخ وسحب المواقع (HTTrack, Wget, WebCopier...)
 * 2) منع الوصول للمسارات الحساسة وملفات المصدر أو .map
 * 3) منع سرقة الموارد والروابط المباشرة (Anti-Hotlinking) للشعار والملفات
 */
function createAntiCloneMiddleware(options = {}) {
  const isEnabled = options.isEnabled || (() => true);
  const onBlocked = options.onBlocked || (() => {});

  return function antiCloneMiddleware(req, res, next) {
    // إبقاء نقطة فحص الصحة متاحة لمنصات الاستضافة (Render / Koyeb / Docker)
    if (req.path === '/health') {
      return next();
    }

    // 1. حظر المسارات الحساسة دائماً
    if (SENSITIVE_PATH_REGEX.test(req.path)) {
      onBlocked(req, 'محاولة وصول لمسار حساس');
      return res.status(403).json({ error: 'Access denied.' });
    }

    if (isEnabled()) {
      // 2. حظر برامج نسخ وسحب المواقع الآلية
      const ua = req.headers['user-agent'] || '';
      if (CLONER_UA_REGEX.test(ua)) {
        onBlocked(req, 'أداة نسخ/سحب آلي للمواقع');
        return res.status(403).send('Forbidden: Automated site cloning is prohibited.');
      }

      // 3. حماية ضد السرقة المباشرة لملفات الكود JS/CSS من نطاقات خارجية (مع السماح بمعاينة الشعار والـ favicon في واتساب وفيسبوك)
      if (/^\/(?:js|css)\//i.test(req.path)) {
        const referer = req.headers.referer || req.headers.referrer;
        const secFetchSite = req.headers['sec-fetch-site'];

        if (secFetchSite && !['same-origin', 'same-site', 'none'].includes(secFetchSite)) {
          if (!isAllowedOriginUrl(referer, req.headers.host)) {
            onBlocked(req, 'محاولة سرقة موارد (Hotlinking)');
            return res.status(403).send('Hotlinking prohibited.');
          }
        } else if (referer && !isAllowedOriginUrl(referer, req.headers.host)) {
          onBlocked(req, 'محاولة سرقة موارد (Hotlinking)');
          return res.status(403).send('Hotlinking prohibited.');
        }

        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    }

    // منع تضمين الموقع داخل iframe في مواقع مقلّدة
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Copyright', 'Aghrab Bas Ahbab - Moath Mubarak');

    return next();
  };
}

const antiCloneMiddleware = createAntiCloneMiddleware();

module.exports = {
  issueClientToken,
  verifyClientToken,
  isAllowedOriginUrl,
  createAntiCloneMiddleware,
  antiCloneMiddleware
};
