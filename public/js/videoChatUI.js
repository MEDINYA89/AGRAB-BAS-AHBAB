/* Omegle-Style P2P WebRTC Video Chat UI (Bilingual EN/AR + Blur-to-Reveal Safety) — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function createVideoChatController({
    getSocket,
    getMatchScope,
    showToast,
    formatLocalTime,
    onEnterVideo,
    onExitVideo
  }) {
    const state = {
      inVideo: false,
      connectedToPartner: false,
      localStream: null,
      remoteStream: null,
      pc: null,
      pendingIce: [],
      remoteDescSet: false,
      isMuted: false,
      isCamOff: false,
      facingMode: 'user',
      remoteBlurred: true,
      mutualStatus: 'idle',
      autoNextTimer: null,
      ageConfirmed18: false,
      selectedVideoReason: 'nudity',
      pendingEvidenceSnapshot: null
    };

    try {
      if (sessionStorage.getItem('aghrab_video_18_ok') === '1') {
        state.ageConfirmed18 = true;
      }
    } catch {
      // ignore storage errors
    }

    const dom = {
      startVideoChatBtn: document.getElementById('startVideoChatBtn'),
      landingVideoCount: document.getElementById('landingVideoCount'),
      videoChatView: document.getElementById('videoChatView'),
      videoPartnerLabel: document.getElementById('videoPartnerLabel'),
      videoStatusBadge: document.getElementById('videoStatusBadge'),

      videoAgeGateModal: document.getElementById('videoAgeGateModal'),
      closeAgeGateBtn: document.getElementById('closeAgeGateBtn'),
      ageGateCheckbox: document.getElementById('ageGateCheckbox'),
      ageGateConfirmBtn: document.getElementById('ageGateConfirmBtn'),
      ageGateUnder18Btn: document.getElementById('ageGateUnder18Btn'),

      videoReportModal: document.getElementById('videoReportModal'),
      videoReportReasonsGrid: document.getElementById('videoReportReasonsGrid'),
      confirmVideoReportBtn: document.getElementById('confirmVideoReportBtn'),
      cancelVideoReportBtn: document.getElementById('cancelVideoReportBtn'),
      dismissVideoReportBtn: document.getElementById('dismissVideoReportBtn'),

      videoKeepInTouchBtn: document.getElementById('videoKeepInTouchBtn'),
      videoReportBtn: document.getElementById('videoReportBtn'),
      videoNextBtn: document.getElementById('videoNextBtn'),
      videoExitBtn: document.getElementById('videoExitBtn'),

      remoteVideo: document.getElementById('remoteVideo'),
      localVideo: document.getElementById('localVideo'),
      remoteWaitingOverlay: document.getElementById('remoteWaitingOverlay'),
      remoteWaitingText: document.getElementById('remoteWaitingText'),
      remoteBlurOverlay: document.getElementById('remoteBlurOverlay'),
      revealVideoBtn: document.getElementById('revealVideoBtn'),

      videoMuteBtn: document.getElementById('videoMuteBtn'),
      videoCamBtn: document.getElementById('videoCamBtn'),
      videoFlipBtn: document.getElementById('videoFlipBtn'),
      videoBlurToggleBtn: document.getElementById('videoBlurToggleBtn'),

      videoChatLog: document.getElementById('videoChatLog'),
      videoChatForm: document.getElementById('videoChatForm'),
      videoChatInput: document.getElementById('videoChatInput')
    };

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }
    function isAr() {
      return window.I18n && window.I18n.isArabic();
    }

    function appendChatLine(text, sender, sentAt) {
      const row = document.createElement('div');
      row.className = `msg-row ${sender}`;
      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      bubble.textContent = text;
      const timeEl = document.createElement('span');
      timeEl.className = 'msg-time';
      timeEl.textContent = formatLocalTime(sentAt);
      row.appendChild(bubble);
      row.appendChild(timeEl);
      dom.videoChatLog.appendChild(row);
      dom.videoChatLog.scrollTop = dom.videoChatLog.scrollHeight;
    }

    function appendSysLine(text, variant = '') {
      const pill = document.createElement('div');
      pill.className = variant ? `sys-pill ${variant}` : 'sys-pill';
      pill.textContent = text;
      dom.videoChatLog.appendChild(pill);
      dom.videoChatLog.scrollTop = dom.videoChatLog.scrollHeight;
    }

    function setRemoteBlur(blurred) {
      state.remoteBlurred = Boolean(blurred);
      if (dom.remoteVideo) dom.remoteVideo.classList.toggle('is-blurred', state.remoteBlurred);
      if (dom.remoteBlurOverlay) {
        dom.remoteBlurOverlay.classList.toggle('hidden', !state.remoteBlurred || !state.connectedToPartner);
      }
      if (dom.videoBlurToggleBtn) {
        dom.videoBlurToggleBtn.textContent = state.remoteBlurred ? t('videoRevealShort') : t('videoBlurBtn');
        dom.videoBlurToggleBtn.classList.toggle('is-off', state.remoteBlurred);
      }
    }

    function updateMutualBtn(enabled) {
      if (!dom.videoKeepInTouchBtn) return;
      dom.videoKeepInTouchBtn.classList.remove('is-waiting', 'is-pulse', 'is-linked');
      if (!enabled) {
        dom.videoKeepInTouchBtn.disabled = true;
        dom.videoKeepInTouchBtn.textContent = t('btnKeepInTouch');
        return;
      }
      if (state.mutualStatus === 'requested') {
        dom.videoKeepInTouchBtn.disabled = true;
        dom.videoKeepInTouchBtn.classList.add('is-waiting');
        dom.videoKeepInTouchBtn.textContent = t('btnKeepInTouchWaiting');
      } else if (state.mutualStatus === 'partner_requested') {
        dom.videoKeepInTouchBtn.disabled = false;
        dom.videoKeepInTouchBtn.classList.add('is-pulse');
        dom.videoKeepInTouchBtn.textContent = t('btnKeepInTouchAccept');
      } else if (state.mutualStatus === 'linked') {
        dom.videoKeepInTouchBtn.disabled = true;
        dom.videoKeepInTouchBtn.classList.add('is-linked');
        dom.videoKeepInTouchBtn.textContent = t('btnKeepInTouchDone');
      } else {
        dom.videoKeepInTouchBtn.disabled = false;
        dom.videoKeepInTouchBtn.textContent = t('btnKeepInTouch');
      }
    }

    function closePeerConnection() {
      state.remoteDescSet = false;
      state.pendingIce = [];
      state.remoteStream = null;
      if (state.pc) {
        try {
          state.pc.onicecandidate = null;
          state.pc.ontrack = null;
          state.pc.onconnectionstatechange = null;
          state.pc.oniceconnectionstatechange = null;
          state.pc.close();
        } catch {
          // ignore
        }
        state.pc = null;
      }
      if (dom.remoteVideo) {
        dom.remoteVideo.srcObject = null;
      }
    }

    function stopLocalMedia() {
      if (state.localStream) {
        state.localStream.getTracks().forEach((tr) => tr.stop());
        state.localStream = null;
      }
      if (dom.localVideo) {
        dom.localVideo.srcObject = null;
      }
    }

    async function ensureLocalStream(facingMode = state.facingMode) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(t('videoNoCamErr'));
      }
      stopLocalMedia();
      // تدرج ذكي في طلب الكاميرا لضمان العمل على كل الهواتف والحواسيب (حتى بدون كاميرا)
      const attempts = [
        { video: { facingMode, width: { ideal: 640 }, height: { ideal: 480 } }, audio: true },
        { video: true, audio: true },
        { video: true, audio: false },
        { video: false, audio: true }
      ];
      let stream = null;
      let lastErr = null;
      for (const constraints of attempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
          if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
            break;
          }
        }
      }
      if (!stream) {
        if (lastErr && (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError')) {
          state.localStream = null;
          state.isMuted = true;
          state.isCamOff = true;
          updateMediaControlLabels();
          showToast(
            isAr() ? '📷 لم يتم العثور على كاميرا في جهازك — تم الدخول بوضع المشاهدة فقط.' : '📷 No camera detected — joined in view-only mode.',
            4500
          );
          return null;
        }
        throw lastErr || new Error(t('videoPermDeniedErr'));
      }
      state.localStream = stream;
      state.facingMode = facingMode;
      state.isMuted = stream.getAudioTracks().length === 0;
      state.isCamOff = stream.getVideoTracks().length === 0;
      if (dom.localVideo) {
        dom.localVideo.srcObject = stream;
        dom.localVideo.setAttribute('playsinline', '');
        dom.localVideo.setAttribute('webkit-playsinline', '');
        dom.localVideo.play().catch(() => {});
      }
      updateMediaControlLabels();
      return stream;
    }

    function updateMediaControlLabels() {
      if (dom.videoMuteBtn) {
        dom.videoMuteBtn.textContent = state.isMuted ? t('videoUnmute') : t('videoMute');
        dom.videoMuteBtn.classList.toggle('is-off', state.isMuted);
      }
      if (dom.videoCamBtn) {
        dom.videoCamBtn.textContent = state.isCamOff ? t('videoCamOn') : t('videoCamOff');
        dom.videoCamBtn.classList.toggle('is-off', state.isCamOff);
      }
    }

    function createPeerConnection(isInitiator) {
      closePeerConnection();
      const socket = getSocket();
      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 4
      });
      state.pc = pc;

      if (state.localStream) {
        state.localStream.getTracks().forEach((track) => {
          pc.addTrack(track, state.localStream);
        });
      } else {
        // السماح باستقبال فيديو وصوت الطرف الآخر حتى لو كان جهازك بدون كاميرا
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // ignore
        }
      }

      pc.onicecandidate = (evt) => {
        if (evt.candidate && socket) {
          socket.emit('video_signal', { type: 'ice', candidate: evt.candidate });
        }
      };

      pc.ontrack = (evt) => {
        if (!dom.remoteVideo) return;
        let stream = (evt.streams && evt.streams[0]) || state.remoteStream;
        if (!stream) {
          stream = new MediaStream();
          state.remoteStream = stream;
        }
        if (!evt.streams || !evt.streams[0]) {
          if (evt.track && !stream.getTracks().includes(evt.track)) {
            stream.addTrack(evt.track);
          }
        }
        if (dom.remoteVideo.srcObject !== stream) {
          dom.remoteVideo.srcObject = stream;
        }
        dom.remoteVideo.setAttribute('playsinline', '');
        dom.remoteVideo.setAttribute('webkit-playsinline', '');
        dom.remoteVideo.play().catch(() => {});
        dom.remoteWaitingOverlay.classList.add('hidden');
        // لا نعيد فرض التمويه إذا كان المستخدم قد ضغط «إظهار» بالفعل لهذه المكالمة
        setRemoteBlur(state.remoteBlurred);
      };

      pc.onconnectionstatechange = () => {
        if (!state.pc) return;
        const st = pc.connectionState;
        if (st === 'connected') {
          dom.videoStatusBadge.textContent = t('videoLiveBadge');
          dom.remoteWaitingOverlay.classList.add('hidden');
        } else if (st === 'failed') {
          dom.videoStatusBadge.textContent = isAr() ? '🔄 إعادة ربط...' : '🔄 Reconnecting...';
          if (typeof pc.restartIce === 'function') {
            try { pc.restartIce(); } catch {}
          }
        } else if (st === 'disconnected') {
          dom.videoStatusBadge.textContent = isAr() ? '⚠️ ضعف اتصال...' : '⚠️ Reconnecting...';
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (!state.pc) return;
        const iceSt = pc.iceConnectionState;
        if (iceSt === 'connected' || iceSt === 'completed') {
          dom.videoStatusBadge.textContent = t('videoLiveBadge');
          dom.remoteWaitingOverlay.classList.add('hidden');
        }
      };

      if (isInitiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (socket && pc.localDescription) {
              socket.emit('video_signal', { type: 'offer', sdp: pc.localDescription });
            }
          })
          .catch(() => {});
      }

      return pc;
    }

    async function handleSignal(payload) {
      const socket = getSocket();
      if (!state.inVideo || !payload) return;
      if (!state.pc) {
        createPeerConnection(false);
      }
      const pc = state.pc;
      if (!pc) return;

      try {
        if (payload.type === 'offer' && payload.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          state.remoteDescSet = true;
          for (const c of state.pendingIce) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          state.pendingIce = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (socket) socket.emit('video_signal', { type: 'answer', sdp: pc.localDescription });
        } else if (payload.type === 'answer' && payload.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          state.remoteDescSet = true;
          for (const c of state.pendingIce) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          state.pendingIce = [];
        } else if (payload.type === 'ice' && payload.candidate) {
          if (state.remoteDescSet) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
          } else {
            state.pendingIce.push(payload.candidate);
          }
        }
      } catch {
        // ignore transient WebRTC negotiation errors
      }
    }

    async function startVideoSession() {
      const socket = getSocket();
      if (!socket) {
        showToast(isAr() ? 'جاري تجهيز الاتصال...' : 'Connecting...');
        return;
      }

      try {
        await ensureLocalStream('user');
      } catch {
        showToast(t('videoPermDeniedErr'), 5000);
        return;
      }

      state.inVideo = true;
      state.connectedToPartner = false;
      state.mutualStatus = 'idle';
      clearTimeout(state.autoNextTimer);
      dom.videoChatLog.replaceChildren();
      dom.videoChatInput.disabled = true;
      dom.videoReportBtn.disabled = true;
      updateMutualBtn(false);
      setRemoteBlur(true);

      if (onEnterVideo) onEnterVideo();
      dom.videoChatView.classList.remove('hidden');
      dom.remoteWaitingOverlay.classList.remove('hidden');
      dom.remoteWaitingText.textContent = t('videoSearching');
      dom.videoPartnerLabel.textContent = t('videoSearching');
      dom.videoStatusBadge.textContent = '🔍 ...';

      const scope = getMatchScope ? getMatchScope() : { matchScope: 'all', lockCountry: false };
      const emitSearch = () => {
        if (!state.inVideo) return;
        socket.emit('video_start_search', { ...scope, ageConfirmed18: true }, (res) => {
          if (res && !res.ok) {
            showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr, 4500);
            leaveVideoSession(true);
          }
        });
      };

      if (socket.connected) {
        emitSearch();
      } else {
        dom.remoteWaitingText.textContent = isAr() ? '🔄 جاري الاتصال بالخادم...' : '🔄 Connecting to server...';
        socket.connect();
        socket.once('connect', emitSearch);
      }
    }

    function openAgeGateOrStart() {
      try {
        if (sessionStorage.getItem('aghrab_under18_blocked') === '1') {
          showToast(t('ageGateUnder18Msg'), 5000);
          return;
        }
      } catch {
        // ignore
      }
      if (state.ageConfirmed18) {
        startVideoSession();
        return;
      }
      if (dom.videoAgeGateModal) {
        if (dom.ageGateCheckbox) dom.ageGateCheckbox.checked = false;
        if (dom.ageGateConfirmBtn) dom.ageGateConfirmBtn.disabled = true;
        dom.videoAgeGateModal.classList.remove('hidden');
      } else {
        startVideoSession();
      }
    }

    function setVideoReportReason(reason) {
      state.selectedVideoReason = reason || 'nudity';
      if (!dom.videoReportReasonsGrid) return;
      dom.videoReportReasonsGrid.querySelectorAll('[data-vreason]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.vreason === state.selectedVideoReason);
      });
    }

    function captureReportEvidenceFrame() {
      try {
        const vid = dom.remoteVideo;
        if (!vid || !vid.videoWidth || !vid.videoHeight) return null;
        const maxW = 420;
        const scale = Math.min(1, maxW / vid.videoWidth);
        const w = Math.max(120, Math.round(vid.videoWidth * scale));
        const h = Math.max(90, Math.round(vid.videoHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(vid, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        return dataUrl && dataUrl.length <= 210000 ? dataUrl : null;
      } catch {
        return null;
      }
    }

    function openVideoReportModal() {
      if (!state.connectedToPartner) return;
      // التقاط لقطة إثبات واحدة فقط لحظة فتح نافذة البلاغ (مُعلَن عنها في شروط +18) قبل التمويه الفوري
      state.pendingEvidenceSnapshot = captureReportEvidenceFrame();
      // تمويه فوري لكاميرا المخالف لحظة الضغط على إبلاغ لحماية عين المستخدم
      setRemoteBlur(true);
      setVideoReportReason('nudity');
      if (dom.videoReportModal) dom.videoReportModal.classList.remove('hidden');
    }

    function closeVideoReportModal() {
      state.pendingEvidenceSnapshot = null;
      if (dom.videoReportModal) dom.videoReportModal.classList.add('hidden');
    }

    function leaveVideoSession(skipEmit = false) {
      clearTimeout(state.autoNextTimer);
      const socket = getSocket();
      if (state.inVideo && socket && !skipEmit) {
        socket.emit('video_leave');
      }
      state.inVideo = false;
      state.connectedToPartner = false;
      state.mutualStatus = 'idle';
      closePeerConnection();
      stopLocalMedia();
      dom.videoChatView.classList.add('hidden');
      if (onExitVideo) onExitVideo();
    }

    function wireSocketEvents(socket) {
      socket.on('video_waiting', () => {
        if (!state.inVideo) return;
        closePeerConnection();
        state.connectedToPartner = false;
        state.mutualStatus = 'idle';
        dom.videoChatInput.disabled = true;
        dom.videoReportBtn.disabled = true;
        updateMutualBtn(false);
        dom.remoteWaitingOverlay.classList.remove('hidden');
        dom.remoteBlurOverlay.classList.add('hidden');
        dom.remoteWaitingText.textContent = t('videoSearching');
        dom.videoPartnerLabel.textContent = t('videoSearching');
        dom.videoStatusBadge.textContent = '🔍 ...';
      });

      socket.on('video_matched', ({ isInitiator, partnerCountry }) => {
        if (!state.inVideo) return;
        clearTimeout(state.autoNextTimer);
        state.connectedToPartner = true;
        state.mutualStatus = 'idle';
        dom.videoChatLog.replaceChildren();
        dom.videoChatInput.disabled = false;
        dom.videoReportBtn.disabled = false;
        updateMutualBtn(true);

        const flag = (partnerCountry && partnerCountry.flag) || '🌍';
        const cName = window.I18n ? window.I18n.countryName(partnerCountry) : 'Worldwide';
        dom.videoPartnerLabel.textContent = `${flag} ${t('strangerFrom', { country: cName })}`;
        dom.videoStatusBadge.textContent = t('videoConnecting');
        dom.remoteWaitingOverlay.classList.remove('hidden');
        dom.remoteWaitingText.textContent = t('videoConnecting');
        setRemoteBlur(true); // يبدأ كل غريب جديد مموّهاً تلقائياً لحمايتك
        appendSysLine(t('videoConnected', { country: cName }), 'success');

        createPeerConnection(Boolean(isInitiator));
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });

      socket.on('video_signal', handleSignal);

      socket.on('video_chat_receive', ({ text, sentAt }) => {
        if (!state.inVideo || !text) return;
        appendChatLine(text, 'partner', sentAt);
        if (window.ChatAudio) window.ChatAudio.playMessage();
      });

      socket.on('video_partner_left', () => {
        if (!state.inVideo) return;
        closePeerConnection();
        state.connectedToPartner = false;
        state.mutualStatus = 'idle';
        dom.videoChatInput.disabled = true;
        dom.videoReportBtn.disabled = true;
        updateMutualBtn(false);
        dom.remoteBlurOverlay.classList.add('hidden');
        dom.remoteWaitingOverlay.classList.remove('hidden');
        dom.remoteWaitingText.textContent = t('videoPartnerLeft');
        appendSysLine(t('videoPartnerLeft'), 'warn');

        clearTimeout(state.autoNextTimer);
        state.autoNextTimer = setTimeout(() => {
          if (state.inVideo && !state.connectedToPartner && socket) {
            socket.emit('video_skip');
          }
        }, 1400);
      });

      socket.on('video_mutual_partner_requested', () => {
        if (!state.inVideo) return;
        state.mutualStatus = 'partner_requested';
        updateMutualBtn(true);
        appendSysLine(t('partnerWantsConnect'), 'success');
        showToast(t('partnerWantsConnect'), 5000);
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });

      socket.on('mutual_friend_linked', () => {
        if (state.inVideo) {
          state.mutualStatus = 'linked';
          updateMutualBtn(true);
        }
      });
    }

    function updateVideoCount(n) {
      if (dom.landingVideoCount && typeof n === 'number') {
        dom.landingVideoCount.textContent = String(Math.max(0, n));
      }
    }

    // --- DOM Event Bindings ---
    if (dom.startVideoChatBtn) {
      dom.startVideoChatBtn.addEventListener('click', openAgeGateOrStart);
    }
    if (dom.ageGateCheckbox && dom.ageGateConfirmBtn) {
      dom.ageGateCheckbox.addEventListener('change', () => {
        dom.ageGateConfirmBtn.disabled = !dom.ageGateCheckbox.checked;
      });
    }
    if (dom.ageGateConfirmBtn) {
      dom.ageGateConfirmBtn.addEventListener('click', () => {
        if (dom.ageGateCheckbox && !dom.ageGateCheckbox.checked) return;
        state.ageConfirmed18 = true;
        try {
          sessionStorage.setItem('aghrab_video_18_ok', '1');
        } catch {
          // ignore
        }
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
        startVideoSession();
      });
    }
    if (dom.ageGateUnder18Btn) {
      dom.ageGateUnder18Btn.addEventListener('click', () => {
        state.ageConfirmed18 = false;
        try {
          sessionStorage.setItem('aghrab_under18_blocked', '1');
          sessionStorage.removeItem('aghrab_video_18_ok');
        } catch {
          // ignore
        }
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
        showToast(t('ageGateUnder18Msg'), 5500);
      });
    }
    if (dom.closeAgeGateBtn) {
      dom.closeAgeGateBtn.addEventListener('click', () => {
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
      });
    }
    if (dom.videoAgeGateModal) {
      dom.videoAgeGateModal.addEventListener('click', (e) => {
        if (e.target === dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
      });
    }
    if (dom.videoExitBtn) {
      dom.videoExitBtn.addEventListener('click', () => leaveVideoSession(false));
    }
    if (dom.videoNextBtn) {
      dom.videoNextBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || !state.inVideo) return;
        clearTimeout(state.autoNextTimer);
        closePeerConnection();
        state.connectedToPartner = false;
        dom.remoteWaitingOverlay.classList.remove('hidden');
        dom.remoteWaitingText.textContent = t('videoSearching');
        socket.emit('video_skip');
      });
    }
    if (dom.videoReportBtn) {
      dom.videoReportBtn.addEventListener('click', openVideoReportModal);
    }
    if (dom.videoReportReasonsGrid) {
      dom.videoReportReasonsGrid.querySelectorAll('[data-vreason]').forEach((btn) => {
        btn.addEventListener('click', () => setVideoReportReason(btn.dataset.vreason));
      });
    }
    if (dom.cancelVideoReportBtn) dom.cancelVideoReportBtn.addEventListener('click', closeVideoReportModal);
    if (dom.dismissVideoReportBtn) dom.dismissVideoReportBtn.addEventListener('click', closeVideoReportModal);
    if (dom.videoReportModal) {
      dom.videoReportModal.addEventListener('click', (e) => {
        if (e.target === dom.videoReportModal) closeVideoReportModal();
      });
    }
    if (dom.confirmVideoReportBtn) {
      dom.confirmVideoReportBtn.addEventListener('click', () => {
        const socket = getSocket();
        const reason = state.selectedVideoReason || 'nudity';
        const evidenceSnapshot = state.pendingEvidenceSnapshot || null;
        closeVideoReportModal();
        if (!socket || !state.connectedToPartner) return;
        socket.emit('video_report', { reason, evidenceSnapshot }, (res) => {
          const hrs = res && res.bannedMinutes ? Math.max(1, Math.round(res.bannedMinutes / 60)) : 24;
          showToast(
            isAr()
              ? `🚫 تم الإبلاغ وحظر المخالف فوراً من المنصة بالكامل (${hrs} ساعة) والانتقال للتالي.`
              : `🚫 Violator reported & immediately banned platform-wide (${hrs}h). Matching next...`,
            5500
          );
        });
      });
    }
    if (dom.videoKeepInTouchBtn) {
      dom.videoKeepInTouchBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || dom.videoKeepInTouchBtn.disabled) return;
        socket.emit('video_mutual_connect', (res) => {
          if (res && res.ok && res.status === 'waiting_partner') {
            state.mutualStatus = 'requested';
            updateMutualBtn(true);
            appendSysLine(t('youRequestedConnect'), 'success');
          }
        });
      });
    }

    if (dom.revealVideoBtn) {
      dom.revealVideoBtn.addEventListener('click', () => setRemoteBlur(false));
    }
    if (dom.videoBlurToggleBtn) {
      dom.videoBlurToggleBtn.addEventListener('click', () => {
        setRemoteBlur(!state.remoteBlurred);
        if (!state.connectedToPartner) {
          showToast(
            state.remoteBlurred
              ? (isAr() ? '🙈 التمويه التلقائي مفعّل لحمايتك عند ظهور الشريك.' : '🙈 Auto-blur shield is ON.')
              : (isAr() ? '👁️ تم إيقاف التمويه — سيظهر الفيديو مباشرة عند الربط.' : '👁️ Blur shield OFF — video will show directly.'),
            2500
          );
        }
      });
    }

    if (dom.videoMuteBtn) {
      dom.videoMuteBtn.addEventListener('click', () => {
        if (!state.localStream) return;
        state.isMuted = !state.isMuted;
        state.localStream.getAudioTracks().forEach((tr) => { tr.enabled = !state.isMuted; });
        updateMediaControlLabels();
      });
    }
    if (dom.videoCamBtn) {
      dom.videoCamBtn.addEventListener('click', () => {
        if (!state.localStream) return;
        state.isCamOff = !state.isCamOff;
        state.localStream.getVideoTracks().forEach((tr) => { tr.enabled = !state.isCamOff; });
        updateMediaControlLabels();
      });
    }
    if (dom.videoFlipBtn) {
      dom.videoFlipBtn.addEventListener('click', async () => {
        const nextMode = state.facingMode === 'user' ? 'environment' : 'user';
        try {
          const newStream = await ensureLocalStream(nextMode);
          if (state.pc) {
            const newVidTrack = newStream.getVideoTracks()[0];
            const sender = state.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
            if (sender && newVidTrack) sender.replaceTrack(newVidTrack);
          }
        } catch {
          showToast(isAr() ? 'لا توجد كاميرا خلفية متاحة.' : 'Secondary camera not available.');
        }
      });
    }

    if (dom.videoChatForm) {
      dom.videoChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const socket = getSocket();
        const text = dom.videoChatInput.value.trim();
        if (!text || !state.connectedToPartner || !socket) return;
        dom.videoChatInput.value = '';
        socket.emit('video_chat_msg', text, (res) => {
          if (res && res.ok) appendChatLine(res.text, 'me', res.sentAt);
          else if (res) showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
        });
      });
    }

    return {
      wireSocketEvents,
      updateVideoCount,
      leaveVideoSession,
      isInVideo: () => state.inVideo
    };
  }

  window.createVideoChatController = createVideoChatController;
})();
