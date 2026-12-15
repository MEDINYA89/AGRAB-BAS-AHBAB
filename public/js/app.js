/* وحدة التحكم الرئيسية لمنصة «أغراب بس أحباب» — جميع الحقوق محفوظة © 2026 برمجة وتطوير معاذ مبارك */
(function () {
  'use strict';

  // حماية ضد تضمين الموقع داخل iframe في مواقع مقلّدة (Frame Buster)
  if (window.top !== window.self) {
    try {
      window.top.location = window.self.location;
    } catch {
      document.documentElement.replaceChildren();
      return;
    }
  }

  // تحذير حقوق الملكية ومنع هجمات Self-XSS في وحدة التحكم
  if (typeof console !== 'undefined' && console.log) {
    console.log(
      '%c⚠️ توقف! جميع الحقوق محفوظة لـ «أغراب بس أحباب» — برمجة وتطوير معاذ مبارك',
      'color:#22d3ee;font-size:15px;font-weight:bold;background:#090d18;padding:6px 12px;border-radius:8px;'
    );
  }

  // منع سحب الشعار والصور أو النسخ العشوائي لواجهة التطبيق (مع إبقاء حقول الكتابة طبيعية)
  document.addEventListener('dragstart', (e) => {
    if (e.target && e.target.tagName === 'IMG') {
      e.preventDefault();
    }
  });
  document.addEventListener('contextmenu', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault();
    }
  });

  const socketUrl = window.SOCKET_SERVER_URL || undefined;
  let socket = null;

  const state = {
    isConnectedToPartner: false,
    inChatView: false,
    inPublicRoom: false,
    currentDiwaniyaCode: 'ALL',
    detectedCountry: { code: 'ALL', name: 'جميع دول العالم', nameAr: 'جميع دول العالم', nameEn: 'Worldwide (Global)', flag: '🌍' },
    lastPartnerCountry: null,
    myPublicSessionId: null,
    publicRoomEnabled: true,
    mediaSharingEnabled: true,
    countries: [],
    diwaniyaCounts: {},
    diwaniyaSearchQuery: '',
    turnstileSiteKey: null,
    turnstileToken: null,
    turnstileVerified: true,
    maintenanceMode: false,
    maintenanceMessage: '',
    selectedReportReason: 'profanity',
    pendingPublicReportTarget: null,
    liveStats: { online: 0, waiting: 0, activeRooms: 0, publicRoomCount: 0 },
    typingTimer: null,
    waitingHintTimer: null,
    autoNextTimer: null
  };

  function t(key, vars) {
    return window.I18n ? window.I18n.t(key, vars) : key;
  }

  function formatLocalTime(sentAt) {
    const dt = sentAt ? new Date(sentAt) : new Date();
    const locale = window.I18n && window.I18n.isArabic() ? 'ar-EG' : 'en-US';
    return dt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }

  function diwaniyaLabel(country) {
    if (window.I18n) return window.I18n.loungeLabel(country);
    if (!country || country.code === 'ALL') return 'Global World Lounge';
    return `${country.nameEn || country.name} Lounge`;
  }

  function countryDisplayName(country) {
    if (window.I18n) return window.I18n.countryName(country);
    return (country && (country.nameEn || country.name)) || 'Worldwide';
  }

  const dom = {
    brandHomeBtn: document.getElementById('brandHomeBtn'),
    langToggleBtn: document.getElementById('langToggleBtn'),
    onlineCount: document.getElementById('onlineCount'),
    totalVisitsCount: document.getElementById('totalVisitsCount'),
    heroVisitsCount: document.getElementById('heroVisitsCount'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    soundIcon: document.getElementById('soundIcon'),

    landingView: document.getElementById('landingView'),
    chatView: document.getElementById('chatView'),
    detectedCountryFlag: document.getElementById('detectedCountryFlag'),
    detectedCountryName: document.getElementById('detectedCountryName'),
    matchScopeSelect: document.getElementById('matchScopeSelect'),
    turnstileContainer: document.getElementById('turnstileContainer'),
    startChatBtn: document.getElementById('startChatBtn'),
    openUnifiedLoungeBtn: document.getElementById('openUnifiedLoungeBtn'),
    leaderboardStrip: document.getElementById('leaderboardStrip'),
    leaderboardPills: document.getElementById('leaderboardPills'),
    pwaInstallBtn: document.getElementById('pwaInstallBtn'),

    landingPublicCount: document.getElementById('landingPublicCount'),
    openDiwaniyaModalBtn: document.getElementById('openDiwaniyaModalBtn'),
    diwaniyaModal: document.getElementById('diwaniyaModal'),
    closeDiwaniyaModalBtn: document.getElementById('closeDiwaniyaModalBtn'),
    diwaniyaSearchInput: document.getElementById('diwaniyaSearchInput'),
    diwaniyaCountryGrid: document.getElementById('diwaniyaCountryGrid'),
    publicNicknameInput: document.getElementById('publicNicknameInput'),

    publicRoomView: document.getElementById('publicRoomView'),
    publicRoomFlag: document.getElementById('publicRoomFlag'),
    publicRoomTitle: document.getElementById('publicRoomTitle'),
    publicRoomCount: document.getElementById('publicRoomCount'),
    diwaniyaSwitchSelect: document.getElementById('diwaniyaSwitchSelect'),
    publicMessagesContainer: document.getElementById('publicMessagesContainer'),
    publicChatForm: document.getElementById('publicChatForm'),
    publicMessageInput: document.getElementById('publicMessageInput'),
    switchToRandomBtn: document.getElementById('switchToRandomBtn'),
    leavePublicRoomBtn: document.getElementById('leavePublicRoomBtn'),

    partnerAvatar: document.getElementById('partnerAvatar'),
    partnerTitle: document.getElementById('partnerTitle'),
    partnerSub: document.getElementById('partnerSub'),
    panicExitBtn: document.getElementById('panicExitBtn'),
    reportBtn: document.getElementById('reportBtn'),
    skipBtn: document.getElementById('skipBtn'),
    gamesBar: document.getElementById('gamesBar'),
    messagesContainer: document.getElementById('messagesContainer'),
    typingIndicator: document.getElementById('typingIndicator'),
    chatForm: document.getElementById('chatForm'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),
    chatEmojiBtn: document.getElementById('chatEmojiBtn'),
    chatEmojiPopover: document.getElementById('chatEmojiPopover'),
    chatGifBtn: document.getElementById('chatGifBtn'),
    chatGifPopover: document.getElementById('chatGifPopover'),
    chatFxBtn: document.getElementById('chatFxBtn'),
    chatFxPopover: document.getElementById('chatFxPopover'),
    chatImgBtn: document.getElementById('chatImgBtn'),
    chatImgInput: document.getElementById('chatImgInput'),
    chatAudioFileBtn: document.getElementById('chatAudioFileBtn'),
    chatAudioInput: document.getElementById('chatAudioInput'),
    chatMicBtn: document.getElementById('chatMicBtn'),
    chatRecBar: document.getElementById('chatRecBar'),
    chatRecTimer: document.getElementById('chatRecTimer'),
    chatRecCancelBtn: document.getElementById('chatRecCancelBtn'),

    pubEmojiBtn: document.getElementById('pubEmojiBtn'),
    pubEmojiPopover: document.getElementById('pubEmojiPopover'),
    pubGifBtn: document.getElementById('pubGifBtn'),
    pubGifPopover: document.getElementById('pubGifPopover'),
    pubFxBtn: document.getElementById('pubFxBtn'),
    pubFxPopover: document.getElementById('pubFxPopover'),
    pubImgBtn: document.getElementById('pubImgBtn'),
    pubImgInput: document.getElementById('pubImgInput'),
    pubAudioFileBtn: document.getElementById('pubAudioFileBtn'),
    pubAudioInput: document.getElementById('pubAudioInput'),
    pubMicBtn: document.getElementById('pubMicBtn'),
    pubRecBar: document.getElementById('pubRecBar'),
    pubRecTimer: document.getElementById('pubRecTimer'),
    pubRecCancelBtn: document.getElementById('pubRecCancelBtn'),

    reportModal: document.getElementById('reportModal'),
    reportReasonsGrid: document.getElementById('reportReasonsGrid'),
    confirmReportBtn: document.getElementById('confirmReportBtn'),
    cancelReportBtn: document.getElementById('cancelReportBtn'),
    dismissReportBtn: document.getElementById('dismissReportBtn'),
    maintenanceOverlay: document.getElementById('maintenanceOverlay'),
    maintenanceOverlayMsg: document.getElementById('maintenanceOverlayMsg'),
    maintenanceRetryBtn: document.getElementById('maintenanceRetryBtn'),
    bannedOverlay: document.getElementById('bannedOverlay'),
    banOverlayReason: document.getElementById('banOverlayReason'),
    banOverlayTimer: document.getElementById('banOverlayTimer'),
    toastHost: document.getElementById('toastHost')
  };

  function scrollToBottom() {
    dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight;
  }

  const gamesUI = new window.GamesUI(
    dom.messagesContainer,
    (movePayload) => {
      if (!state.isConnectedToPartner || !socket) return;
      socket.emit('game_move', movePayload);
    },
    scrollToBottom
  );

  function showToast(text, duration = 3500) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = text;
    dom.toastHost.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, duration);
  }

  function applyMaintenanceState(enabled, message) {
    state.maintenanceMode = Boolean(enabled);
    state.maintenanceMessage = message || 'نعمل حالياً على تحديث المنصة لتقديم تجربة أفضل. نعود خلال دقائق!';
    if (dom.maintenanceOverlayMsg) {
      dom.maintenanceOverlayMsg.textContent = state.maintenanceMessage;
    }
    if (dom.maintenanceOverlay) {
      dom.maintenanceOverlay.classList.toggle('hidden', !state.maintenanceMode);
    }
    if (state.maintenanceMode && (state.inChatView || state.inPublicRoom)) {
      panicExitToHome();
    }
    if (window.AghrabNative && typeof window.AghrabNative.onMaintenanceChanged === 'function') {
      try {
        window.AghrabNative.onMaintenanceChanged(state.maintenanceMode, state.maintenanceMessage);
      } catch {
        // تجاهل إن لم يكن الجسر متاحاً
      }
    }
  }

  function notifyNativeAppUpdate(appUpdate) {
    if (!appUpdate || !window.AghrabNative || typeof window.AghrabNative.onAppUpdatePolicy !== 'function') {
      return;
    }
    try {
      window.AghrabNative.onAppUpdatePolicy(JSON.stringify(appUpdate));
    } catch {
      // تجاهل
    }
  }

  function clearMessagesFromDOM() {
    dom.messagesContainer.replaceChildren();
    gamesUI.clear();
  }

  function addSystemMessage(text, variant = '') {
    const pill = document.createElement('div');
    pill.className = variant ? `sys-pill ${variant}` : 'sys-pill';
    pill.textContent = text;
    dom.messagesContainer.appendChild(pill);
    scrollToBottom();
  }

  function addMessageBubble(text, sender, time, effect = 'normal') {
    const row = document.createElement('div');
    row.className = `msg-row ${sender}`;

    const fxClass = effect && effect !== 'normal' ? ` msg-fx-${effect}` : '';
    const bubble = document.createElement('div');
    bubble.className = `msg-bubble${fxClass}`;
    bubble.textContent = text;

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = time;

    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.messagesContainer.appendChild(row);
    scrollToBottom();
  }

  function addStickerBubble(stickerId, sender, time) {
    if (!window.MediaTools || typeof window.MediaTools.createAnimatedStickerBubble !== 'function') return;
    const row = document.createElement('div');
    row.className = `msg-row ${sender}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble msg-sticker-wrap';
    bubble.appendChild(window.MediaTools.createAnimatedStickerBubble(stickerId));

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = time;

    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.messagesContainer.appendChild(row);
    scrollToBottom();
  }

  function addMediaBubble(kind, dataUrl, sender, time, durationSec) {
    const row = document.createElement('div');
    row.className = `msg-row ${sender}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.appendChild(
      window.MediaTools.createMediaBubbleContent(kind, dataUrl, sender === 'me', durationSec)
    );

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = time;

    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.messagesContainer.appendChild(row);
    scrollToBottom();
  }

  const friendsCtrl = window.createFriendsController
    ? window.createFriendsController({
        getSocket: () => socket,
        getCountryCode: () => (state.detectedCountry && state.detectedCountry.code) || 'ALL',
        showToast,
        addSystemMessage,
        formatLocalTime
      })
    : null;

  const cardArenaCtrl = window.createCardArenaController
    ? window.createCardArenaController({
        getSocket: () => socket,
        showToast,
        onEnterArena: () => {
          clearTimeout(state.autoNextTimer);
          clearTimeout(state.waitingHintTimer);
          if (videoChatCtrl && videoChatCtrl.isInVideo()) videoChatCtrl.leaveVideoSession(false);
          dom.landingView.classList.add('hidden');
          dom.chatView.classList.add('hidden');
          dom.publicRoomView.classList.add('hidden');
          state.inChatView = false;
          state.inPublicRoom = false;
        },
        onExitArena: () => {
          dom.landingView.classList.remove('hidden');
        }
      })
    : null;

  const videoChatCtrl = window.createVideoChatController
    ? window.createVideoChatController({
        getSocket: () => socket,
        getMatchScope: () => {
          const scopeVal = dom.matchScopeSelect ? dom.matchScopeSelect.value : 'all';
          return {
            matchScope: scopeVal === 'all' ? 'all' : 'same_country',
            lockCountry: scopeVal === 'same_country_locked'
          };
        },
        showToast,
        formatLocalTime,
        onEnterVideo: () => {
          clearTimeout(state.autoNextTimer);
          clearTimeout(state.waitingHintTimer);
          if (cardArenaCtrl && cardArenaCtrl.isInArena()) cardArenaCtrl.leaveArenaToHome(false);
          dom.landingView.classList.add('hidden');
          dom.chatView.classList.add('hidden');
          dom.publicRoomView.classList.add('hidden');
          state.inChatView = false;
          state.inPublicRoom = false;
        },
        onExitVideo: () => {
          dom.landingView.classList.remove('hidden');
        }
      })
    : null;

  const chatCallCtrl = window.createChatCallController
    ? window.createChatCallController({
        getSocket: () => socket,
        showToast,
        appendSystemMessage: (msg) => addSystemMessage(msg),
        onVideoReportDone: () => setChatActive(false)
      })
    : null;

  const loungeVoiceCtrl = window.createLoungeVoiceController
    ? window.createLoungeVoiceController({
        getSocket: () => socket,
        showToast,
        addPublicSystemMessage: (msg, v) => addPublicSystemMessage(msg, v)
      })
    : null;

  function applyPlatformBanOverlay(info = {}) {
    try {
      if (chatCallCtrl) chatCallCtrl.resetCall(false);
      if (loungeVoiceCtrl) loungeVoiceCtrl.onLeaveLounge();
      if (videoChatCtrl && videoChatCtrl.isInVideo()) videoChatCtrl.leaveVideoSession(true);
      if (cardArenaCtrl && cardArenaCtrl.isInArena()) cardArenaCtrl.leaveArenaToHome(true);
    } catch {
      // ignore
    }
    const isAr = window.I18n && window.I18n.isArabic();
    const mins = Math.max(1, Number(info.remainingMinutes) || 1440);
    const durText =
      mins >= 1440
        ? isAr
          ? `${Math.ceil(mins / 1440)} يوم`
          : `${Math.ceil(mins / 1440)} day(s)`
        : mins >= 60
        ? isAr
          ? `${Math.ceil(mins / 60)} ساعة`
          : `${Math.ceil(mins / 60)} hour(s)`
        : isAr
        ? `${mins} دقيقة`
        : `${mins} minute(s)`;

    if (dom.banOverlayReason) {
      const r = isAr ? info.reasonAr || info.reason : info.reasonEn || info.reason;
      if (r) {
        dom.banOverlayReason.textContent = isAr
          ? `السبب: ${r} — تم منعك من دخول كافة أقسام المنصة.`
          : `Reason: ${r} — Access to all platform sections is suspended.`;
      }
    }
    if (dom.banOverlayTimer) {
      dom.banOverlayTimer.textContent = isAr
        ? `⏳ المدة المتبقية لرفع الحظر: ${durText}`
        : `⏳ Remaining ban duration: ${durText}`;
    }
    if (dom.bannedOverlay) {
      dom.bannedOverlay.classList.remove('hidden');
    }
  }

  function applyTotalVisitsMonotonic(serverVal) {
    if (typeof serverVal !== 'number' || !Number.isFinite(serverVal)) return;
    let best = serverVal;
    try {
      const prev = Number(localStorage.getItem('aghrab_max_visits') || '0');
      if (Number.isFinite(prev) && prev > best) best = prev;
      localStorage.setItem('aghrab_max_visits', String(best));
    } catch {
      // ignore storage restrictions
    }
    const formatted = best.toLocaleString();
    if (dom.totalVisitsCount) dom.totalVisitsCount.textContent = formatted;
    if (dom.heroVisitsCount) dom.heroVisitsCount.textContent = formatted;
  }

  function renderDetectedCountryBadge() {
    const c = state.detectedCountry || { flag: '🌍', nameEn: 'Worldwide (Global)', nameAr: 'جميع دول العالم' };
    if (dom.detectedCountryFlag) dom.detectedCountryFlag.textContent = c.flag || '🌍';
    if (dom.detectedCountryName) dom.detectedCountryName.textContent = countryDisplayName(c);
  }

  function setChatActive(active) {
    state.isConnectedToPartner = active;
    dom.messageInput.disabled = !active;
    dom.sendBtn.disabled = !active;
    dom.reportBtn.disabled = !active;
    if (friendsCtrl) friendsCtrl.updateKeepInTouchButton(active);
    if (chatCallCtrl) chatCallCtrl.setMatched(active);

    const mediaEnabled = active && state.mediaSharingEnabled;
    if (dom.chatEmojiBtn) dom.chatEmojiBtn.disabled = !active;
    if (dom.chatGifBtn) dom.chatGifBtn.disabled = !active;
    if (dom.chatFxBtn) dom.chatFxBtn.disabled = !active;
    if (dom.chatImgBtn) dom.chatImgBtn.disabled = !mediaEnabled;
    if (dom.chatAudioFileBtn) dom.chatAudioFileBtn.disabled = !mediaEnabled;
    if (dom.chatMicBtn) dom.chatMicBtn.disabled = !mediaEnabled;

    dom.gamesBar.querySelectorAll('.game-pill').forEach((btn) => {
      btn.disabled = !active;
    });

    if (active) {
      dom.messageInput.focus();
    } else {
      dom.typingIndicator.classList.add('hidden');
      if (dom.chatEmojiPopover) dom.chatEmojiPopover.classList.add('hidden');
      if (dom.chatGifPopover) dom.chatGifPopover.classList.add('hidden');
      if (dom.chatFxPopover) dom.chatFxPopover.classList.add('hidden');
    }
  }

  function panicExitToHome() {
    clearTimeout(state.autoNextTimer);
    clearTimeout(state.waitingHintTimer);
    if (state.inChatView && socket) {
      socket.emit('cancel_search');
    }
    if (state.inPublicRoom && socket) {
      if (loungeVoiceCtrl) loungeVoiceCtrl.onLeaveLounge();
      socket.emit('leave_public_room');
    }
    if (cardArenaCtrl && cardArenaCtrl.isInArena()) {
      cardArenaCtrl.leaveArenaToHome(false);
    }
    if (videoChatCtrl && videoChatCtrl.isInVideo()) {
      videoChatCtrl.leaveVideoSession(false);
    }
    clearMessagesFromDOM();
    if (dom.publicMessagesContainer) dom.publicMessagesContainer.replaceChildren();
    if (friendsCtrl) friendsCtrl.resetRoomMutualState(false);
    setChatActive(false);
    dom.chatView.classList.add('hidden');
    dom.publicRoomView.classList.add('hidden');
    dom.landingView.classList.remove('hidden');
    state.inChatView = false;
    state.inPublicRoom = false;
  }

  function populateDiwaniyaSelects() {
    if (!state.countries.length) return;
    const prevSwitch = dom.diwaniyaSwitchSelect.value || state.currentDiwaniyaCode || 'ALL';

    // تعبئة قائمة التبديل داخل الديوانية
    dom.diwaniyaSwitchSelect.replaceChildren();
    state.countries.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.code;
      const cnt = state.diwaniyaCounts[c.code] || 0;
      const countTag = cnt > 0 ? ` (${cnt})` : '';
      opt.textContent = `${c.flag} ${diwaniyaLabel(c)}${countTag}`;
      dom.diwaniyaSwitchSelect.appendChild(opt);
    });
    dom.diwaniyaSwitchSelect.value = state.countries.some((c) => c.code === prevSwitch) ? prevSwitch : 'ALL';

    // تعبئة شبكة اختيار ديوانية الدولة داخل النافذة المنبثقة (مع بحث فوري لكل دول العالم)
    if (dom.diwaniyaCountryGrid) {
      dom.diwaniyaCountryGrid.replaceChildren();
      const q = (state.diwaniyaSearchQuery || '').trim().toLowerCase();
      const filtered = q
        ? state.countries.filter((c) => {
            return (
              String(c.nameEn || '').toLowerCase().includes(q) ||
              String(c.nameAr || c.name || '').toLowerCase().includes(q) ||
              String(c.code || '').toLowerCase().includes(q)
            );
          })
        : state.countries;

      filtered.forEach((c) => {
        const cnt = state.diwaniyaCounts[c.code] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `diwaniya-country-btn${cnt > 0 ? ' is-active' : ''}`;
        btn.dataset.diwaniya = c.code;

        const nameSpan = document.createElement('span');
        const shortName = c.code === 'ALL'
          ? (window.I18n && window.I18n.isArabic() ? 'العالمية العامة' : 'Global Lounge')
          : countryDisplayName(c);
        nameSpan.textContent = `${c.flag} ${shortName}`;

        const cntPill = document.createElement('span');
        cntPill.className = `diwaniya-cnt-pill${cnt > 0 ? ' has-users' : ''}`;
        cntPill.textContent = String(cnt);

        btn.appendChild(nameSpan);
        btn.appendChild(cntPill);
        btn.addEventListener('click', () => {
          dom.diwaniyaModal.classList.add('hidden');
          enterCountryDiwaniya(c.code);
        });
        dom.diwaniyaCountryGrid.appendChild(btn);
      });
    }
  }

  function addPublicSystemMessage(text, variant = '') {
    const pill = document.createElement('div');
    pill.className = variant ? `sys-pill ${variant}` : 'sys-pill';
    pill.textContent = text;
    dom.publicMessagesContainer.appendChild(pill);
    dom.publicMessagesContainer.scrollTop = dom.publicMessagesContainer.scrollHeight;
  }

  function appendPublicMessage(msg) {
    const isMe = msg.senderSessionId === state.myPublicSessionId;
    const row = document.createElement('div');
    row.className = `msg-row ${isMe ? 'me' : 'partner'}`;

    const meta = document.createElement('div');
    meta.className = 'pub-msg-meta';
    const flag = (msg.country && msg.country.flag) || '🌍';
    const nick = document.createElement('span');
    nick.className = 'pub-nick';
    nick.textContent = `${flag} ${msg.nickname}`;
    meta.appendChild(nick);

    if (!isMe) {
      const repBtn = document.createElement('button');
      repBtn.type = 'button';
      repBtn.className = 'pub-report-mini';
      repBtn.title = 'إبلاغ عن هذا المشارك';
      repBtn.textContent = '🚩';
      repBtn.addEventListener('click', () => {
        if (!socket) return;
        openReportModal(msg.senderSessionId);
      });
      meta.appendChild(repBtn);
    }

    const fxClass = msg.effect && msg.effect !== 'normal' ? ` msg-fx-${msg.effect}` : '';
    const bubble = document.createElement('div');
    bubble.className = `msg-bubble${msg.kind === 'sticker' ? ' msg-sticker-wrap' : fxClass}`;
    if (msg.kind === 'sticker' && window.MediaTools && window.MediaTools.createAnimatedStickerBubble) {
      bubble.appendChild(window.MediaTools.createAnimatedStickerBubble(msg.stickerId));
    } else if (msg.kind === 'image' || msg.kind === 'audio') {
      bubble.appendChild(
        window.MediaTools.createMediaBubbleContent(msg.kind, msg.dataUrl, isMe, msg.durationSec)
      );
    } else {
      bubble.textContent = msg.text;
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = formatLocalTime(msg.sentAt);

    row.appendChild(meta);
    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.publicMessagesContainer.appendChild(row);
    dom.publicMessagesContainer.scrollTop = dom.publicMessagesContainer.scrollHeight;
  }

  function enterCountryDiwaniya(roomCountryCode) {
    if (!socket) {
      showToast('جاري تجهيز الاتصال الآمن، حاول بعد لحظة...');
      return;
    }
    if (state.maintenanceMode) {
      showToast(`🚧 ${state.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.'}`);
      return;
    }
    if (!state.publicRoomEnabled) {
      showToast('الديوانيات مغلقة مؤقتاً من قِبل الإدارة.');
      return;
    }
    if (state.turnstileSiteKey && !state.turnstileVerified) {
      showToast('يرجى إكمال التحقق الأمني أولاً.');
      return;
    }

    const targetCode = roomCountryCode || (state.detectedCountry && state.detectedCountry.code) || 'ALL';
    socket.emit(
      'join_public_room',
      {
        roomCountry: targetCode,
        nickname: dom.publicNicknameInput ? dom.publicNicknameInput.value : ''
      },
      (res) => {
        if (!res || !res.ok) {
          showToast((res && res.error) || 'Could not join lounge.');
          return;
        }
        state.myPublicSessionId = res.mySessionId;
        state.inPublicRoom = true;
        state.inChatView = false;
        state.currentDiwaniyaCode = (res.roomCountry && res.roomCountry.code) || targetCode;

        dom.landingView.classList.add('hidden');
        dom.chatView.classList.add('hidden');
        dom.publicRoomView.classList.remove('hidden');
        dom.publicMessagesContainer.replaceChildren();

        dom.publicRoomFlag.textContent = (res.roomCountry && res.roomCountry.flag) || '🌍';
        dom.publicRoomTitle.textContent = diwaniyaLabel(res.roomCountry);
        dom.publicRoomCount.textContent = String(res.count || 1);
        dom.diwaniyaSwitchSelect.value = state.currentDiwaniyaCode;

        addPublicSystemMessage(
          t('loungeWelcome', {
            flag: (res.roomCountry && res.roomCountry.flag) || '🌍',
            nick: res.nickname,
            lounge: diwaniyaLabel(res.roomCountry)
          }),
          'success'
        );
        if (loungeVoiceCtrl) {
          loungeVoiceCtrl.onEnterLounge(res.mySessionId, res.voiceRoster || []);
        }
        (res.history || []).forEach((m) => appendPublicMessage(m));
        dom.publicMessageInput.focus();
        if (window.ChatAudio) window.ChatAudio.playMatch();
      }
    );
  }

  function initTurnstile(siteKey) {
    dom.turnstileContainer.classList.remove('hidden');
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) {
        window.turnstile.render('#turnstileContainer', {
          sitekey: siteKey,
          theme: 'dark',
          callback: (token) => {
            state.turnstileToken = token;
            if (!socket) return;
            socket.emit('verify_human', token, (res) => {
              if (res && res.ok) {
                state.turnstileVerified = true;
                showToast('تم التحقق الأمني بنجاح ✅');
              } else {
                state.turnstileVerified = false;
                showToast((res && res.error) || 'فشل التحقق الأمني.');
              }
            });
          }
        });
      }
    };
    document.head.appendChild(script);
  }

  function connectSocketWithToken(clientToken) {
    socket = io(socketUrl, {
      transports: ['polling', 'websocket'],
      upgrade: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1200,
      reconnectionDelayMax: 6000,
      timeout: 20000,
      auth: { token: clientToken }
    });

    if (friendsCtrl) friendsCtrl.wireSocketEvents(socket);
    if (cardArenaCtrl) cardArenaCtrl.wireSocketEvents(socket);
    if (videoChatCtrl) videoChatCtrl.wireSocketEvents(socket);
    if (chatCallCtrl) chatCallCtrl.wireSocketEvents(socket);
    if (loungeVoiceCtrl) loungeVoiceCtrl.wireSocketEvents(socket);

    let refreshingToken = false;
    socket.on('connect_error', async (err) => {
      const msg = String((err && err.message) || '');
      const lower = msg.toLowerCase();
      // تجديد رمز الجلسة تلقائياً بصمت في حال إعادة تشغيل الخادم أو انقطاع مؤقت للنقل
      const isTransientTransport =
        lower.includes('websocket') ||
        lower.includes('xhr poll') ||
        lower.includes('timeout') ||
        lower.includes('transport');

      if (
        !refreshingToken &&
        (isTransientTransport || msg.includes('غير مصرح') || msg.includes('انتهت صلاحية') || msg.includes('مفقود'))
      ) {
        refreshingToken = true;
        try {
          const base = socketUrl || '';
          const res = await fetch(`${base}/api/config`, { cache: 'no-store' });
          if (res.ok) {
            const cfg = await res.json();
            if (cfg && cfg.banStatus && cfg.banStatus.banned) {
              applyPlatformBanOverlay(cfg.banStatus);
              refreshingToken = false;
              return;
            }
            if (cfg && cfg.clientToken) {
              socket.auth = { token: cfg.clientToken };
              if (!socket.connected) socket.connect();
              setTimeout(() => { refreshingToken = false; }, 3500);
              return;
            }
          }
        } catch {
          // سنعيد المحاولة تلقائياً عبر Socket.io بدون إزعاج المستخدم بأخطاء تقنية
        }
        setTimeout(() => { refreshingToken = false; }, 3500);
        if (isTransientTransport) return;
      }
      if (!isTransientTransport) {
        showToast(msg || 'تعذر الاتصال بالخادم حالياً.');
      }
    });

    socket.on('platform_stats', ({ online, waiting, activeRooms, publicRoomCount, diwaniyaCounts, cardArenaCounts, cardOpenTables, videoRoomsCount, videoUsersCount, totalVisits }) => {
      if (typeof online === 'number') {
        state.liveStats.online = online;
        dom.onlineCount.textContent = String(online);
      }
      if (typeof totalVisits === 'number') {
        applyTotalVisitsMonotonic(totalVisits);
      }
      if (cardArenaCtrl) {
        if (cardArenaCounts) cardArenaCtrl.updateArenaCounts(cardArenaCounts);
        if (Array.isArray(cardOpenTables)) cardArenaCtrl.updateOpenTables(cardOpenTables);
      }
      if (videoChatCtrl) {
        const vCount = typeof videoUsersCount === 'number' ? videoUsersCount : (typeof videoRoomsCount === 'number' ? videoRoomsCount * 2 : null);
        if (vCount !== null) videoChatCtrl.updateVideoCount(vCount);
      }
      if (typeof waiting === 'number') state.liveStats.waiting = waiting;
      if (typeof activeRooms === 'number') state.liveStats.activeRooms = activeRooms;
      if (typeof publicRoomCount === 'number') {
        state.liveStats.publicRoomCount = publicRoomCount;
        dom.landingPublicCount.textContent = String(publicRoomCount);
      }
      if (diwaniyaCounts && typeof diwaniyaCounts === 'object') {
        state.diwaniyaCounts = diwaniyaCounts;
        populateDiwaniyaSelects();
      }

      if (state.inChatView && !state.isConnectedToPartner && dom.partnerAvatar.textContent === '🔍') {
        dom.partnerSub.textContent = t('activeStatsSub', {
          active: state.liveStats.activeRooms * 2,
          waiting: state.liveStats.waiting
        });
      }
    });

    socket.on('platform_policy_update', (policy = {}) => {
      if (typeof policy.maintenanceMode === 'boolean') {
        const wasMaint = state.maintenanceMode;
        applyMaintenanceState(policy.maintenanceMode, policy.maintenanceMessage);
        if (policy.maintenanceMode) {
          showToast(`🚧 ${state.maintenanceMessage}`, 5000);
        } else if (wasMaint) {
          showToast('✅ انتهت الصيانة! أهلاً بك مجدداً في أغراب بس أحباب.', 4500);
        }
      }
      if (policy.appUpdate) {
        notifyNativeAppUpdate(policy.appUpdate);
      }
      if (typeof policy.publicRoomEnabled === 'boolean') {
        state.publicRoomEnabled = policy.publicRoomEnabled;
        if (!policy.publicRoomEnabled && state.inPublicRoom) {
          panicExitToHome();
          showToast('تم إغلاق الديوانيات مؤقتاً من قِبل الإدارة.');
        }
      }
      if (typeof policy.mediaSharingEnabled === 'boolean') {
        state.mediaSharingEnabled = policy.mediaSharingEnabled;
        updateMediaButtonsAvailability();
      }
    });

    socket.on('admin_broadcast', ({ text }) => {
      if (!text) return;
      showToast(`📢 إعلان الإدارة: ${text}`, 6500);
      if (state.inChatView) {
        addSystemMessage(`📢 إعلان الإدارة: ${text}`, 'warn');
      } else if (state.inPublicRoom) {
        addPublicSystemMessage(`📢 إعلان الإدارة: ${text}`, 'warn');
      }
    });

    socket.on('platform_banned', (info) => {
      applyPlatformBanOverlay(info);
    });

    socket.on('public_room_stats', ({ roomKey, count }) => {
      if (state.inPublicRoom && (!roomKey || roomKey === state.currentDiwaniyaCode)) {
        dom.publicRoomCount.textContent = String(count);
      }
    });

    socket.on('public_receive_message', (msg) => {
      if (!state.inPublicRoom) return;
      if (msg.roomKey && msg.roomKey !== state.currentDiwaniyaCode) return;
      appendPublicMessage(msg);
      if (msg.senderSessionId !== state.myPublicSessionId && window.ChatAudio) {
        window.ChatAudio.playMessage();
      }
    });

    socket.on('public_room_cleared', ({ text }) => {
      if (!state.inPublicRoom) return;
      dom.publicMessagesContainer.replaceChildren();
      addPublicSystemMessage(text || '🧹 تم مسح سجل رسائل الديوانية.', 'warn');
    });

    socket.on('waiting', () => {
      clearTimeout(state.waitingHintTimer);
      clearMessagesFromDOM();
      if (friendsCtrl) friendsCtrl.resetRoomMutualState(false);
      setChatActive(false);
      dom.partnerAvatar.textContent = '🔍';
      dom.partnerTitle.textContent = t('searchingTitle');
      dom.partnerSub.textContent = t('activeStatsSub', {
        active: state.liveStats.activeRooms * 2,
        waiting: state.liveStats.waiting
      });
      addSystemMessage(t('searchingSys'));

      state.waitingHintTimer = setTimeout(() => {
        if (state.isConnectedToPartner || !state.inChatView) return;
        const card = document.createElement('div');
        card.className = 'game-card';
        const title = document.createElement('div');
        title.className = 'game-card-title';
        title.textContent = t('inviteTitle');
        const body = document.createElement('div');
        body.className = 'game-card-body';
        body.textContent = t('inviteBody');
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'invite-copy-btn';
        copyBtn.textContent = t('inviteCopyBtn');
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(window.location.origin);
            showToast(t('inviteCopied'));
          } catch {
            showToast(window.location.origin);
          }
        });
        card.appendChild(title);
        card.appendChild(body);
        card.appendChild(copyBtn);
        dom.messagesContainer.appendChild(card);
        scrollToBottom();
      }, 8000);
    });

    socket.on('matched', ({ partnerCountry, wasRelaxed }) => {
      clearTimeout(state.waitingHintTimer);
      clearTimeout(state.autoNextTimer);
      clearMessagesFromDOM();
      state.lastPartnerCountry = partnerCountry || null;
      if (friendsCtrl) friendsCtrl.resetRoomMutualState(true);
      setChatActive(true);

      dom.partnerAvatar.textContent = (partnerCountry && partnerCountry.flag) || '🌍';
      const countryName = countryDisplayName(partnerCountry);
      dom.partnerTitle.textContent = t('strangerFrom', { country: countryName });
      dom.partnerSub.textContent = t('connectedSub');

      addSystemMessage(t('matchedSys', { country: countryName }), 'success');
      if (wasRelaxed) {
        addSystemMessage(t('relaxedSys'));
      }
      if (window.ChatAudio) window.ChatAudio.playMatch();
    });

    socket.on('receive_message', ({ kind, stickerId, text, effect, sentAt, time }) => {
      dom.typingIndicator.classList.add('hidden');
      const tStr = sentAt ? formatLocalTime(sentAt) : time || formatLocalTime();
      if (kind === 'sticker' && stickerId) {
        addStickerBubble(stickerId, 'partner', tStr);
      } else {
        addMessageBubble(text, 'partner', tStr, effect || 'normal');
      }
      if (window.ChatAudio) window.ChatAudio.playMessage();
    });

    socket.on('receive_media', ({ kind, dataUrl, durationSec, sentAt }) => {
      dom.typingIndicator.classList.add('hidden');
      addMediaBubble(kind, dataUrl, 'partner', formatLocalTime(sentAt), durationSec);
      if (window.ChatAudio) window.ChatAudio.playMessage();
    });

    socket.on('partner_typing', (isTyping) => {
      if (isTyping && state.isConnectedToPartner) {
        dom.typingIndicator.classList.remove('hidden');
      } else {
        dom.typingIndicator.classList.add('hidden');
      }
    });

    socket.on('partner_disconnected', () => {
      if (friendsCtrl) friendsCtrl.resetRoomMutualState(false);
      setChatActive(false);
      dom.partnerAvatar.textContent = '🔄';
      dom.partnerTitle.textContent = t('partnerLeftTitle');
      dom.partnerSub.textContent = t('partnerLeftSub');
      addSystemMessage(t('partnerLeftSys'), 'warn');

      clearTimeout(state.autoNextTimer);
      state.autoNextTimer = setTimeout(() => {
        if (state.inChatView && !state.isConnectedToPartner && socket) {
          clearMessagesFromDOM();
          socket.emit('skip');
        }
      }, 1500);
    });

    socket.on('reported_success', ({ text } = {}) => {
      setChatActive(false);
      addSystemMessage(text || '🚫 تم الإبلاغ وحظر هذا المستخدم.', 'error');
    });

    socket.on('system_notice', ({ level, text } = {}) => {
      if (!text) return;
      if (state.inChatView) {
        addSystemMessage(text, level === 'error' ? 'error' : level === 'warn' ? 'warn' : '');
      } else if (state.inPublicRoom) {
        addPublicSystemMessage(text, level === 'error' ? 'error' : level === 'warn' ? 'warn' : '');
      } else {
        showToast(text);
      }
    });

    socket.on('game_event', (payload) => gamesUI.handleEvent(payload));
    socket.on('game_update', (payload) => gamesUI.handleUpdate(payload));

    socket.on('disconnect', () => {
      if (dom.onlineCount) dom.onlineCount.textContent = '…';
    });

    const cleanDisconnect = () => {
      if (socket && socket.connected) {
        socket.disconnect();
      }
    };

    // إتاحة دالة قطع الاتصال النظيف لتطبيق الأندرويد عند الإغلاق أو الخروج
    window.__aghrabDisconnect = cleanDisconnect;

    // قطع الاتصال فورياً عند إغلاق الصفحة أو التطبيق حتى ينخفض عدّاد المتصلين لحظياً بدقة 100%
    window.addEventListener('pagehide', cleanDisconnect);
    window.addEventListener('beforeunload', cleanDisconnect);
  }

  async function loadConfigAndConnect() {
    try {
      const base = socketUrl || '';
      const res = await fetch(`${base}/api/config`, { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();

      if (Array.isArray(cfg.countries)) {
        state.countries = cfg.countries;
        state.detectedCountry = cfg.detectedCountry || cfg.countries[0];
        if (window.I18n && typeof window.I18n.autoDetectFromCountry === 'function' && state.detectedCountry) {
          window.I18n.autoDetectFromCountry(state.detectedCountry.code);
        }
        renderDetectedCountryBadge();
        state.currentDiwaniyaCode = (state.detectedCountry && state.detectedCountry.code) || 'ALL';
        state.diwaniyaCounts = cfg.diwaniyaCounts || {};
        populateDiwaniyaSelects();
      }

      if (cfg.maxMessageLength) {
        dom.messageInput.maxLength = cfg.maxMessageLength;
        dom.publicMessageInput.maxLength = cfg.maxMessageLength;
      }

      if (typeof cfg.publicRoomEnabled === 'boolean') {
        state.publicRoomEnabled = cfg.publicRoomEnabled;
      }
      if (typeof cfg.mediaSharingEnabled === 'boolean') {
        state.mediaSharingEnabled = cfg.mediaSharingEnabled;
        updateMediaButtonsAvailability();
      }
      if (typeof cfg.publicRoomCount === 'number') {
        dom.landingPublicCount.textContent = String(cfg.publicRoomCount);
      }
      if (typeof cfg.totalVisits === 'number') {
        applyTotalVisitsMonotonic(cfg.totalVisits);
      }
      if (cardArenaCtrl && cfg.cardArenaCounts) {
        cardArenaCtrl.updateArenaCounts(cfg.cardArenaCounts);
      }
      if (videoChatCtrl) {
        const vCount = typeof cfg.videoUsersCount === 'number' ? cfg.videoUsersCount : (typeof cfg.videoRoomsCount === 'number' ? cfg.videoRoomsCount * 2 : null);
        if (vCount !== null) videoChatCtrl.updateVideoCount(vCount);
      }

      applyMaintenanceState(Boolean(cfg.maintenanceMode), cfg.maintenanceMessage);
      if (cfg.banStatus && cfg.banStatus.banned) {
        applyPlatformBanOverlay(cfg.banStatus);
        return;
      }
      if (cfg.appUpdate) {
        notifyNativeAppUpdate(cfg.appUpdate);
      }

      if (cfg.turnstileSiteKey) {
        state.turnstileSiteKey = cfg.turnstileSiteKey;
        state.turnstileVerified = false;
        initTurnstile(cfg.turnstileSiteKey);
      }

      connectSocketWithToken(cfg.clientToken);
    } catch {
      showToast('تعذر تحميل إعدادات المنصة. يرجى تحديث الصفحة.');
    }
  }

  // --- ربط أحداث الواجهة واللغة ---
  if (window.I18n) {
    window.I18n.applyDomTranslations();
    window.I18n.onChange(() => {
      renderDetectedCountryBadge();
      populateDiwaniyaSelects();
      if (state.inChatView && state.isConnectedToPartner && state.lastPartnerCountry) {
        dom.partnerTitle.textContent = t('strangerFrom', { country: countryDisplayName(state.lastPartnerCountry) });
        dom.partnerSub.textContent = t('connectedSub');
      }
      if (state.inPublicRoom) {
        const cur = state.countries.find((c) => c.code === state.currentDiwaniyaCode);
        if (cur) dom.publicRoomTitle.textContent = diwaniyaLabel(cur);
      }
    });
  }

  if (dom.langToggleBtn && window.I18n) {
    dom.langToggleBtn.addEventListener('click', () => {
      window.I18n.toggle();
    });
  }

  if (dom.diwaniyaSearchInput) {
    dom.diwaniyaSearchInput.addEventListener('input', () => {
      state.diwaniyaSearchQuery = dom.diwaniyaSearchInput.value;
      populateDiwaniyaSelects();
    });
  }

  function updateSoundButton() {
    const isOn = window.ChatAudio && window.ChatAudio.isEnabled();
    dom.soundIcon.textContent = isOn ? '🔊' : '🔇';
    dom.soundToggleBtn.setAttribute('aria-pressed', String(Boolean(isOn)));
  }
  updateSoundButton();

  dom.soundToggleBtn.addEventListener('click', () => {
    if (window.ChatAudio) {
      const nowOn = window.ChatAudio.toggle();
      updateSoundButton();
      showToast(nowOn ? t('soundOn') : t('soundOff'));
    }
  });

  dom.brandHomeBtn.addEventListener('click', panicExitToHome);
  dom.brandHomeBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') panicExitToHome();
  });

  // دخول مباشر بضغطة واحدة إلى الديوانية العامة النشطة (لمنع الغرف الفارغة)
  if (dom.openUnifiedLoungeBtn) {
    dom.openUnifiedLoungeBtn.addEventListener('click', () => {
      enterCountryDiwaniya('ALL');
    });
  }

  // فتح نافذة اختيار ديوانية الدولة
  dom.openDiwaniyaModalBtn.addEventListener('click', () => {
    populateDiwaniyaSelects();
    dom.diwaniyaModal.classList.remove('hidden');
  });
  dom.closeDiwaniyaModalBtn.addEventListener('click', () => {
    dom.diwaniyaModal.classList.add('hidden');
  });
  dom.diwaniyaModal.addEventListener('click', (e) => {
    if (e.target === dom.diwaniyaModal) dom.diwaniyaModal.classList.add('hidden');
  });

  // بدء الدردشة الثنائية العشوائية
  dom.startChatBtn.addEventListener('click', () => {
    if (!socket) {
      showToast('جاري تجهيز الاتصال الآمن، حاول بعد لحظة...');
      return;
    }
    if (state.maintenanceMode) {
      showToast(`🚧 ${state.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.'}`);
      return;
    }
    if (state.turnstileSiteKey && !state.turnstileVerified) {
      showToast('يرجى إكمال التحقق الأمني أولاً.');
      return;
    }

    const scopeVal = dom.matchScopeSelect.value;
    const matchScope = scopeVal === 'all' ? 'all' : 'same_country';
    const lockCountry = scopeVal === 'same_country_locked';

    clearMessagesFromDOM();
    dom.landingView.classList.add('hidden');
    dom.publicRoomView.classList.add('hidden');
    dom.chatView.classList.remove('hidden');
    state.inChatView = true;
    state.inPublicRoom = false;
    setChatActive(false);

    socket.emit('start_search', {
      matchScope,
      lockCountry,
      mode: 'general',
      tags: []
    });
  });

  dom.diwaniyaSwitchSelect.addEventListener('change', () => {
    enterCountryDiwaniya(dom.diwaniyaSwitchSelect.value);
  });

  dom.leavePublicRoomBtn.addEventListener('click', panicExitToHome);

  dom.switchToRandomBtn.addEventListener('click', () => {
    if (loungeVoiceCtrl) loungeVoiceCtrl.onLeaveLounge();
    if (socket) socket.emit('leave_public_room');
    state.inPublicRoom = false;
    dom.publicRoomView.classList.add('hidden');
    dom.startChatBtn.click();
  });

  let activeChatEffect = 'normal';
  let activePubEffect = 'normal';

  dom.publicChatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = dom.publicMessageInput.value.trim();
    if (!raw || !state.inPublicRoom || !socket) return;
    dom.publicMessageInput.value = '';
    socket.emit('public_send_message', { text: raw, effect: activePubEffect }, (ack) => {
      if (ack && !ack.ok) {
        addPublicSystemMessage(ack.error || 'تعذر إرسال الرسالة.', 'warn');
      } else if (ack && ack.warning) {
        addPublicSystemMessage(ack.warning, 'warn');
      }
    });
  });

  dom.panicExitBtn.addEventListener('click', panicExitToHome);

  dom.skipBtn.addEventListener('click', () => {
    if (!socket) return;
    clearTimeout(state.autoNextTimer);
    clearMessagesFromDOM();
    setChatActive(false);
    socket.emit('skip');
  });

  function setReportReason(reason) {
    state.selectedReportReason = reason || 'profanity';
    if (!dom.reportReasonsGrid) return;
    dom.reportReasonsGrid.querySelectorAll('.report-reason-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.reason === state.selectedReportReason);
    });
  }

  function openReportModal(publicTargetSessionId = null) {
    state.pendingPublicReportTarget = publicTargetSessionId || null;
    setReportReason('profanity');
    dom.reportModal.classList.remove('hidden');
  }

  function closeReportModal() {
    state.pendingPublicReportTarget = null;
    dom.reportModal.classList.add('hidden');
  }

  if (dom.reportReasonsGrid) {
    dom.reportReasonsGrid.querySelectorAll('.report-reason-btn').forEach((btn) => {
      btn.addEventListener('click', () => setReportReason(btn.dataset.reason));
    });
  }

  dom.reportBtn.addEventListener('click', () => {
    if (!state.isConnectedToPartner) return;
    openReportModal(null);
  });
  dom.cancelReportBtn.addEventListener('click', closeReportModal);
  dom.dismissReportBtn.addEventListener('click', closeReportModal);
  dom.reportModal.addEventListener('click', (e) => {
    if (e.target === dom.reportModal) closeReportModal();
  });
  dom.confirmReportBtn.addEventListener('click', () => {
    const reason = state.selectedReportReason || 'profanity';
    const pubTarget = state.pendingPublicReportTarget;
    closeReportModal();
    if (!socket) return;
    if (pubTarget) {
      socket.emit('public_report_user', { targetSessionId: pubTarget, reason }, (res) => {
        showToast((res && (res.text || res.error)) || 'تم تسجيل البلاغ.');
      });
    } else {
      socket.emit('report', { reason });
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!dom.diwaniyaModal.classList.contains('hidden')) {
      dom.diwaniyaModal.classList.add('hidden');
      return;
    }
    if (!dom.reportModal.classList.contains('hidden')) {
      closeReportModal();
      return;
    }
    if (state.inChatView || state.inPublicRoom) {
      panicExitToHome();
      showToast('🧹 تم مسح المحادثة والخروج فوراً.');
    }
  });

  dom.gamesBar.querySelectorAll('.game-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.isConnectedToPartner || !socket) return;
      socket.emit('game_start', btn.dataset.game);
    });
  });

  dom.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = dom.messageInput.value.trim();
    if (!raw || !state.isConnectedToPartner || !socket) return;

    dom.messageInput.value = '';
    socket.emit('typing', false);

    socket.emit('send_message', { text: raw, effect: activeChatEffect }, (ack) => {
      if (ack && ack.ok) {
        addMessageBubble(
          ack.cleanedText,
          'me',
          ack.sentAt ? formatLocalTime(ack.sentAt) : ack.time || formatLocalTime(),
          ack.effect || activeChatEffect
        );
      }
    });
  });

  function wireGifAndFxTools({ gifBtn, gifPop, fxBtn, fxPop, emojiPop, canSend, getEffect, setEffect, sendSticker }) {
    if (!window.MediaTools) return;
    if (gifBtn && gifPop && window.MediaTools.createGifStickerPicker) {
      gifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!canSend()) return;
        if (emojiPop) emojiPop.classList.add('hidden');
        if (fxPop) fxPop.classList.add('hidden');
        window.MediaTools.createGifStickerPicker(gifPop, (stickerId) => {
          gifPop.classList.add('hidden');
          if (canSend()) sendSticker(stickerId);
        });
        gifPop.classList.toggle('hidden');
      });
    }
    if (fxBtn && fxPop && window.MediaTools.createTextEffectPicker) {
      fxBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!canSend()) return;
        if (emojiPop) emojiPop.classList.add('hidden');
        if (gifPop) gifPop.classList.add('hidden');
        window.MediaTools.createTextEffectPicker(fxPop, getEffect(), (fxId) => {
          setEffect(fxId);
          fxBtn.classList.toggle('has-fx', fxId !== 'normal');
          fxPop.classList.add('hidden');
        });
        fxPop.classList.toggle('hidden');
      });
    }
    document.addEventListener('click', (e) => {
      if (gifPop && !gifPop.classList.contains('hidden') && !gifPop.contains(e.target) && e.target !== gifBtn) {
        gifPop.classList.add('hidden');
      }
      if (fxPop && !fxPop.classList.contains('hidden') && !fxPop.contains(e.target) && e.target !== fxBtn) {
        fxPop.classList.add('hidden');
      }
    });
  }

  wireGifAndFxTools({
    gifBtn: dom.chatGifBtn,
    gifPop: dom.chatGifPopover,
    fxBtn: dom.chatFxBtn,
    fxPop: dom.chatFxPopover,
    emojiPop: dom.chatEmojiPopover,
    canSend: () => state.isConnectedToPartner && Boolean(socket),
    getEffect: () => activeChatEffect,
    setEffect: (fx) => { activeChatEffect = fx; },
    sendSticker: (stickerId) => {
      socket.emit('send_message', { stickerId }, (ack) => {
        if (ack && ack.ok) addStickerBubble(stickerId, 'me', formatLocalTime(ack.sentAt));
      });
    }
  });

  wireGifAndFxTools({
    gifBtn: dom.pubGifBtn,
    gifPop: dom.pubGifPopover,
    fxBtn: dom.pubFxBtn,
    fxPop: dom.pubFxPopover,
    emojiPop: dom.pubEmojiPopover,
    canSend: () => state.inPublicRoom && Boolean(socket),
    getEffect: () => activePubEffect,
    setEffect: (fx) => { activePubEffect = fx; },
    sendSticker: (stickerId) => {
      socket.emit('public_send_message', { stickerId }, (ack) => {
        if (ack && !ack.ok) addPublicSystemMessage(ack.error || 'تعذر الإرسال.', 'warn');
      });
    }
  });

  dom.messageInput.addEventListener('input', () => {
    if (!state.isConnectedToPartner || !socket) return;
    socket.emit('typing', true);
    clearTimeout(state.typingTimer);
    state.typingTimer = setTimeout(() => {
      if (socket) socket.emit('typing', false);
    }, 1100);
  });

  // --- أدوات الإيموجي والصور والصوتيات (للدردشة الثنائية وللديوانية) ---
  function updateMediaButtonsAvailability() {
    const pubAllow = state.mediaSharingEnabled;
    if (dom.pubImgBtn) dom.pubImgBtn.disabled = !pubAllow;
    if (dom.pubAudioFileBtn) dom.pubAudioFileBtn.disabled = !pubAllow;
    if (dom.pubMicBtn) dom.pubMicBtn.disabled = !pubAllow;

    const chatAllow = state.isConnectedToPartner && state.mediaSharingEnabled;
    if (dom.chatImgBtn) dom.chatImgBtn.disabled = !chatAllow;
    if (dom.chatAudioFileBtn) dom.chatAudioFileBtn.disabled = !chatAllow;
    if (dom.chatMicBtn) dom.chatMicBtn.disabled = !chatAllow;
  }

  function formatRecTime(sec) {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function wireMediaToolbar({
    emojiBtn,
    emojiPopover,
    imgBtn,
    imgInput,
    audioBtn,
    audioInput,
    micBtn,
    recBar,
    recTimer,
    recCancelBtn,
    textInput,
    canSend,
    sendMedia
  }) {
    if (!window.MediaTools) return;

    window.MediaTools.createEmojiPicker(emojiPopover, (emoji) => {
      window.MediaTools.insertAtCursor(textInput, emoji);
    });

    emojiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (emojiBtn.disabled) return;
      emojiPopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!emojiPopover.classList.contains('hidden') && !emojiPopover.contains(e.target) && e.target !== emojiBtn) {
        emojiPopover.classList.add('hidden');
      }
    });

    imgBtn.addEventListener('click', () => {
      if (!canSend() || !state.mediaSharingEnabled) return;
      imgInput.value = '';
      imgInput.click();
    });

    imgInput.addEventListener('change', async () => {
      const file = imgInput.files && imgInput.files[0];
      if (!file || !canSend()) return;
      try {
        showToast('جاري ضغط الصورة وحذف بيانات الموقع تلقائياً...', 1800);
        const dataUrl = await window.MediaTools.prepareImageFile(file);
        sendMedia({ kind: 'image', dataUrl });
      } catch (err) {
        showToast((err && err.message) || 'تعذر تجهيز الصورة.');
      }
    });

    audioBtn.addEventListener('click', () => {
      if (!canSend() || !state.mediaSharingEnabled) return;
      audioInput.value = '';
      audioInput.click();
    });

    audioInput.addEventListener('change', async () => {
      const file = audioInput.files && audioInput.files[0];
      if (!file || !canSend()) return;
      try {
        const dataUrl = await window.MediaTools.prepareAudioFile(file);
        sendMedia({ kind: 'audio', dataUrl, durationSec: 0 });
      } catch (err) {
        showToast((err && err.message) || 'تعذر تجهيز الملف الصوتي.');
      }
    });

    const recorder = new window.MediaTools.VoiceRecorder({
      onTick: (sec) => {
        recTimer.textContent = formatRecTime(sec);
      },
      onFinish: ({ dataUrl, durationSec }) => {
        recBar.classList.add('hidden');
        micBtn.classList.remove('is-recording');
        if (canSend()) {
          sendMedia({ kind: 'audio', dataUrl, durationSec });
        }
      },
      onError: (msg) => {
        recBar.classList.add('hidden');
        micBtn.classList.remove('is-recording');
        showToast(msg);
      }
    });

    micBtn.addEventListener('click', () => {
      if (!canSend() || !state.mediaSharingEnabled) return;
      if (recorder.active) {
        recorder.stop();
      } else {
        recBar.classList.remove('hidden');
        micBtn.classList.add('is-recording');
        recorder.start();
      }
    });

    recCancelBtn.addEventListener('click', () => {
      recorder.cancel();
      recBar.classList.add('hidden');
      micBtn.classList.remove('is-recording');
      showToast('تم إلغاء التسجيل الصوتي.');
    });
  }

  wireMediaToolbar({
    emojiBtn: dom.chatEmojiBtn,
    emojiPopover: dom.chatEmojiPopover,
    imgBtn: dom.chatImgBtn,
    imgInput: dom.chatImgInput,
    audioBtn: dom.chatAudioFileBtn,
    audioInput: dom.chatAudioInput,
    micBtn: dom.chatMicBtn,
    recBar: dom.chatRecBar,
    recTimer: dom.chatRecTimer,
    recCancelBtn: dom.chatRecCancelBtn,
    textInput: dom.messageInput,
    canSend: () => state.isConnectedToPartner && Boolean(socket),
    sendMedia: (payload) => {
      socket.emit('send_media', payload, (ack) => {
        if (ack && ack.ok) {
          addMediaBubble(ack.kind, ack.dataUrl, 'me', formatLocalTime(ack.sentAt), ack.durationSec);
        } else {
          showToast((ack && ack.error) || 'تعذر إرسال الملف.');
        }
      });
    }
  });

  wireMediaToolbar({
    emojiBtn: dom.pubEmojiBtn,
    emojiPopover: dom.pubEmojiPopover,
    imgBtn: dom.pubImgBtn,
    imgInput: dom.pubImgInput,
    audioBtn: dom.pubAudioFileBtn,
    audioInput: dom.pubAudioInput,
    micBtn: dom.pubMicBtn,
    recBar: dom.pubRecBar,
    recTimer: dom.pubRecTimer,
    recCancelBtn: dom.pubRecCancelBtn,
    textInput: dom.publicMessageInput,
    canSend: () => state.inPublicRoom && Boolean(socket),
    sendMedia: (payload) => {
      socket.emit('public_send_media', payload, (ack) => {
        if (ack && !ack.ok) {
          showToast(ack.error || 'تعذر إرسال الملف.');
        }
      });
    }
  });

  if (dom.maintenanceRetryBtn) {
    dom.maintenanceRetryBtn.addEventListener('click', async () => {
      try {
        const base = socketUrl || '';
        const res = await fetch(`${base}/api/app-status`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.maintenance) {
          applyMaintenanceState(Boolean(data.maintenance.enabled), data.maintenance.message);
          if (!data.maintenance.enabled) {
            showToast('✅ عادت المنصة للعمل! أهلاً بك مجدداً.', 4000);
          } else {
            showToast('🚧 المنصة لا تزال قيد الصيانة حالياً.', 3000);
          }
        }
        if (data && data.appUpdate) {
          notifyNativeAppUpdate(data.appUpdate);
        }
      } catch {
        showToast('تعذر التحقق حالياً، حاول بعد لحظة.');
      }
    });
  }

  // تحميل لوحة أبطال الشدّة المتصدرين (تشجيع العودة اليومية)
  async function loadLeaderboard() {
    if (!dom.leaderboardStrip || !dom.leaderboardPills) return;
    try {
      const res = await fetch('/api/leaderboard', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const leaders = (data && Array.isArray(data.leaders)) ? data.leaders : [];
      if (!leaders.length) {
        dom.leaderboardStrip.classList.add('hidden');
        return;
      }
      dom.leaderboardPills.replaceChildren();
      leaders.forEach((l, idx) => {
        const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '⭐';
        const chip = document.createElement('span');
        chip.className = 'lb-chip';
        chip.textContent = `${medal} ${l.flag || '🌍'} ${l.displayName} (${l.points})`;
        dom.leaderboardPills.appendChild(chip);
      });
      dom.leaderboardStrip.classList.remove('hidden');
    } catch {
      // ignore
    }
  }

  // تسجيل Service Worker وتفعيل زر التثبيت السريع على الشاشة الرئيسية (PWA)
  let deferredPwaPrompt = null;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPwaPrompt = e;
    if (dom.pwaInstallBtn) dom.pwaInstallBtn.classList.remove('hidden');
  });
  if (dom.pwaInstallBtn) {
    dom.pwaInstallBtn.addEventListener('click', async () => {
      if (!deferredPwaPrompt) return;
      deferredPwaPrompt.prompt();
      try {
        const choice = await deferredPwaPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          showToast(t('pwaInstalledToast'), 4500);
          dom.pwaInstallBtn.classList.add('hidden');
        }
      } catch {
        // ignore
      }
      deferredPwaPrompt = null;
    });
  }

  loadConfigAndConnect();
  loadLeaderboard();
})();
