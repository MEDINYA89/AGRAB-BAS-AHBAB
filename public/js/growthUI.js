/* Viral Growth Engine: Referral Links (?ref=), Ambassador Badge, WhatsApp/Telegram Share & Canvas Victory Card — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  const REF_STORAGE_KEY = 'aghrab_my_ref_code_v1';
  const TRACKED_SESSION_KEY = 'aghrab_ref_tracked_v1';

  function isAr() {
    return window.I18n ? window.I18n.isArabic() : true;
  }

  function t(key, vars) {
    return window.I18n ? window.I18n.t(key, vars) : key;
  }

  function showToast(msg, ms = 3200) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._growthTimer);
    el._growthTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function getOrCreateMyRefCode() {
    try {
      let existing = localStorage.getItem(REF_STORAGE_KEY);
      if (existing && /^[A-Z0-9_-]{4,20}$/.test(existing)) return existing;
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let suffix = '';
      for (let i = 0; i < 5; i += 1) {
        suffix += chars[Math.floor(Math.random() * chars.length)];
      }
      existing = `AGH${suffix}`;
      localStorage.setItem(REF_STORAGE_KEY, existing);
      return existing;
    } catch {
      return 'AGH2026';
    }
  }

  function buildMyReferralUrl() {
    const code = getOrCreateMyRefCode();
    return `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
  }

  function buildInviteMessage(customIntro) {
    const url = buildMyReferralUrl();
    if (customIntro) return `${customIntro}\n${url}`;
    if (isAr()) {
      return `🔥 تعال جرّب «أغراب بس أحباب» مجاناً بدون تسجيل!\nدردشة عشوائية حول العالم + فيديو مباشر + شدّة رباعي (لطش • بناكل • باصرة) + ديوانيات كل الدول 🌍🃏\nادخل من رابطي الآن:\n${url}`;
    }
    return `🔥 Join me on Aghrab Global (100% Free, No Sign-up)!\nInstant random chat worldwide + Live P2P Video + 4-Player Shadda (Latsh, Pinakol, Basra) + Country Lounges 🌍🃏\nEnter via my invite link:\n${url}`;
  }

  async function copyText(text, successMsg) {
    try {
      if (window.AghrabNative && typeof window.AghrabNative.copyToClipboard === 'function') {
        window.AghrabNative.copyToClipboard(text);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(successMsg || t('refLinkCopied'));
      return true;
    } catch {
      showToast(isAr() ? 'انسخ الرابط من المربع أعلاه.' : 'Copy the link from the box above.');
      return false;
    }
  }

  function shareWhatsApp(text) {
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function shareTelegram(shareUrl, text) {
    const url = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function nativeShare(title, text, url) {
    if (window.AghrabNative && typeof window.AghrabNative.shareLink === 'function') {
      window.AghrabNative.shareLink(title, text, url);
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // user cancelled
      }
    }
    copyText(url);
  }

  // ===== 1. Track Incoming ?ref=CODE =====
  async function trackIncomingReferral() {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = (params.get('ref') || '').trim();
      if (!ref || ref.length < 4) return;
      const myCode = getOrCreateMyRefCode();
      // تنظيف ref من الرابط مع الإبقاء على shadda إن وجد
      params.delete('ref');
      const nextQs = params.toString();
      const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', nextUrl);

      if (ref.toUpperCase() === myCode.toUpperCase()) return;
      if (sessionStorage.getItem(TRACKED_SESSION_KEY) === ref.toUpperCase()) return;
      sessionStorage.setItem(TRACKED_SESSION_KEY, ref.toUpperCase());

      await fetch('/api/referral/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ref })
      });
    } catch {
      // ignore offline errors
    }
  }

  // ===== 2. Referral Modal & Ambassador Badge =====
  let refStats = { code: getOrCreateMyRefCode(), count: 0, tier: 'starter' };
  let activeShareContextIntro = null;

  function renderReferralUI() {
    const urlInput = document.getElementById('refLinkInput');
    const countEl = document.getElementById('refInvitedCount');
    const tierBadgeEl = document.getElementById('refTierBadge');
    const landingBtn = document.getElementById('openReferralModalBtn');

    if (urlInput) urlInput.value = buildMyReferralUrl();
    if (countEl) countEl.textContent = String(refStats.count || 0);

    let tierText = isAr() ? '🎯 ادعُ 3 أصدقاء للحصول على وسام 👑 سفير أغراب' : '🎯 Invite 3 friends to unlock 👑 Aghrab Ambassador';
    if (refStats.tier === 'ambassador') {
      tierText = isAr() ? '👑 مبروك! أنت الآن سفير أغراب الرسمي' : '👑 Congrats! You are an Official Aghrab Ambassador';
    } else if (refStats.tier === 'active') {
      const left = Math.max(1, 3 - (refStats.count || 0));
      tierText = isAr()
        ? `🔥 داعي نشط! باقي ${left} فقط لوسام 👑 سفير أغراب`
        : `🔥 Active Inviter! Only ${left} more for 👑 Ambassador`;
    }
    if (tierBadgeEl) {
      tierBadgeEl.textContent = tierText;
      tierBadgeEl.classList.toggle('is-ambassador', refStats.tier === 'ambassador');
    }
    if (landingBtn) {
      landingBtn.textContent =
        refStats.tier === 'ambassador'
          ? isAr()
            ? `👑 سفير أغراب (${refStats.count}) • ادعُ أصدقاءك`
            : `👑 Ambassador (${refStats.count}) • Invite`
          : t('inviteFriendsBtn');
    }
  }

  async function refreshMyReferralStats() {
    try {
      const code = getOrCreateMyRefCode();
      const res = await fetch(`/api/referral/stats?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) {
        refStats = data;
        renderReferralUI();
      }
    } catch {
      renderReferralUI();
    }
  }

  function openShareModal(customIntro = null) {
    activeShareContextIntro = customIntro || null;
    const modal = document.getElementById('shareReferralModal');
    if (!modal) return;
    renderReferralUI();
    refreshMyReferralStats();
    modal.classList.remove('hidden');
  }

  // ===== 3. Viral Canvas Victory Card Generator =====
  let lastVictoryDataUrl = null;
  let lastVictoryBlob = null;
  let lastVictoryShareText = '';

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderVictoryCanvas({ gameName, scoreText, subtitle }) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const ar = isAr();

    // Cosmic dark gradient backdrop
    const bg = ctx.createLinearGradient(0, 0, 1080, 1080);
    bg.addColorStop(0, '#070b18');
    bg.addColorStop(0.5, '#131836');
    bg.addColorStop(1, '#091124');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 1080);

    // Neon ambient orbs
    const orb1 = ctx.createRadialGradient(220, 220, 10, 220, 220, 360);
    orb1.addColorStop(0, 'rgba(244, 63, 94, 0.42)');
    orb1.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, 1080, 1080);

    const orb2 = ctx.createRadialGradient(860, 820, 10, 860, 820, 400);
    orb2.addColorStop(0, 'rgba(56, 189, 248, 0.4)');
    orb2.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, 1080, 1080);

    // Outer neon border frame
    const frameGrad = ctx.createLinearGradient(56, 56, 1024, 1024);
    frameGrad.addColorStop(0, '#38bdf8');
    frameGrad.addColorStop(0.5, '#a855f7');
    frameGrad.addColorStop(1, '#f43f5e');
    ctx.lineWidth = 8;
    ctx.strokeStyle = frameGrad;
    roundRectPath(ctx, 56, 56, 968, 968, 48);
    ctx.stroke();

    // Inner glass card
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    roundRectPath(ctx, 90, 90, 900, 900, 36);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.direction = ar ? 'rtl' : 'ltr';

    // Top brand pill
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    roundRectPath(ctx, 270, 136, 540, 64, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '800 32px Cairo, system-ui, sans-serif';
    ctx.fillText(ar ? 'أغراب بس أحباب • Aghrab Global' : 'Aghrab Global • أغراب بس أحباب', 540, 178);

    // Giant Trophy
    ctx.font = '170px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText('🏆', 540, 385);

    // Victory Headline
    const titleGrad = ctx.createLinearGradient(220, 430, 860, 500);
    titleGrad.addColorStop(0, '#fde047');
    titleGrad.addColorStop(0.5, '#ffffff');
    titleGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = titleGrad;
    ctx.font = '900 64px Cairo, system-ui, sans-serif';
    ctx.fillText(ar ? 'فوز مستحَق! 🔥' : 'VICTORY! 🔥', 540, 495);

    // Game Name
    ctx.fillStyle = '#f472b6';
    ctx.font = '900 44px Cairo, system-ui, sans-serif';
    ctx.fillText(String(gameName || (ar ? 'ساحة شدّة' : 'Shadda Arena')).slice(0, 38), 540, 575);

    // Score Box
    if (scoreText) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
      roundRectPath(ctx, 180, 622, 720, 96, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#ecfdf5';
      ctx.font = '800 36px Cairo, system-ui, sans-serif';
      ctx.fillText(String(scoreText).slice(0, 44), 540, 682);
    }

    // Challenge Subtitle
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 32px Cairo, system-ui, sans-serif';
    ctx.fillText(
      subtitle || (ar ? 'تقدر تتحداني؟ ادخل العب الآن مجاناً!' : 'Think you can beat me? Play free now!'),
      540,
      788
    );

    // Bottom URL Pill
    const ctaGrad = ctx.createLinearGradient(180, 835, 900, 925);
    ctaGrad.addColorStop(0, '#f43f5e');
    ctaGrad.addColorStop(0.5, '#9333ea');
    ctaGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = ctaGrad;
    roundRectPath(ctx, 175, 836, 730, 88, 44);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 31px Cairo, system-ui, sans-serif';
    ctx.fillText('aghrab-bas-ahbab.onrender.com', 540, 891);

    return canvas;
  }

  function shareVictoryCard({ gameName, scoreText, subtitle } = {}) {
    const modal = document.getElementById('victoryCardModal');
    const previewImg = document.getElementById('victoryCardPreviewImg');
    if (!modal || !previewImg) return;

    const canvas = renderVictoryCanvas({ gameName, scoreText, subtitle });
    lastVictoryDataUrl = canvas.toDataURL('image/png');
    previewImg.src = lastVictoryDataUrl;

    const myUrl = buildMyReferralUrl();
    lastVictoryShareText = isAr()
      ? `🏆 فزت للتو في ${gameName || 'شدّة'} على منصة «أغراب بس أحباب»! ${scoreText ? `(${scoreText}) ` : ''}🔥\nتقدر تتحداني؟ ادخل العب مجاناً الآن:\n${myUrl}`
      : `🏆 I just won in ${gameName || 'Shadda'} on Aghrab Global! ${scoreText ? `(${scoreText}) ` : ''}🔥\nThink you can beat me? Play free now:\n${myUrl}`;

    canvas.toBlob((blob) => {
      lastVictoryBlob = blob || null;
    }, 'image/png');

    modal.classList.remove('hidden');
  }

  function downloadVictoryImage() {
    if (!lastVictoryDataUrl) return;
    const a = document.createElement('a');
    a.href = lastVictoryDataUrl;
    a.download = 'aghrab-victory-card.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(isAr() ? '✅ تم حفظ بطاقة الفوز! شاركها الآن على الستوري.' : '✅ Victory card saved! Share it on your Story.');
  }

  async function nativeShareVictoryImage() {
    const url = buildMyReferralUrl();
    try {
      if (lastVictoryBlob && navigator.canShare && navigator.share) {
        const file = new File([lastVictoryBlob], 'aghrab-victory.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: isAr() ? '🏆 بطاقة فوزي — أغراب بس أحباب' : '🏆 My Victory Card — Aghrab Global',
            text: lastVictoryShareText,
            files: [file]
          });
          return;
        }
      }
    } catch {
      // fall through
    }
    downloadVictoryImage();
    await nativeShare(
      isAr() ? '🏆 تحدّاني على أغراب بس أحباب' : '🏆 Challenge me on Aghrab Global',
      lastVictoryShareText,
      url
    );
  }

  function init() {
    trackIncomingReferral();
    refreshMyReferralStats();

    const openRefBtn = document.getElementById('openReferralModalBtn');
    const pubInviteBtn = document.getElementById('publicInviteFriendBtn');
    const shareModal = document.getElementById('shareReferralModal');
    const closeShareBtn = document.getElementById('closeShareReferralBtn');
    const copyRefBtn = document.getElementById('copyRefLinkBtn');
    const waRefBtn = document.getElementById('waShareRefBtn');
    const tgRefBtn = document.getElementById('tgShareRefBtn');
    const nativeRefBtn = document.getElementById('nativeShareRefBtn');

    if (openRefBtn) openRefBtn.addEventListener('click', () => openShareModal());
    if (pubInviteBtn) {
      pubInviteBtn.addEventListener('click', () => {
        const titleEl = document.getElementById('publicRoomTitle');
        const roomName = titleEl ? titleEl.textContent.trim() : '';
        const intro = isAr()
          ? `🌍 أنا متواجد الآن في «${roomName || 'ديوانية أغراب'}»! تعال دردش معنا مجاناً بدون تسجيل:`
          : `🌍 I'm live in "${roomName || 'Aghrab Lounge'}" right now! Join the chat free with no sign-up:`;
        openShareModal(intro);
      });
    }
    if (closeShareBtn && shareModal) {
      closeShareBtn.addEventListener('click', () => shareModal.classList.add('hidden'));
      shareModal.addEventListener('click', (e) => {
        if (e.target === shareModal) shareModal.classList.add('hidden');
      });
    }
    if (copyRefBtn) {
      copyRefBtn.addEventListener('click', () => copyText(buildMyReferralUrl(), t('refLinkCopied')));
    }
    if (waRefBtn) {
      waRefBtn.addEventListener('click', () => shareWhatsApp(buildInviteMessage(activeShareContextIntro)));
    }
    if (tgRefBtn) {
      tgRefBtn.addEventListener('click', () => {
        const url = buildMyReferralUrl();
        const txt = isAr()
          ? '🔥 تعال جرّب أغراب بس أحباب: دردشة عشوائية + فيديو مباشر + شدّة رباعي مجاناً بدون تسجيل!'
          : '🔥 Join Aghrab Global: Free random chat, live video, and 4-player Shadda!';
        shareTelegram(url, activeShareContextIntro || txt);
      });
    }
    if (nativeRefBtn) {
      nativeRefBtn.addEventListener('click', () => {
        nativeShare(
          isAr() ? 'أغراب بس أحباب 🔥' : 'Aghrab Global 🔥',
          buildInviteMessage(activeShareContextIntro),
          buildMyReferralUrl()
        );
      });
    }

    // Victory Card Modal bindings
    const vModal = document.getElementById('victoryCardModal');
    const closeVBtn = document.getElementById('closeVictoryCardBtn');
    const vShareBtn = document.getElementById('victoryShareNativeBtn');
    const vWaBtn = document.getElementById('victoryShareWaBtn');
    const vDlBtn = document.getElementById('victoryDownloadBtn');

    if (closeVBtn && vModal) {
      closeVBtn.addEventListener('click', () => vModal.classList.add('hidden'));
      vModal.addEventListener('click', (e) => {
        if (e.target === vModal) vModal.classList.add('hidden');
      });
    }
    if (vShareBtn) vShareBtn.addEventListener('click', nativeShareVictoryImage);
    if (vWaBtn) vWaBtn.addEventListener('click', () => shareWhatsApp(lastVictoryShareText));
    if (vDlBtn) vDlBtn.addEventListener('click', downloadVictoryImage);

    if (window.I18n) {
      window.I18n.onChange(() => renderReferralUI());
    }
  }

  window.AghrabGrowth = {
    init,
    openShareModal,
    shareWhatsApp,
    shareTelegram,
    copyText,
    shareVictoryCard,
    buildMyReferralUrl,
    refreshMyReferralStats
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
