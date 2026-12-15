/* أدوات الإيموجي، ضغط الصور مع مسح بيانات EXIF/GPS، وتسجيل أو رفع الصوتيات — أغراب بس أحباب */
(function () {
  'use strict';

  const EMOJIS = [
    '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎',
    '🤩', '🥳', '🤔', '😅', '😭', '😢', '😡', '😱',
    '🤯', '😴', '😇', '🫡', '👍', '👎', '👏', '🙏',
    '🤝', '🙌', '💪', '👌', '✌️', '❤️', '🧡', '💛',
    '💚', '💙', '💜', '🖤', '💔', '🔥', '✨', '🌟',
    '🎉', '💯', '🌹', '☕', '🍵', '🎮', '♟️', '🃏',
    '🎵', '🎤', '📷', '👀', '👑', '🚀', '🌍', '🏆'
  ];

  // ملصقات وتفاعلات GIF متحركة 100% فورية وآمنة ومجانية
  const ANIMATED_STICKERS = [
    { id: 'fire', icon: '🔥', ar: 'ولّعت!', en: 'ON FIRE!', anim: 'stk-flame', bg: 'stk-bg-fire' },
    { id: 'laugh', icon: '😂', ar: 'موت ضحك', en: 'HAHAHA', anim: 'stk-shake', bg: 'stk-bg-amber' },
    { id: 'heart', icon: '❤️', ar: 'محبة', en: 'LOVE', anim: 'stk-beat', bg: 'stk-bg-rose' },
    { id: 'party', icon: '🎉', ar: 'احتفال!', en: 'PARTY!', anim: 'stk-bounce', bg: 'stk-bg-violet' },
    { id: 'clap', icon: '👏', ar: 'برافو!', en: 'BRAVO!', anim: 'stk-pulse', bg: 'stk-bg-emerald' },
    { id: 'cool', icon: '😎', ar: 'فخامة', en: 'COOL', anim: 'stk-float', bg: 'stk-bg-cyan' },
    { id: 'salute', icon: '🫡', ar: 'تحية لك', en: 'RESPECT', anim: 'stk-bounce', bg: 'stk-bg-indigo' },
    { id: 'crown', icon: '👑', ar: 'ملك!', en: 'KING!', anim: 'stk-float', bg: 'stk-bg-gold' },
    { id: 'coffee', icon: '☕', ar: 'قهوة؟', en: 'COFFEE?', anim: 'stk-float', bg: 'stk-bg-amber' },
    { id: 'rose', icon: '🌹', ar: 'وردة لك', en: 'FOR YOU', anim: 'stk-beat', bg: 'stk-bg-rose' },
    { id: 'rocket', icon: '🚀', ar: 'انطلاق!', en: 'LET\'S GO!', anim: 'stk-rocket', bg: 'stk-bg-cyan' },
    { id: 'shadda', icon: '🃏', ar: 'شدّة؟', en: 'SHADDA?', anim: 'stk-spin', bg: 'stk-bg-emerald' },
    { id: 'wow', icon: '😱', ar: 'مستحيل!', en: 'OMG!', anim: 'stk-shake', bg: 'stk-bg-violet' },
    { id: 'music', icon: '🎵', ar: 'روقان', en: 'VIBES', anim: 'stk-bounce', bg: 'stk-bg-indigo' },
    { id: 'hands', icon: '🫶', ar: 'أحلى تحية', en: 'SWEET', anim: 'stk-beat', bg: 'stk-bg-rose' },
    { id: 'gg', icon: '🤝', ar: 'كفو!', en: 'GG!', anim: 'stk-pulse', bg: 'stk-bg-emerald' },
    { id: 'sparkle', icon: '✨', ar: 'رهيب!', en: 'MAGIC!', anim: 'stk-spin', bg: 'stk-bg-gold' },
    { id: 'broken', icon: '💔', ar: 'يا حرام', en: 'OUCH', anim: 'stk-shake', bg: 'stk-bg-fire' }
  ];

  const STICKER_MAP = new Map(ANIMATED_STICKERS.map((s) => [s.id, s]));

  const TEXT_EFFECTS = [
    { id: 'normal', icon: 'Aa', ar: 'عادي', en: 'Normal' },
    { id: 'neon', icon: '⚡', ar: 'نيون متوهّج', en: 'Neon Glow' },
    { id: 'fire', icon: '🔥', ar: 'ناري متحرك', en: 'Fire Glow' },
    { id: 'gold', icon: '👑', ar: 'ذهبي فاخر', en: 'Luxury Gold' },
    { id: 'rainbow', icon: '🌈', ar: 'طيف متحرك', en: 'Rainbow' },
    { id: 'bounce', icon: '🎉', ar: 'احتفالي نابض', en: 'Party Pop' }
  ];

  function createGifStickerPicker(containerEl, onSelect) {
    containerEl.replaceChildren();
    const isAr = window.I18n && window.I18n.isArabic();
    ANIMATED_STICKERS.forEach((st) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gif-picker-item ${st.bg}`;
      const ico = document.createElement('span');
      ico.className = `gif-ico ${st.anim}`;
      ico.textContent = st.icon;
      const lbl = document.createElement('span');
      lbl.className = 'gif-lbl';
      lbl.textContent = isAr ? st.ar : st.en;
      btn.appendChild(ico);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => onSelect(st.id));
      containerEl.appendChild(btn);
    });
  }

  function createTextEffectPicker(containerEl, activeEffect, onSelect) {
    containerEl.replaceChildren();
    const isAr = window.I18n && window.I18n.isArabic();
    TEXT_EFFECTS.forEach((fx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fx-picker-item msg-fx-${fx.id}${fx.id === activeEffect ? ' is-active' : ''}`;
      btn.textContent = `${fx.icon} ${isAr ? fx.ar : fx.en}`;
      btn.addEventListener('click', () => onSelect(fx.id));
      containerEl.appendChild(btn);
    });
  }

  function createAnimatedStickerBubble(stickerId) {
    const st = STICKER_MAP.get(stickerId) || ANIMATED_STICKERS[0];
    const isAr = window.I18n && window.I18n.isArabic();
    const card = document.createElement('div');
    card.className = `anim-sticker-card ${st.bg}`;
    const spark = document.createElement('span');
    spark.className = 'stk-spark-tag';
    spark.textContent = 'GIF';
    const ico = document.createElement('span');
    ico.className = `stk-big-ico ${st.anim}`;
    ico.textContent = st.icon;
    const lbl = document.createElement('span');
    lbl.className = 'stk-caption';
    lbl.textContent = isAr ? st.ar : st.en;
    card.appendChild(spark);
    card.appendChild(ico);
    card.appendChild(lbl);
    return card;
  }

  const MAX_IMAGE_BYTES = 440 * 1024;
  const MAX_AUDIO_BYTES = 640 * 1024;

  function insertAtCursor(inputEl, text) {
    if (!inputEl || inputEl.disabled) return;
    const start = inputEl.selectionStart || inputEl.value.length;
    const end = inputEl.selectionEnd || inputEl.value.length;
    inputEl.value = inputEl.value.slice(0, start) + text + inputEl.value.slice(end);
    inputEl.focus();
    const pos = start + text.length;
    inputEl.setSelectionRange(pos, pos);
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function createEmojiPicker(containerEl, onSelect) {
    containerEl.replaceChildren();
    EMOJIS.forEach((emoji) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emoji-item';
      btn.textContent = emoji;
      btn.addEventListener('click', () => onSelect(emoji));
      containerEl.appendChild(btn);
    });
  }

  function dataUrlByteSize(dataUrl) {
    const idx = dataUrl.indexOf(',');
    if (idx === -1) return 0;
    return Math.floor(((dataUrl.length - idx - 1) * 3) / 4);
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * ضغط الصورة وإعادة رسمها عبر Canvas لمسح جميع بيانات EXIF والموقع الجغرافي GPS تلقائياً!
   */
  async function prepareImageFile(file) {
    if (!file || !file.type) throw new Error('يرجى اختيار ملف صورة صالح.');
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type.toLowerCase())) {
      throw new Error('يُسمح فقط بصور JPG وPNG وWebP وGIF.');
    }

    // للصور المتحركة GIF الصغيرة نرسلها مباشرة إن كانت ضمن الحد
    if (file.type === 'image/gif' && file.size <= MAX_IMAGE_BYTES) {
      const url = await readFileAsDataUrl(file);
      return url;
    }

    const rawUrl = await readFileAsDataUrl(file);
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('تعذر معالجة الصورة.'));
      i.src = rawUrl;
    });

    const maxDim = 960;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      const ratio = Math.min(maxDim / w, maxDim / h);
      w = Math.max(1, Math.round(w * ratio));
      h = Math.max(1, Math.round(h * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    let quality = 0.82;
    let outUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrlByteSize(outUrl) > MAX_IMAGE_BYTES && quality > 0.35) {
      quality -= 0.12;
      outUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrlByteSize(outUrl) > MAX_IMAGE_BYTES) {
      throw new Error('حجم الصورة كبير جداً حتى بعد الضغط. اختر صورة أصغر.');
    }
    return outUrl;
  }

  async function prepareAudioFile(file) {
    if (!file) throw new Error('يرجى اختيار ملف صوتي.');
    const allowed = [
      'audio/mpeg',
      'audio/mp3',
      'audio/ogg',
      'audio/wav',
      'audio/webm',
      'audio/mp4',
      'audio/x-m4a'
    ];
    if (!allowed.includes((file.type || '').toLowerCase())) {
      throw new Error('يُسمح بملفات الصوت MP3 / WAV / OGG / WebM / M4A فقط.');
    }
    if (file.size > MAX_AUDIO_BYTES) {
      throw new Error('حجم الملف الصوتي يتجاوز الحد المسموح (640 كيلوبايت).');
    }
    return readFileAsDataUrl(file);
  }

  class VoiceRecorder {
    constructor({ onTick, onFinish, onError }) {
      this.onTick = onTick || (() => {});
      this.onFinish = onFinish || (() => {});
      this.onError = onError || (() => {});
      this.mediaRecorder = null;
      this.stream = null;
      this.chunks = [];
      this.seconds = 0;
      this.timer = null;
      this.active = false;
    }

    async start() {
      if (this.active) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        this.onError('متصفحك لا يدعم تسجيل الميكروفون المباشر — يمكنك استخدام زر 🎵 لرفع ملف صوتي.');
        return;
      }

      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : MediaRecorder.isTypeSupported('audio/ogg')
              ? 'audio/ogg'
              : '';

        this.chunks = [];
        this.seconds = 0;
        this.active = true;
        this.mediaRecorder = mimeType
          ? new MediaRecorder(this.stream, { mimeType, audioBitsPerSecond: 32000 })
          : new MediaRecorder(this.stream);

        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) this.chunks.push(e.data);
        };

        this.mediaRecorder.onstop = async () => {
          clearInterval(this.timer);
          this.active = false;
          const durationSec = Math.max(1, this.seconds);
          this.stopTracks();

          try {
            const blob = new Blob(this.chunks, { type: (this.mediaRecorder && this.mediaRecorder.mimeType) || 'audio/webm' });
            if (blob.size < 100) return;
            if (blob.size > MAX_AUDIO_BYTES) {
              this.onError('الرسالة الصوتية طويلة جداً (الحد الأقصى ~30 ثانية).');
              return;
            }
            const dataUrl = await readFileAsDataUrl(blob);
            this.onFinish({ dataUrl, durationSec });
          } catch {
            this.onError('تعذر تجهيز الرسالة الصوتية.');
          }
        };

        this.mediaRecorder.start(250);
        this.onTick(0);
        this.timer = setInterval(() => {
          this.seconds += 1;
          this.onTick(this.seconds);
          if (this.seconds >= 30) {
            this.stop();
          }
        }, 1000);
      } catch {
        this.stopTracks();
        this.active = false;
        this.onError('لم يتم منح إذن الميكروفون. يمكنك استخدام زر 🎵 لإرسال ملف صوتي.');
      }
    }

    stop() {
      if (!this.active) return;
      clearInterval(this.timer);
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      } else {
        this.stopTracks();
        this.active = false;
      }
    }

    cancel() {
      clearInterval(this.timer);
      this.chunks = [];
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.onstop = () => this.stopTracks();
        this.mediaRecorder.stop();
      } else {
        this.stopTracks();
      }
      this.active = false;
    }

    stopTracks() {
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
    }
  }

  function createMediaBubbleContent(kind, dataUrl, isMe, durationSec) {
    const wrap = document.createElement('div');
    wrap.className = 'media-bubble-inner';

    if (kind === 'image') {
      const imgWrap = document.createElement('div');
      imgWrap.className = isMe ? 'chat-img-wrap' : 'chat-img-wrap is-blurred';

      const img = document.createElement('img');
      img.className = 'chat-media-img';
      img.src = dataUrl;
      img.alt = 'صورة مرسلة';
      img.draggable = false;

      imgWrap.appendChild(img);

      if (!isMe) {
        const revealBtn = document.createElement('button');
        revealBtn.type = 'button';
        revealBtn.className = 'img-reveal-overlay';
        revealBtn.textContent = '👁️ اضغط لعرض الصورة';
        revealBtn.addEventListener('click', () => {
          imgWrap.classList.remove('is-blurred');
          revealBtn.remove();
        });
        imgWrap.appendChild(revealBtn);
      }

      wrap.appendChild(imgWrap);
      return wrap;
    }

    // audio
    const audioWrap = document.createElement('div');
    audioWrap.className = 'chat-audio-wrap';
    const badge = document.createElement('span');
    badge.className = 'audio-label';
    badge.textContent = durationSec ? `🎤 رسالة صوتية (${durationSec} ث)` : '🎵 ملف صوتي';
    const audio = document.createElement('audio');
    audio.className = 'chat-audio-player';
    audio.controls = true;
    audio.preload = 'metadata';
    audio.src = dataUrl;

    audioWrap.appendChild(badge);
    audioWrap.appendChild(audio);
    wrap.appendChild(audioWrap);
    return wrap;
  }

  window.MediaTools = {
    insertAtCursor,
    createEmojiPicker,
    createGifStickerPicker,
    createTextEffectPicker,
    createAnimatedStickerBubble,
    prepareImageFile,
    prepareAudioFile,
    VoiceRecorder,
    createMediaBubbleContent
  };
})();
