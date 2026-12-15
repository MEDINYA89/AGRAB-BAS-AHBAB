/* Full In-Chat 1-on-1 WebRTC P2P Voice & Video Calls (+18 Age Gate, Flip Cam, Blur Shield, Strict Report + Evidence) — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function createChatCallController({ getSocket, showToast, appendSystemMessage, onVideoReportDone }) {
    const dom = {
      voiceBtn: document.getElementById('chatVoiceCallBtn'),
      videoBtn: document.getElementById('chatVideoCallBtn'),
      incomingBar: document.getElementById('chatCallIncomingBar'),
      incomingText: document.getElementById('chatCallIncomingText'),
      acceptBtn: document.getElementById('chatCallAcceptBtn'),
      declineBtn: document.getElementById('chatCallDeclineBtn'),

      stage: document.getElementById('chatCallStage'),
      statusLabel: document.getElementById('chatCallStatusLabel'),
      timerLabel: document.getElementById('chatCallTimer'),
      videoWrap: document.getElementById('chatCallVideoWrap'),
      remoteVideo: document.getElementById('chatCallRemoteVideo'),
      localVideo: document.getElementById('chatCallLocalVideo'),
      remoteAudio: document.getElementById('chatCallRemoteAudio'),
      blurOverlay: document.getElementById('chatCallBlurOverlay'),
      revealBtn: document.getElementById('chatCallRevealBtn'),
      audioWaveBox: document.getElementById('chatCallAudioWave'),

      muteBtn: document.getElementById('chatCallMuteBtn'),
      camBtn: document.getElementById('chatCallCamBtn'),
      flipBtn: document.getElementById('chatCallFlipBtn'),
      blurToggleBtn: document.getElementById('chatCallBlurToggleBtn'),
      reportBtn: document.getElementById('chatCallReportBtn'),
      hangupBtn: document.getElementById('chatCallHangupBtn'),

      // 18+ Age Gate Modal
      videoAgeGateModal: document.getElementById('videoAgeGateModal'),
      closeAgeGateBtn: document.getElementById('closeAgeGateBtn'),
      ageGateCheckbox: document.getElementById('ageGateCheckbox'),
      ageGateConfirmBtn: document.getElementById('ageGateConfirmBtn'),
      ageGateUnder18Btn: document.getElementById('ageGateUnder18Btn'),

      // Strict Video Violation Report Modal
      videoReportModal: document.getElementById('videoReportModal'),
      videoReportReasonsGrid: document.getElementById('videoReportReasonsGrid'),
      confirmVideoReportBtn: document.getElementById('confirmVideoReportBtn'),
      cancelVideoReportBtn: document.getElementById('cancelVideoReportBtn'),
      dismissVideoReportBtn: document.getElementById('dismissVideoReportBtn')
    };

    const state = {
      matched: false,
      callStatus: 'idle', // idle | calling | incoming | active
      callKind: 'audio', // audio | video
      isInitiator: false,
      localStream: null,
      remoteStream: null,
      pc: null,
      pendingIce: [],
      muted: false,
      camOff: false,
      facingMode: 'user',
      remoteBlurred: true,
      timerSec: 0,
      timerInterval: null,
      ageConfirmed18: false,
      pendingAfterAgeGate: null, // 'initiate' | 'accept'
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

    function isAr() {
      return window.I18n ? window.I18n.isArabic() : true;
    }

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }

    function formatTimer(sec) {
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      return `${m}:${s}`;
    }

    function stopTimer() {
      if (state.timerInterval) {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
      }
      state.timerSec = 0;
      if (dom.timerLabel) dom.timerLabel.textContent = '00:00';
    }

    function startTimer() {
      stopTimer();
      state.timerInterval = setInterval(() => {
        state.timerSec += 1;
        if (dom.timerLabel) dom.timerLabel.textContent = formatTimer(state.timerSec);
      }, 1000);
    }

    function updateButtonsUI() {
      const busy = state.callStatus !== 'idle';
      const isVid = state.callKind === 'video';
      if (dom.voiceBtn) {
        dom.voiceBtn.disabled = !state.matched || (busy && state.callKind !== 'audio');
        dom.voiceBtn.classList.toggle('is-in-call', busy && state.callKind === 'audio');
      }
      if (dom.videoBtn) {
        dom.videoBtn.disabled = !state.matched || (busy && !isVid);
        dom.videoBtn.classList.toggle('is-in-call', busy && isVid);
      }
      if (dom.muteBtn) {
        dom.muteBtn.textContent = state.muted ? t('videoUnmute') : t('videoMute');
        dom.muteBtn.classList.toggle('is-active-off', state.muted);
      }
      if (dom.camBtn) {
        dom.camBtn.classList.toggle('hidden', !isVid);
        dom.camBtn.textContent = state.camOff ? t('videoCamOn') : t('videoCamOff');
        dom.camBtn.classList.toggle('is-active-off', state.camOff);
      }
      if (dom.flipBtn) {
        dom.flipBtn.classList.toggle('hidden', !isVid);
      }
      if (dom.blurToggleBtn) {
        dom.blurToggleBtn.classList.toggle('hidden', !isVid);
        dom.blurToggleBtn.textContent = state.remoteBlurred ? t('videoRevealShort') : t('videoBlurBtn');
      }
      if (dom.reportBtn) {
        dom.reportBtn.classList.toggle('hidden', !(isVid && state.callStatus === 'active'));
      }
    }

    function applyRemoteBlur(blurred) {
      state.remoteBlurred = Boolean(blurred);
      if (dom.remoteVideo) dom.remoteVideo.classList.toggle('is-blurred', state.remoteBlurred);
      if (dom.blurOverlay) {
        dom.blurOverlay.classList.toggle('hidden', state.callKind !== 'video' || !state.remoteBlurred);
      }
      updateButtonsUI();
    }

    function captureDisclosedEvidenceFrame() {
      try {
        const vid = dom.remoteVideo;
        if (!vid || vid.readyState < 2 || !vid.videoWidth || !vid.videoHeight) return null;
        const maxW = 420;
        const scale = Math.min(1, maxW / vid.videoWidth);
        const w = Math.max(120, Math.round(vid.videoWidth * scale));
        const h = Math.max(90, Math.round(vid.videoHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(vid, 0, 0, w, h);
        const jpeg = canvas.toDataURL('image/jpeg', 0.68);
        return jpeg.length <= 210000 ? jpeg : null;
      } catch {
        return null;
      }
    }

    function stopMediaAndPeer() {
      stopTimer();
      state.pendingIce = [];
      state.pendingEvidenceSnapshot = null;
      if (state.pc) {
        try {
          state.pc.onicecandidate = null;
          state.pc.ontrack = null;
          state.pc.onconnectionstatechange = null;
          state.pc.close();
        } catch {
          // ignore
        }
        state.pc = null;
      }
      if (state.localStream) {
        state.localStream.getTracks().forEach((tr) => {
          try { tr.stop(); } catch {}
        });
        state.localStream = null;
      }
      state.remoteStream = null;
      if (dom.localVideo) dom.localVideo.srcObject = null;
      if (dom.remoteVideo) dom.remoteVideo.srcObject = null;
      if (dom.remoteAudio) dom.remoteAudio.srcObject = null;
    }

    function resetCall(notifyRemote = false) {
      const wasActive = state.callStatus !== 'idle';
      if (notifyRemote && wasActive) {
        const socket = getSocket();
        if (socket && socket.connected) {
          socket.emit('chat_call_end');
        }
      }
      stopMediaAndPeer();
      state.callStatus = 'idle';
      state.isInitiator = false;
      state.muted = false;
      state.camOff = false;
      state.remoteBlurred = true;
      state.pendingAfterAgeGate = null;
      if (dom.incomingBar) dom.incomingBar.classList.add('hidden');
      if (dom.stage) dom.stage.classList.add('hidden');
      if (dom.videoReportModal) dom.videoReportModal.classList.add('hidden');
      updateButtonsUI();
    }

    function setMatched(isMatched) {
      state.matched = Boolean(isMatched);
      if (!state.matched) {
        resetCall(false);
      } else {
        updateButtonsUI();
      }
    }

    async function acquireLocalMedia(kind) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error(t('videoNoCamErr'));
      }
      if (kind === 'audio') {
        return navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
      }
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: state.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
      } catch {
        try {
          return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          showToast(
            isAr() ? '📷 لم تُكتشف كاميرا — تم الدخول بالصوت فقط مع استقبال فيديو الشريك.' : '📷 No camera detected — joined with mic only (view-only video).',
            4000
          );
          return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
      }
    }

    async function flipCamera() {
      if (state.callKind !== 'video' || !state.localStream || !state.pc) return;
      state.facingMode = state.facingMode === 'user' ? 'environment' : 'user';
      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: state.facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        const newTrack = newStream.getVideoTracks()[0];
        if (!newTrack) return;
        const oldTrack = state.localStream.getVideoTracks()[0];
        const sender = state.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
        if (oldTrack) {
          state.localStream.removeTrack(oldTrack);
          oldTrack.stop();
        }
        state.localStream.addTrack(newTrack);
        newTrack.enabled = !state.camOff;
        if (dom.localVideo) {
          dom.localVideo.srcObject = state.localStream;
          dom.localVideo.play().catch(() => {});
        }
      } catch {
        showToast(isAr() ? 'تعذر تبديل الكاميرا على هذا الجهاز.' : 'Could not switch camera on this device.');
      }
    }

    function showStageUI(kind, statusText) {
      if (dom.incomingBar) dom.incomingBar.classList.add('hidden');
      if (dom.stage) dom.stage.classList.remove('hidden');
      if (dom.statusLabel) dom.statusLabel.textContent = statusText;
      if (dom.videoWrap) dom.videoWrap.classList.toggle('hidden', kind !== 'video');
      if (dom.audioWaveBox) dom.audioWaveBox.classList.toggle('hidden', kind !== 'audio');
      applyRemoteBlur(kind === 'video');
      updateButtonsUI();
    }

    async function startPeerConnection(kind, initiator) {
      const socket = getSocket();
      if (!socket || !socket.connected) return;

      state.callStatus = 'active';
      state.callKind = kind;
      state.isInitiator = initiator;
      showStageUI(
        kind,
        kind === 'video'
          ? (isAr() ? '📹 جاري ربط مكالمة الفيديو المباشرة...' : '📹 Connecting P2P video call...')
          : (isAr() ? '📞 جاري ربط المكالمة الصوتية المباشرة...' : '📞 Connecting P2P voice call...')
      );

      if (!state.localStream) {
        try {
          state.localStream = await acquireLocalMedia(kind);
        } catch (err) {
          showToast((err && err.message) || t('callMicPermErr'), 4500);
          resetCall(true);
          return;
        }
      }

      if (kind === 'video' && dom.localVideo) {
        dom.localVideo.srcObject = state.localStream;
        dom.localVideo.play().catch(() => {});
      }

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 4
      });
      state.pc = pc;
      state.remoteStream = new MediaStream();

      state.localStream.getTracks().forEach((tr) => pc.addTrack(tr, state.localStream));

      if (kind === 'video' && !state.localStream.getVideoTracks().length) {
        try { pc.addTransceiver('video', { direction: 'recvonly' }); } catch {}
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && socket.connected) {
          socket.emit('chat_call_signal', { data: { type: 'ice', candidate: ev.candidate } });
        }
      };

      pc.ontrack = (ev) => {
        if (ev.streams && ev.streams[0]) {
          state.remoteStream = ev.streams[0];
        } else if (ev.track) {
          state.remoteStream.addTrack(ev.track);
        }
        if (state.callKind === 'video' && dom.remoteVideo) {
          dom.remoteVideo.srcObject = state.remoteStream;
          dom.remoteVideo.play().catch(() => {});
        } else if (dom.remoteAudio) {
          dom.remoteAudio.srcObject = state.remoteStream;
          dom.remoteAudio.play().catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (!state.pc) return;
        const st = state.pc.connectionState;
        if (st === 'connected') {
          if (dom.statusLabel) {
            dom.statusLabel.textContent =
              state.callKind === 'video'
                ? (isAr() ? '🟢 مكالمة فيديو مباشرة (P2P • +18)' : '🟢 Live Video Call (P2P • 18+)')
                : (isAr() ? '🟢 مكالمة صوتية مباشرة (P2P)' : '🟢 Live Voice Call (P2P)');
          }
          if (!state.timerInterval) startTimer();
        } else if (st === 'failed' || st === 'closed') {
          resetCall(false);
        }
      };

      if (initiator) {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: kind === 'video'
          });
          await pc.setLocalDescription(offer);
          socket.emit('chat_call_signal', { data: { type: 'sdp', sdp: pc.localDescription } });
        } catch {
          showToast(isAr() ? 'تعذر بدء الاتصال.' : 'Failed to start P2P call.');
          resetCall(true);
        }
      }
    }

    async function handleIncomingSignal(data) {
      if (!data || !state.pc) return;
      const socket = getSocket();
      try {
        if (data.type === 'sdp' && data.sdp) {
          const desc = new RTCSessionDescription(data.sdp);
          await state.pc.setRemoteDescription(desc);
          for (const cand of state.pendingIce) {
            try { await state.pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
          }
          state.pendingIce = [];
          if (desc.type === 'offer') {
            const answer = await state.pc.createAnswer();
            await state.pc.setLocalDescription(answer);
            if (socket && socket.connected) {
              socket.emit('chat_call_signal', { data: { type: 'sdp', sdp: state.pc.localDescription } });
            }
          }
        } else if (data.type === 'ice' && data.candidate) {
          if (state.pc.remoteDescription && state.pc.remoteDescription.type) {
            await state.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } else {
            state.pendingIce.push(data.candidate);
          }
        }
      } catch {
        // ignore transient signaling races
      }
    }

    function openAgeGateFor(action) {
      state.pendingAfterAgeGate = action;
      if (dom.ageGateCheckbox) dom.ageGateCheckbox.checked = false;
      if (dom.ageGateConfirmBtn) dom.ageGateConfirmBtn.disabled = true;
      if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.remove('hidden');
    }

    async function initiateCall(kind) {
      if (!state.matched) return;
      if (state.callStatus !== 'idle') {
        resetCall(true);
        return;
      }
      if (kind === 'video' && !state.ageConfirmed18) {
        openAgeGateFor('initiate');
        return;
      }
      const socket = getSocket();
      if (!socket || !socket.connected) return;

      try {
        state.localStream = await acquireLocalMedia(kind);
      } catch (err) {
        showToast((err && err.message) || t('callMicPermErr'), 4500);
        return;
      }

      state.callKind = kind;
      state.callStatus = 'calling';
      showStageUI(
        kind,
        kind === 'video'
          ? (isAr() ? '📹 جاري الاتصال بالفيديو — بانتظار قبول الغريب...' : '📹 Calling with video — waiting for partner...')
          : (isAr() ? '📞 جاري الاتصال بالصوت — بانتظار قبول الغريب...' : '📞 Calling with voice — waiting for partner...')
      );
      if (kind === 'video' && dom.localVideo && state.localStream) {
        dom.localVideo.srcObject = state.localStream;
        dom.localVideo.play().catch(() => {});
      }

      socket.emit('chat_call_request', { kind, ageConfirmed18: state.ageConfirmed18 }, (res) => {
        if (!res || !res.ok) {
          showToast(isAr() ? (res && res.errorAr) || 'تعذر بدء المكالمة.' : (res && res.errorEn) || 'Call failed.');
          resetCall(false);
          return;
        }
        if (appendSystemMessage) {
          appendSystemMessage(
            kind === 'video'
              ? (isAr() ? '📹 أرسلت طلب مكالمة فيديو (+18) للطرف الآخر...' : '📹 Sent a video call (18+) request...')
              : (isAr() ? '📞 أرسلت طلب مكالمة صوتية للطرف الآخر...' : '📞 Sent a voice call request...')
          );
        }
      });
    }

    async function proceedAcceptCall() {
      if (state.callStatus !== 'incoming') return;
      const kind = state.callKind;
      if (kind === 'video' && !state.ageConfirmed18) {
        openAgeGateFor('accept');
        return;
      }
      try {
        state.localStream = await acquireLocalMedia(kind);
      } catch (err) {
        showToast((err && err.message) || t('callMicPermErr'), 4500);
        const s = getSocket();
        if (s && s.connected) s.emit('chat_call_decline');
        resetCall(false);
        return;
      }
      await startPeerConnection(kind, false);
      const socket = getSocket();
      if (socket && socket.connected) {
        socket.emit('chat_call_accept', { kind, ageConfirmed18: state.ageConfirmed18 }, (res) => {
          if (!res || !res.ok) resetCall(false);
        });
      }
    }

    function wireSocketEvents(socket) {
      socket.on('chat_call_incoming', ({ kind } = {}) => {
        if (!state.matched || state.callStatus === 'active') return;
        const callKind = kind === 'video' ? 'video' : 'audio';
        state.callKind = callKind;
        state.callStatus = 'incoming';
        if (dom.incomingText) {
          dom.incomingText.textContent =
            callKind === 'video' ? t('callIncomingVideo') : t('callIncomingVoice');
        }
        if (dom.incomingBar) dom.incomingBar.classList.remove('hidden');
        if (window.ChatAudio) window.ChatAudio.playMatch();
        updateButtonsUI();
      });

      socket.on('chat_call_accepted', ({ kind } = {}) => {
        if (state.callStatus !== 'calling') return;
        const callKind = kind === 'video' ? 'video' : state.callKind;
        startPeerConnection(callKind, true);
      });

      socket.on('chat_call_declined', () => {
        if (state.callStatus === 'calling') {
          showToast(t('callDeclinedToast'), 3500);
          if (appendSystemMessage) appendSystemMessage(t('callDeclinedToast'));
          resetCall(false);
        }
      });

      socket.on('chat_call_signal', ({ data } = {}) => {
        handleIncomingSignal(data);
      });

      socket.on('chat_call_ended', ({ reason } = {}) => {
        if (state.callStatus !== 'idle') {
          if (reason === 'hangup') {
            showToast(t('callEndedToast'), 3000);
            if (appendSystemMessage) appendSystemMessage(t('callEndedToast'));
          }
          resetCall(false);
        }
      });
    }

    // --- DOM Event Listeners ---
    if (dom.voiceBtn) dom.voiceBtn.addEventListener('click', () => initiateCall('audio'));
    if (dom.videoBtn) dom.videoBtn.addEventListener('click', () => initiateCall('video'));
    if (dom.acceptBtn) dom.acceptBtn.addEventListener('click', proceedAcceptCall);
    if (dom.declineBtn) {
      dom.declineBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (socket && socket.connected) socket.emit('chat_call_decline');
        resetCall(false);
      });
    }
    if (dom.hangupBtn) {
      dom.hangupBtn.addEventListener('click', () => {
        resetCall(true);
        if (appendSystemMessage) appendSystemMessage(t('callEndedToast'));
      });
    }
    if (dom.muteBtn) {
      dom.muteBtn.addEventListener('click', () => {
        if (!state.localStream) return;
        state.muted = !state.muted;
        state.localStream.getAudioTracks().forEach((tr) => { tr.enabled = !state.muted; });
        updateButtonsUI();
      });
    }
    if (dom.camBtn) {
      dom.camBtn.addEventListener('click', () => {
        if (!state.localStream) return;
        state.camOff = !state.camOff;
        state.localStream.getVideoTracks().forEach((tr) => { tr.enabled = !state.camOff; });
        updateButtonsUI();
      });
    }
    if (dom.flipBtn) dom.flipBtn.addEventListener('click', flipCamera);
    if (dom.revealBtn) dom.revealBtn.addEventListener('click', () => applyRemoteBlur(false));
    if (dom.blurToggleBtn) dom.blurToggleBtn.addEventListener('click', () => applyRemoteBlur(!state.remoteBlurred));

    // 18+ Age Gate Modal listeners
    if (dom.ageGateCheckbox && dom.ageGateConfirmBtn) {
      dom.ageGateCheckbox.addEventListener('change', () => {
        dom.ageGateConfirmBtn.disabled = !dom.ageGateCheckbox.checked;
      });
    }
    if (dom.ageGateConfirmBtn) {
      dom.ageGateConfirmBtn.addEventListener('click', () => {
        if (!dom.ageGateCheckbox || !dom.ageGateCheckbox.checked) return;
        state.ageConfirmed18 = true;
        try { sessionStorage.setItem('aghrab_video_18_ok', '1'); } catch {}
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
        const nextAction = state.pendingAfterAgeGate;
        state.pendingAfterAgeGate = null;
        if (nextAction === 'initiate') initiateCall('video');
        else if (nextAction === 'accept') proceedAcceptCall();
      });
    }
    if (dom.ageGateUnder18Btn) {
      dom.ageGateUnder18Btn.addEventListener('click', () => {
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
        if (state.pendingAfterAgeGate === 'accept') {
          const s = getSocket();
          if (s && s.connected) s.emit('chat_call_decline');
          resetCall(false);
        }
        state.pendingAfterAgeGate = null;
        showToast(t('ageGateUnder18Msg'), 5000);
      });
    }
    if (dom.closeAgeGateBtn) {
      dom.closeAgeGateBtn.addEventListener('click', () => {
        if (dom.videoAgeGateModal) dom.videoAgeGateModal.classList.add('hidden');
        state.pendingAfterAgeGate = null;
      });
    }

    // Strict Video Violation Report Modal listeners
    if (dom.reportBtn) {
      dom.reportBtn.addEventListener('click', () => {
        if (state.callStatus !== 'active' || state.callKind !== 'video') return;
        // التقاط لقطة إثبات واحدة فقط لحظة الإبلاغ (مُعلن عنها في شروط +18) ثم تمويه فوري للشاشة
        state.pendingEvidenceSnapshot = captureDisclosedEvidenceFrame();
        applyRemoteBlur(true);
        state.selectedVideoReason = 'nudity';
        if (dom.videoReportReasonsGrid) {
          dom.videoReportReasonsGrid.querySelectorAll('.report-reason-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.vreason === 'nudity');
          });
        }
        if (dom.videoReportModal) dom.videoReportModal.classList.remove('hidden');
      });
    }
    if (dom.videoReportReasonsGrid) {
      dom.videoReportReasonsGrid.querySelectorAll('.report-reason-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedVideoReason = btn.dataset.vreason || 'nudity';
          dom.videoReportReasonsGrid.querySelectorAll('.report-reason-btn').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
        });
      });
    }
    const closeReportModal = () => {
      state.pendingEvidenceSnapshot = null;
      if (dom.videoReportModal) dom.videoReportModal.classList.add('hidden');
    };
    if (dom.cancelVideoReportBtn) dom.cancelVideoReportBtn.addEventListener('click', closeReportModal);
    if (dom.dismissVideoReportBtn) dom.dismissVideoReportBtn.addEventListener('click', closeReportModal);
    if (dom.confirmVideoReportBtn) {
      dom.confirmVideoReportBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || !socket.connected) return;
        const reason = state.selectedVideoReason || 'nudity';
        const snap = state.pendingEvidenceSnapshot || null;
        if (dom.videoReportModal) dom.videoReportModal.classList.add('hidden');
        socket.emit('chat_call_video_report', { reason, evidenceSnapshot: snap }, (res) => {
          resetCall(false);
          if (res && res.ok) {
            const msg = isAr()
              ? `🚫 تم حظر المخالف وطرده من المنصة فوراً (${res.reasonAr}).`
              : `🚫 Violator banned and kicked from the platform immediately (${res.reasonEn}).`;
            showToast(msg, 5000);
            if (appendSystemMessage) appendSystemMessage(msg);
            if (typeof onVideoReportDone === 'function') onVideoReportDone();
          }
        });
      });
    }

    if (window.I18n) {
      window.I18n.onChange(() => updateButtonsUI());
    }

    return {
      wireSocketEvents,
      setMatched,
      resetCall
    };
  }

  window.createChatCallController = createChatCallController;
})();
