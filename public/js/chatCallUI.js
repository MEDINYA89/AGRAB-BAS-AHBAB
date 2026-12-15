/* In-Chat 1-on-1 WebRTC P2P Voice & Video Calls (100% Free, Mutual Consent + Blur Shield) — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function createChatCallController({ getSocket, showToast, appendSystemMessage }) {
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
      blurToggleBtn: document.getElementById('chatCallBlurToggleBtn'),
      hangupBtn: document.getElementById('chatCallHangupBtn')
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
      remoteBlurred: true,
      timerSec: 0,
      timerInterval: null
    };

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
      if (dom.voiceBtn) {
        dom.voiceBtn.disabled = !state.matched || (busy && state.callKind !== 'audio');
        dom.voiceBtn.classList.toggle('is-in-call', busy && state.callKind === 'audio');
      }
      if (dom.videoBtn) {
        dom.videoBtn.disabled = !state.matched || (busy && state.callKind !== 'video');
        dom.videoBtn.classList.toggle('is-in-call', busy && state.callKind === 'video');
      }
      if (dom.muteBtn) {
        dom.muteBtn.textContent = state.muted ? t('videoUnmute') : t('videoMute');
        dom.muteBtn.classList.toggle('is-active-off', state.muted);
      }
      if (dom.camBtn) {
        dom.camBtn.classList.toggle('hidden', state.callKind !== 'video');
        dom.camBtn.textContent = state.camOff ? t('videoCamOn') : t('videoCamOff');
        dom.camBtn.classList.toggle('is-active-off', state.camOff);
      }
      if (dom.blurToggleBtn) {
        dom.blurToggleBtn.classList.toggle('hidden', state.callKind !== 'video');
        dom.blurToggleBtn.textContent = state.remoteBlurred ? t('videoRevealShort') : t('videoBlurBtn');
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

    function stopMediaAndPeer() {
      stopTimer();
      state.pendingIce = [];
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
      if (dom.incomingBar) dom.incomingBar.classList.add('hidden');
      if (dom.stage) dom.stage.classList.add('hidden');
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
      // Video call with graceful fallback to audio-only if camera missing
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
      } catch {
        try {
          return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } catch {
          // Fallback: audio-only so desktop without camera can still join call and see partner video
          showToast(
            isAr() ? '📷 لم تُكتشف كاميرا — تم الدخول بالصوت فقط مع استقبال فيديو الشريك.' : '📷 No camera detected — joined with mic only (view-only video).',
            4000
          );
          return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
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

      const tracks = state.localStream.getTracks();
      tracks.forEach((tr) => pc.addTrack(tr, state.localStream));

      // Ensure video recvonly transceiver exists if local device had no camera on a video call
      if (kind === 'video' && !state.localStream.getVideoTracks().length) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // ignore
        }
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
                ? (isAr() ? '🟢 مكالمة فيديو مباشرة (P2P)' : '🟢 Live Video Call (P2P)')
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
          showToast(isAr() ? 'تعذر بدء الاتصال الصوتي.' : 'Failed to start P2P call.');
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
          // Flush queued ICE candidates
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

    async function initiateCall(kind) {
      if (!state.matched) return;
      if (state.callStatus !== 'idle') {
        // Clicking the active call button again hangs up
        resetCall(true);
        return;
      }
      const socket = getSocket();
      if (!socket || !socket.connected) return;

      // Request mic/cam permission right on user gesture (critical for mobile browsers!)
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

      socket.emit('chat_call_request', { kind }, (res) => {
        if (!res || !res.ok) {
          showToast(isAr() ? (res && res.errorAr) || 'تعذر بدء المكالمة.' : (res && res.errorEn) || 'Call failed.');
          resetCall(false);
          return;
        }
        if (appendSystemMessage) {
          appendSystemMessage(
            kind === 'video'
              ? (isAr() ? '📹 أرسلت طلب مكالمة فيديو للطرف الآخر...' : '📹 Sent a video call request...')
              : (isAr() ? '📞 أرسلت طلب مكالمة صوتية للطرف الآخر...' : '📞 Sent a voice call request...')
          );
        }
      });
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
    if (dom.voiceBtn) {
      dom.voiceBtn.addEventListener('click', () => initiateCall('audio'));
    }
    if (dom.videoBtn) {
      dom.videoBtn.addEventListener('click', () => initiateCall('video'));
    }
    if (dom.acceptBtn) {
      dom.acceptBtn.addEventListener('click', async () => {
        if (state.callStatus !== 'incoming') return;
        const kind = state.callKind;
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
          socket.emit('chat_call_accept', { kind }, (res) => {
            if (!res || !res.ok) resetCall(false);
          });
        }
      });
    }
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
    if (dom.revealBtn) {
      dom.revealBtn.addEventListener('click', () => applyRemoteBlur(false));
    }
    if (dom.blurToggleBtn) {
      dom.blurToggleBtn.addEventListener('click', () => applyRemoteBlur(!state.remoteBlurred));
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
