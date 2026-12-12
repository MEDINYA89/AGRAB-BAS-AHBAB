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
    selectedMode: 'general',
    tags: [],
    isConnectedToPartner: false,
    inChatView: false,
    inPublicRoom: false,
    myPublicSessionId: null,
    publicRoomEnabled: true,
    turnstileSiteKey: null,
    turnstileToken: null,
    turnstileVerified: true,
    maintenanceMode: false,
    maintenanceMessage: '',
    liveStats: { online: 1, waiting: 0, activeRooms: 0, publicRoomCount: 0 },
    typingTimer: null,
    waitingHintTimer: null,
    autoNextTimer: null
  };

  function formatLocalTime(sentAt) {
    const dt = sentAt ? new Date(sentAt) : new Date();
    return dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }

  const dom = {
    brandHomeBtn: document.getElementById('brandHomeBtn'),
    onlineCount: document.getElementById('onlineCount'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    soundIcon: document.getElementById('soundIcon'),
    securityModalBtn: document.getElementById('securityModalBtn'),
    securityModal: document.getElementById('securityModal'),
    closeSecurityModalBtn: document.getElementById('closeSecurityModalBtn'),

    landingView: document.getElementById('landingView'),
    chatView: document.getElementById('chatView'),
    modeGrid: document.getElementById('modeGrid'),
    countrySelect: document.getElementById('countrySelect'),
    matchScopeSelect: document.getElementById('matchScopeSelect'),
    tagInput: document.getElementById('tagInput'),
    addTagBtn: document.getElementById('addTagBtn'),
    selectedTags: document.getElementById('selectedTags'),
    tagsCounter: document.getElementById('tagsCounter'),
    strictPrivacyToggle: document.getElementById('strictPrivacyToggle'),
    turnstileContainer: document.getElementById('turnstileContainer'),
    startChatBtn: document.getElementById('startChatBtn'),
    publicRoomEntryBox: document.getElementById('publicRoomEntryBox'),
    landingPublicCount: document.getElementById('landingPublicCount'),
    publicNicknameInput: document.getElementById('publicNicknameInput'),
    joinPublicRoomBtn: document.getElementById('joinPublicRoomBtn'),

    publicRoomView: document.getElementById('publicRoomView'),
    publicRoomCount: document.getElementById('publicRoomCount'),
    publicMessagesContainer: document.getElementById('publicMessagesContainer'),
    publicChatForm: document.getElementById('publicChatForm'),
    publicMessageInput: document.getElementById('publicMessageInput'),
    switchToRandomBtn: document.getElementById('switchToRandomBtn'),
    leavePublicRoomBtn: document.getElementById('leavePublicRoomBtn'),

    partnerAvatar: document.getElementById('partnerAvatar'),
    partnerTitle: document.getElementById('partnerTitle'),
    partnerSub: document.getElementById('partnerSub'),
    modeBadge: document.getElementById('modeBadge'),
    shieldBadge: document.getElementById('shieldBadge'),
    panicExitBtn: document.getElementById('panicExitBtn'),
    reportBtn: document.getElementById('reportBtn'),
    skipBtn: document.getElementById('skipBtn'),
    gamesBar: document.getElementById('gamesBar'),
    messagesContainer: document.getElementById('messagesContainer'),
    typingIndicator: document.getElementById('typingIndicator'),
    chatForm: document.getElementById('chatForm'),
    messageInput: document.getElementById('messageInput'),
    sendBtn: document.getElementById('sendBtn'),

    reportModal: document.getElementById('reportModal'),
    confirmReportBtn: document.getElementById('confirmReportBtn'),
    cancelReportBtn: document.getElementById('cancelReportBtn'),
    dismissReportBtn: document.getElementById('dismissReportBtn'),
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

  function addMessageBubble(text, sender, time) {
    const row = document.createElement('div');
    row.className = `msg-row ${sender}`;

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = text;

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = time;

    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.messagesContainer.appendChild(row);
    scrollToBottom();
  }

  function setChatActive(active) {
    state.isConnectedToPartner = active;
    dom.messageInput.disabled = !active;
    dom.sendBtn.disabled = !active;
    dom.reportBtn.disabled = !active;

    dom.gamesBar.querySelectorAll('.game-pill').forEach((btn) => {
      btn.disabled = !active;
    });

    if (active) {
      dom.messageInput.focus();
    } else {
      dom.typingIndicator.classList.add('hidden');
    }
  }

  function panicExitToHome() {
    clearTimeout(state.autoNextTimer);
    clearTimeout(state.waitingHintTimer);
    if (state.inChatView && socket) {
      socket.emit('cancel_search');
    }
    if (state.inPublicRoom && socket) {
      socket.emit('leave_public_room');
    }
    clearMessagesFromDOM();
    if (dom.publicMessagesContainer) dom.publicMessagesContainer.replaceChildren();
    setChatActive(false);
    dom.chatView.classList.add('hidden');
    if (dom.publicRoomView) dom.publicRoomView.classList.add('hidden');
    dom.landingView.classList.remove('hidden');
    state.inChatView = false;
    state.inPublicRoom = false;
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
        socket.emit('public_report_user', msg.senderSessionId, (res) => {
          showToast((res && (res.text || res.error)) || 'تم تسجيل البلاغ.');
        });
      });
      meta.appendChild(repBtn);
    }

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = msg.text;

    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = formatLocalTime(msg.sentAt);

    row.appendChild(meta);
    row.appendChild(bubble);
    row.appendChild(timeEl);
    dom.publicMessagesContainer.appendChild(row);
    dom.publicMessagesContainer.scrollTop = dom.publicMessagesContainer.scrollHeight;
  }

  // --- إدارة الاهتمامات ---
  function renderTags() {
    dom.selectedTags.replaceChildren();
    dom.tagsCounter.textContent = `${state.tags.length} / 3`;

    state.tags.forEach((tag) => {
      const chip = document.createElement('span');
      chip.className = 'selected-chip';

      const label = document.createElement('span');
      label.textContent = `#${tag}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.textContent = '✕';
      removeBtn.setAttribute('aria-label', `إزالة ${tag}`);
      removeBtn.addEventListener('click', () => {
        state.tags = state.tags.filter((t) => t !== tag);
        renderTags();
      });

      chip.appendChild(label);
      chip.appendChild(removeBtn);
      dom.selectedTags.appendChild(chip);
    });
  }

  function addTag(raw) {
    const clean = String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, ' ')
      .slice(0, 22);
    if (clean.length < 2) return;
    if (state.tags.length >= 3) {
      showToast('الحد الأقصى 3 اهتمامات في نفس الوقت.');
      return;
    }
    if (state.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      return;
    }
    state.tags.push(clean);
    renderTags();
    dom.tagInput.value = '';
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

  // --- ربط أحداث Socket.io بعد الحصول على الرمز الموقّع من الخادم ---
  function connectSocketWithToken(clientToken) {
    socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      auth: { token: clientToken }
    });

    socket.on('connect_error', (err) => {
      showToast(err && err.message ? err.message : 'تعذر الاتصال بالخادم حالياً.');
    });

    socket.on('platform_stats', ({ online, waiting, activeRooms, publicRoomCount }) => {
      if (typeof online === 'number') {
        state.liveStats.online = online;
        dom.onlineCount.textContent = String(online);
      }
      if (typeof waiting === 'number') state.liveStats.waiting = waiting;
      if (typeof activeRooms === 'number') state.liveStats.activeRooms = activeRooms;
      if (typeof publicRoomCount === 'number') {
        state.liveStats.publicRoomCount = publicRoomCount;
        if (dom.landingPublicCount) dom.landingPublicCount.textContent = String(publicRoomCount);
        if (dom.publicRoomCount) dom.publicRoomCount.textContent = String(publicRoomCount);
      }

      if (state.inChatView && !state.isConnectedToPartner && dom.partnerAvatar.textContent === '🔍') {
        dom.partnerSub.textContent = `في محادثات نشطة الآن: ${state.liveStats.activeRooms * 2} • بانتظار شريك: ${state.liveStats.waiting}`;
      }
    });

    socket.on('platform_policy_update', (policy = {}) => {
      if (typeof policy.maintenanceMode === 'boolean') {
        state.maintenanceMode = policy.maintenanceMode;
        state.maintenanceMessage = policy.maintenanceMessage || '';
        if (state.maintenanceMode) {
          showToast(`🚧 ${state.maintenanceMessage}`, 5000);
        }
      }
      if (typeof policy.piiShieldDefaultEnabled === 'boolean') {
        dom.strictPrivacyToggle.checked = policy.piiShieldDefaultEnabled;
      }
      if (typeof policy.publicRoomEnabled === 'boolean') {
        state.publicRoomEnabled = policy.publicRoomEnabled;
        if (!policy.publicRoomEnabled && state.inPublicRoom) {
          panicExitToHome();
          showToast('تم إغلاق الغرفة الجماعية مؤقتاً من قِبل الإدارة.');
        }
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

    socket.on('public_room_stats', ({ count }) => {
      if (typeof count === 'number' && dom.publicRoomCount) {
        dom.publicRoomCount.textContent = String(count);
      }
    });

    socket.on('public_receive_message', (msg) => {
      if (!state.inPublicRoom) return;
      appendPublicMessage(msg);
      if (msg.senderSessionId !== state.myPublicSessionId && window.ChatAudio) {
        window.ChatAudio.playMessage();
      }
    });

    socket.on('public_room_cleared', ({ text }) => {
      if (!state.inPublicRoom) return;
      dom.publicMessagesContainer.replaceChildren();
      addPublicSystemMessage(text || '🧹 تم مسح سجل رسائل الغرفة الجماعية.', 'warn');
    });

    socket.on('waiting', (info = {}) => {
      clearTimeout(state.waitingHintTimer);
      clearMessagesFromDOM();
      setChatActive(false);
      dom.partnerAvatar.textContent = '🔍';
      dom.partnerTitle.textContent = 'جاري البحث عن غريب...';
      dom.partnerSub.textContent = 'نبحث لك عن أفضل تطابق مناسب لفلاترك الآن';
      dom.modeBadge.classList.add('hidden');
      dom.shieldBadge.classList.add('hidden');

      const extra =
        info.tags && info.tags.length > 0 ? ` وفق الاهتمامات: #${info.tags.join(' #')}` : '';
      addSystemMessage(`⏳ جاري البحث عن شريك دردشة${extra}...`);

      // بطاقة دعوة ذكية تظهر إن طال الانتظار أكثر من 8 ثوانٍ
      state.waitingHintTimer = setTimeout(() => {
        if (state.isConnectedToPartner || !state.inChatView) return;
        const card = document.createElement('div');
        card.className = 'game-card';
        const title = document.createElement('div');
        title.className = 'game-card-title';
        title.textContent = '✨ ادعُ صديقاً أو انتظر لحظات';
        const body = document.createElement('div');
        body.className = 'game-card-body';
        body.textContent = 'بمجرد دخول أي شخص جديد سيتم ربطك به تلقائياً مع تنبيه صوتي!';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'invite-copy-btn';
        copyBtn.textContent = '📋 نسخ رابط المنصة لمشاركته';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(window.location.origin);
            showToast('تم نسخ رابط المنصة بنجاح! شاركه مع أصدقائك 🚀');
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

    socket.on('matched', ({ partnerCountry, commonTags, mode, strictPrivacy, wasRelaxed }) => {
      clearTimeout(state.waitingHintTimer);
      clearTimeout(state.autoNextTimer);
      clearMessagesFromDOM();
      setChatActive(true);

      dom.partnerAvatar.textContent = (partnerCountry && partnerCountry.flag) || '🌍';
      const countryName = (partnerCountry && partnerCountry.name) || 'الوطن العربي';
      dom.partnerTitle.textContent = `غريب من ${countryName}`;

      if (commonTags && commonTags.length > 0) {
        dom.partnerSub.textContent = `✨ اهتمام مشترك: ${commonTags.map((t) => `#${t}`).join(' ')}`;
      } else {
        dom.partnerSub.textContent = 'متصل الآن • المحادثة لحظية وبلا تخزين';
      }

      if (mode && mode.label) {
        dom.modeBadge.textContent = `${mode.icon} ${mode.label}`;
        dom.modeBadge.classList.remove('hidden');
      }

      if (strictPrivacy) {
        dom.shieldBadge.classList.remove('hidden');
      } else {
        dom.shieldBadge.classList.add('hidden');
      }

      addSystemMessage(`🎉 تم ربطك مع شخص من (${countryName}). ابدأ بالتحية أو جرّب إحدى الألعاب بالأعلى!`, 'success');
      if (wasRelaxed) {
        addSystemMessage('🌐 تم توسيع نطاق البحث تلقائياً لربطك بشكل أسرع.');
      }

      if (window.ChatAudio) window.ChatAudio.playMatch();
    });

    socket.on('receive_message', ({ text, sentAt, time }) => {
      dom.typingIndicator.classList.add('hidden');
      addMessageBubble(text, 'partner', sentAt ? formatLocalTime(sentAt) : time || formatLocalTime());
      if (window.ChatAudio) window.ChatAudio.playMessage();
    });

    socket.on('partner_typing', (isTyping) => {
      if (isTyping && state.isConnectedToPartner) {
        dom.typingIndicator.classList.remove('hidden');
      } else {
        dom.typingIndicator.classList.add('hidden');
      }
    });

    socket.on('partner_disconnected', ({ reason } = {}) => {
      setChatActive(false);
      dom.partnerAvatar.textContent = '🔄';
      dom.partnerTitle.textContent = 'غادر الطرف الآخر — انتقال تلقائي...';
      dom.partnerSub.textContent = 'جاري البحث تلقائياً عن شريك جديد خلال لحظة';
      addSystemMessage(`⚠️ ${reason || 'غادر الطرف الآخر المحادثة.'} جاري الانتقال تلقائياً لشخص جديد...`, 'warn');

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
      } else {
        showToast(text);
      }
    });

    socket.on('game_event', (payload) => gamesUI.handleEvent(payload));
    socket.on('game_update', (payload) => gamesUI.handleUpdate(payload));
  }

  // --- تحميل الإعدادات من الخادم والبدء الآمن ---
  async function loadConfigAndConnect() {
    try {
      const base = socketUrl || '';
      const res = await fetch(`${base}/api/config`, { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();

      if (Array.isArray(cfg.countries)) {
        dom.countrySelect.replaceChildren();
        cfg.countries.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.code;
          opt.textContent = `${c.flag} ${c.name}`;
          dom.countrySelect.appendChild(opt);
        });
        if (cfg.detectedCountry && cfg.detectedCountry.code) {
          dom.countrySelect.value = cfg.detectedCountry.code;
        }
      }

      if (cfg.maxMessageLength) {
        dom.messageInput.maxLength = cfg.maxMessageLength;
      }

      if (typeof cfg.piiShieldDefaultEnabled === 'boolean') {
        dom.strictPrivacyToggle.checked = cfg.piiShieldDefaultEnabled;
      }
      if (typeof cfg.publicRoomEnabled === 'boolean') {
        state.publicRoomEnabled = cfg.publicRoomEnabled;
      }
      if (typeof cfg.publicRoomCount === 'number' && dom.landingPublicCount) {
        dom.landingPublicCount.textContent = String(cfg.publicRoomCount);
      }

      if (cfg.maintenanceMode) {
        state.maintenanceMode = true;
        state.maintenanceMessage = cfg.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.';
        showToast(`🚧 ${state.maintenanceMessage}`, 5500);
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

  // --- ربط أحداث الواجهة ---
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
      showToast(nowOn ? 'تم تفعيل المؤثرات الصوتية 🔊' : 'تم كتم الصوت 🔇');
    }
  });

  dom.brandHomeBtn.addEventListener('click', panicExitToHome);
  dom.brandHomeBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') panicExitToHome();
  });

  if (dom.securityModalBtn && dom.securityModal && dom.closeSecurityModalBtn) {
    dom.securityModalBtn.addEventListener('click', () => {
      dom.securityModal.classList.remove('hidden');
    });
    dom.closeSecurityModalBtn.addEventListener('click', () => {
      dom.securityModal.classList.add('hidden');
    });
    dom.securityModal.addEventListener('click', (e) => {
      if (e.target === dom.securityModal) dom.securityModal.classList.add('hidden');
    });
  }

  dom.modeGrid.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.modeGrid.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.selectedMode = btn.dataset.mode || 'general';
    });
  });

  dom.addTagBtn.addEventListener('click', () => addTag(dom.tagInput.value));
  dom.tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag(dom.tagInput.value);
    }
  });
  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => addTag(chip.dataset.tag));
  });

  dom.startChatBtn.addEventListener('click', () => {
    if (!socket) {
      showToast('جاري تجهيز الاتصال الآمن، حاول بعد لحظة...');
      return;
    }
    if (state.maintenanceMode) {
      showToast(`🚧 ${state.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.'}`);
      return;
    }
    if (dom.tagInput.value.trim()) {
      addTag(dom.tagInput.value);
    }
    if (state.turnstileSiteKey && !state.turnstileVerified) {
      showToast('يرجى إكمال التحقق الأمني (Cloudflare Turnstile) أولاً.');
      return;
    }

    const scopeVal = dom.matchScopeSelect.value;
    const matchScope = scopeVal === 'all' ? 'all' : 'same_country';
    const lockCountry = scopeVal === 'same_country_locked';

    clearMessagesFromDOM();
    dom.landingView.classList.add('hidden');
    dom.chatView.classList.remove('hidden');
    state.inChatView = true;
    setChatActive(false);

    socket.emit('start_search', {
      country: dom.countrySelect.value,
      matchScope,
      lockCountry,
      mode: state.selectedMode,
      tags: state.tags,
      strictPrivacy: dom.strictPrivacyToggle.checked
    });
  });

  // دخول الغرفة الجماعية العامة
  if (dom.joinPublicRoomBtn) {
    dom.joinPublicRoomBtn.addEventListener('click', () => {
      if (!socket) {
        showToast('جاري تجهيز الاتصال الآمن، حاول بعد لحظة...');
        return;
      }
      if (state.maintenanceMode) {
        showToast(`🚧 ${state.maintenanceMessage || 'المنصة في وضع الصيانة مؤقتاً.'}`);
        return;
      }
      if (!state.publicRoomEnabled) {
        showToast('الغرفة الجماعية مغلقة مؤقتاً من قِبل الإدارة.');
        return;
      }
      if (state.turnstileSiteKey && !state.turnstileVerified) {
        showToast('يرجى إكمال التحقق الأمني أولاً.');
        return;
      }

      socket.emit(
        'join_public_room',
        {
          country: dom.countrySelect.value,
          nickname: dom.publicNicknameInput ? dom.publicNicknameInput.value : ''
        },
        (res) => {
          if (!res || !res.ok) {
            showToast((res && res.error) || 'تعذر دخول الغرفة الجماعية.');
            return;
          }
          state.myPublicSessionId = res.mySessionId;
          state.inPublicRoom = true;
          state.inChatView = false;
          dom.landingView.classList.add('hidden');
          dom.chatView.classList.add('hidden');
          dom.publicRoomView.classList.remove('hidden');
          dom.publicMessagesContainer.replaceChildren();
          if (dom.publicRoomCount) dom.publicRoomCount.textContent = String(res.count || 1);

          addPublicSystemMessage(`🌐 أهلاً بك (${res.nickname}) في الديوانية العربية العامة! التزم بالاحترام.`, 'success');
          (res.history || []).forEach((m) => appendPublicMessage(m));
          dom.publicMessageInput.focus();
          if (window.ChatAudio) window.ChatAudio.playMatch();
        }
      );
    });
  }

  if (dom.leavePublicRoomBtn) {
    dom.leavePublicRoomBtn.addEventListener('click', panicExitToHome);
  }

  if (dom.switchToRandomBtn) {
    dom.switchToRandomBtn.addEventListener('click', () => {
      if (socket) socket.emit('leave_public_room');
      state.inPublicRoom = false;
      dom.publicRoomView.classList.add('hidden');
      dom.startChatBtn.click();
    });
  }

  if (dom.publicChatForm) {
    dom.publicChatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = dom.publicMessageInput.value.trim();
      if (!raw || !state.inPublicRoom || !socket) return;
      dom.publicMessageInput.value = '';
      socket.emit('public_send_message', raw, (ack) => {
        if (ack && !ack.ok) {
          addPublicSystemMessage(ack.error || 'تعذر إرسال الرسالة.', 'warn');
        } else if (ack && ack.warning) {
          addPublicSystemMessage(ack.warning, 'warn');
        }
      });
    });
  }

  dom.panicExitBtn.addEventListener('click', panicExitToHome);

  dom.skipBtn.addEventListener('click', () => {
    if (!socket) return;
    clearTimeout(state.autoNextTimer);
    clearMessagesFromDOM();
    setChatActive(false);
    socket.emit('skip');
  });

  function closeReportModal() {
    dom.reportModal.classList.add('hidden');
  }
  dom.reportBtn.addEventListener('click', () => {
    if (!state.isConnectedToPartner) return;
    dom.reportModal.classList.remove('hidden');
  });
  dom.cancelReportBtn.addEventListener('click', closeReportModal);
  dom.dismissReportBtn.addEventListener('click', closeReportModal);
  dom.reportModal.addEventListener('click', (e) => {
    if (e.target === dom.reportModal) closeReportModal();
  });
  dom.confirmReportBtn.addEventListener('click', () => {
    closeReportModal();
    if (socket) socket.emit('report');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (dom.securityModal && !dom.securityModal.classList.contains('hidden')) {
      dom.securityModal.classList.add('hidden');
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

    socket.emit('send_message', raw, (ack) => {
      if (ack && ack.ok) {
        addMessageBubble(ack.cleanedText, 'me', ack.sentAt ? formatLocalTime(ack.sentAt) : ack.time || formatLocalTime());
      }
    });
  });

  dom.messageInput.addEventListener('input', () => {
    if (!state.isConnectedToPartner || !socket) return;
    socket.emit('typing', true);
    clearTimeout(state.typingTimer);
    state.typingTimer = setTimeout(() => {
      if (socket) socket.emit('typing', false);
    }, 1100);
  });

  loadConfigAndConnect();
})();
