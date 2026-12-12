'use strict';

/**
 * التحقق الأمني من الصور والصوتيات المؤقتة (منع SVG/XSS، تحديد الحجم، التحقق من صيغة الملف)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_AUDIO_MIME = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/wav',
  'audio/x-m4a'
]);

const MAX_IMAGE_BYTES = 450 * 1024; // 450 KB بعد فك Base64
const MAX_AUDIO_BYTES = 650 * 1024; // 650 KB بعد فك Base64

function validateMediaDataUrl(kind, dataUrl) {
  if (kind !== 'image' && kind !== 'audio') {
    return { valid: false, reason: 'نوع الملف غير مدعوم.' };
  }
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return { valid: false, reason: 'بيانات الملف غير صالحة.' };
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1 || commaIdx > 100) {
    return { valid: false, reason: 'صيغة البيانات غير صالحة.' };
  }

  const meta = dataUrl.slice(5, commaIdx).toLowerCase(); // e.g. "audio/webm;codecs=opus;base64"
  if (!meta.endsWith(';base64')) {
    return { valid: false, reason: 'يجب ترميز الملف بصيغة Base64.' };
  }

  const mime = meta.split(';')[0].trim();
  const base64Body = dataUrl.slice(commaIdx + 1);

  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64Body)) {
    return { valid: false, reason: 'محتوى الملف تالف أو غير صالح.' };
  }

  const approxBytes = Math.floor((base64Body.replace(/\s+/g, '').length * 3) / 4);

  if (kind === 'image') {
    if (!ALLOWED_IMAGE_MIME.has(mime)) {
      return { valid: false, reason: 'يُسمح فقط بصور JPG وPNG وWebP وGIF (يُمنع SVG لحمايتك).' };
    }
    if (approxBytes < 32 || approxBytes > MAX_IMAGE_BYTES) {
      return { valid: false, reason: 'حجم الصورة كبير جداً (الحد الأقصى 450 كيلوبايت بعد الضغط).' };
    }
    // فحص التوقيع الثنائي (Magic Bytes) لمنع تنكر ملفات خبيثة كصور
    const head = Buffer.from(base64Body.slice(0, 24), 'base64');
    const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const isGif = head.slice(0, 3).toString('ascii') === 'GIF';
    const isWebp =
      head.slice(0, 4).toString('ascii') === 'RIFF' &&
      head.slice(8, 12).toString('ascii') === 'WEBP';
    if (!isJpg && !isPng && !isGif && !isWebp) {
      return { valid: false, reason: 'توقيع الصورة غير صالح.' };
    }
    return { valid: true, kind: 'image', mime, dataUrl: `data:${mime};base64,${base64Body.replace(/\s+/g, '')}` };
  }

  // audio
  if (!ALLOWED_AUDIO_MIME.has(mime)) {
    return { valid: false, reason: 'صيغة الصوت غير مدعومة (يُسمح بـ WebM, MP3, OGG, WAV, M4A).' };
  }
  if (approxBytes < 64 || approxBytes > MAX_AUDIO_BYTES) {
    return { valid: false, reason: 'حجم الملف الصوتي كبير جداً (الحد الأقصى 650 كيلوبايت / ~30 ثانية).' };
  }

  return { valid: true, kind: 'audio', mime, dataUrl: `data:${mime};base64,${base64Body.replace(/\s+/g, '')}` };
}

module.exports = {
  validateMediaDataUrl,
  MAX_IMAGE_BYTES,
  MAX_AUDIO_BYTES
};
