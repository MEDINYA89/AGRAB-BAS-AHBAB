/* Live Group Voice Chat inside Country Lounges (100% Free WebRTC P2P Audio Mesh — up to 8 speakers per lounge) — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function createLoungeVoiceController({ getSocket, showToast, addPublicSystemMessage }) {
    const dom = {
      toggleBtn: document.getElementById('publicVoiceToggleBtn'),
      voiceBar: document.getElementById('loungeVoiceBar'),
      voiceCountLabel: document.getElementById('loungeVoiceCountLabel'),
      speakersList: document.getElementById('loungeVoiceSpeakers'),
      joinQuickBtn: document.getElementById('loungeVoiceJoinQuickBtn'),
      muteBtn: document.getElementById('loungeVoiceMuteBtn'),
      leaveBtn: document.getElementById('loungeVoiceLeaveBtn'),
      audioRack: document.getElementById('loungeVoiceAudioRack')
    };

    const state = {
      inLounge: false,
      inVoice: false,
      muted: false,
      mySessionId: null,
      localStream: null,
      roster: [], // Array<{ sessionId, nickname, country, muted }>
      peers: new Map() // sessionId -> { pc, pendingIce: [], audioEl }
    };

    function isAr() {
      return window.I18n ? window.I18n.isArabic() : true;
    }

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }

    function closePeer(sessionId) {
      const entry = state.peers.get(sessionId);
      if (!entry) return;
      state.peers.delete(sessionId);
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // ignore
      }
      if (entry.audioEl) {
        try {
          entry.audioEl.srcObject = null;
          entry.audioEl.remove();
        } catch {}
      }
    }

    function stopAllVoice(notifyServer = false) {
      if (notifyServer && state.inVoice) {
        const socket = getSocket();
        if (socket && socket.connected) {
          socket.emit('public_voice_leave');
        }
      }
      for (const sid of Array.from(state.peers.keys())) {
        closePeer(sid);
      }
      if (state.localStream) {
        state.localStream.getTracks().forEach((tr) => {
          try { tr.stop(); } catch {}
        });
        state.localStream = null;
      }
      state.inVoice = false;
      state.muted = false;
      renderVoiceUI();
    }

    function renderVoiceUI() {
      const count = state.roster.length;
      if (dom.toggleBtn) {
        dom.toggleBtn.classList.toggle('is-in-call', state.inVoice);
        dom.toggleBtn.textContent = state.inVoice
          ? (isAr() ? `🎙️ بالصوتي (${count})` : `🎙️ In Voice (${count})`)
          : count > 0
            ? (isAr() ? `🎙️ الصوتي (${count})` : `🎙️ Voice (${count})`)
            : t('loungeVoiceJoinBtn');
      }

      if (dom.voiceBar) {
        dom.voiceBar.classList.toggle('hidden', !state.inLounge || (!state.inVoice && count === 0));
      }
      if (dom.voiceCountLabel) {
        dom.voiceCountLabel.textContent = isAr()
          ? `🎙️ الدردشة الصوتية المباشرة (${count}/8)`
          : `🎙️ Live Lounge Voice (${count}/8)`;
      }

      if (dom.joinQuickBtn) {
        dom.joinQuickBtn.classList.toggle('hidden', state.inVoice);
      }
      if (dom.muteBtn) {
        dom.muteBtn.classList.toggle('hidden', !state.inVoice);
        dom.muteBtn.textContent = state.muted ? t('videoUnmute') : t('videoMute');
        dom.muteBtn.classList.toggle('is-active-off', state.muted);
      }
      if (dom.leaveBtn) {
        dom.leaveBtn.classList.toggle('hidden', !state.inVoice);
      }

      if (dom.speakersList) {
        dom.speakersList.replaceChildren();
        state.roster.forEach((p) => {
          const chip = document.createElement('span');
          const isMe = p.sessionId === state.mySessionId;
          chip.className = `voice-speaker-chip${p.muted ? ' is-muted' : ' is-speaking'}${isMe ? ' is-me' : ''}`;
          const flag = (p.country && p.country.flag) || '🌍';
          const ico = p.muted ? '🔇' : '🎤';
          chip.textContent = `${ico} ${flag} ${p.nickname}${isMe ? (isAr() ? ' (أنت)' : ' (You)') : ''}`;
          dom.speakersList.appendChild(chip);
        });
      }
    }

    function createPeerConnection(targetSessionId, makeOffer) {
      const socket = getSocket();
      if (!socket || !socket.connected || !state.localStream) return null;
      if (state.peers.has(targetSessionId)) {
        closePeer(targetSessionId);
      }

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 3
      });
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      if (dom.audioRack) dom.audioRack.appendChild(audioEl);

      const entry = { pc, pendingIce: [], audioEl };
      state.peers.set(targetSessionId, entry);

      state.localStream.getAudioTracks().forEach((tr) => pc.addTrack(tr, state.localStream));

      pc.onicecandidate = (ev) => {
        if (ev.candidate && socket.connected) {
          socket.emit('public_voice_signal', {
            targetSessionId,
            data: { type: 'ice', candidate: ev.candidate }
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
        audioEl.srcObject = stream;
        audioEl.play().catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(targetSessionId);
        }
      };

      if (makeOffer) {
        pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: false })
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (socket.connected) {
              socket.emit('public_voice_signal', {
                targetSessionId,
                data: { type: 'sdp', sdp: pc.localDescription }
              });
            }
          })
          .catch(() => {});
      }

      return entry;
    }

    async function handleSignal(fromSessionId, data) {
      if (!state.inVoice || !fromSessionId || !data) return;
      const socket = getSocket();
      let entry = state.peers.get(fromSessionId);
      if (!entry && data.type === 'sdp' && data.sdp && data.sdp.type === 'offer') {
        entry = createPeerConnection(fromSessionId, false);
      }
      if (!entry) return;

      try {
        if (data.type === 'sdp' && data.sdp) {
          const desc = new RTCSessionDescription(data.sdp);
          await entry.pc.setRemoteDescription(desc);
          for (const c of entry.pendingIce) {
            try { await entry.pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
          }
          entry.pendingIce = [];
          if (desc.type === 'offer') {
            const ans = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(ans);
            if (socket && socket.connected) {
              socket.emit('public_voice_signal', {
                targetSessionId: fromSessionId,
                data: { type: 'sdp', sdp: entry.pc.localDescription }
              });
            }
          }
        } else if (data.type === 'ice' && data.candidate) {
          if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
            await entry.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } else {
            entry.pendingIce.push(data.candidate);
          }
        }
      } catch {
        // ignore transient races
      }
    }

    async function joinVoice() {
      if (!state.inLounge) return;
      if (state.inVoice) {
        stopAllVoice(true);
        return;
      }
      const socket = getSocket();
      if (!socket || !socket.connected) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast(t('videoNoCamErr'), 4000);
        return;
      }

      try {
        state.localStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
      } catch {
        showToast(t('callMicPermErr'), 4500);
        return;
      }

      socket.emit('public_voice_join', (res) => {
        if (!res || !res.ok) {
          stopAllVoice(false);
          showToast(isAr() ? (res && res.errorAr) || 'تعذر دخول الصوتي.' : (res && res.errorEn) || 'Could not join voice.');
          return;
        }
        state.inVoice = true;
        state.muted = false;
        state.mySessionId = res.mySessionId || state.mySessionId;
        state.roster = Array.isArray(res.roster) ? res.roster : [];
        renderVoiceUI();

        // المنضم الجديد يبادر بإنشاء اتصالات P2P مع كل المتحدثين الموجودين مسبقاً (بدون تعارض!)
        const existingPeers = Array.isArray(res.peers) ? res.peers : [];
        existingPeers.forEach((p) => {
          if (p.sessionId && p.sessionId !== state.mySessionId) {
            createPeerConnection(p.sessionId, true);
          }
        });

        if (addPublicSystemMessage) {
          addPublicSystemMessage(
            isAr() ? '🎙️ انضممت للدردشة الصوتية المباشرة في الديوانية!' : '🎙️ You joined the live Lounge Voice Chat!',
            'success'
          );
        }
      });
    }

    function wireSocketEvents(socket) {
      socket.on('public_voice_roster', ({ roster } = {}) => {
        if (!state.inLounge) return;
        state.roster = Array.isArray(roster) ? roster : [];
        renderVoiceUI();
      });

      socket.on('public_voice_peer_joined', (peer) => {
        // المنضم الجديد سيبادر بإرسال الـ Offer؛ نجهّز الصوت عند وصول الـ Offer
        if (!state.inVoice || !peer || !peer.sessionId) return;
        if (window.ChatAudio) window.ChatAudio.playMessage();
      });

      socket.on('public_voice_peer_left', ({ sessionId } = {}) => {
        if (sessionId) closePeer(sessionId);
      });

      socket.on('public_voice_signal', ({ fromSessionId, data } = {}) => {
        handleSignal(fromSessionId, data);
      });
    }

    function onEnterLounge(mySessionId, initialRoster = []) {
      stopAllVoice(false);
      state.inLounge = true;
      state.mySessionId = mySessionId || null;
      state.roster = Array.isArray(initialRoster) ? initialRoster : [];
      renderVoiceUI();
    }

    function onLeaveLounge() {
      stopAllVoice(true);
      state.inLounge = false;
      state.roster = [];
      renderVoiceUI();
    }

    if (dom.toggleBtn) dom.toggleBtn.addEventListener('click', joinVoice);
    if (dom.joinQuickBtn) dom.joinQuickBtn.addEventListener('click', joinVoice);
    if (dom.leaveBtn) dom.leaveBtn.addEventListener('click', () => stopAllVoice(true));
    if (dom.muteBtn) {
      dom.muteBtn.addEventListener('click', () => {
        if (!state.inVoice || !state.localStream) return;
        state.muted = !state.muted;
        state.localStream.getAudioTracks().forEach((tr) => { tr.enabled = !state.muted; });
        const socket = getSocket();
        if (socket && socket.connected) socket.emit('public_voice_mute', { muted: state.muted });
        renderVoiceUI();
      });
    }

    if (window.I18n) {
      window.I18n.onChange(() => renderVoiceUI());
    }

    return {
      wireSocketEvents,
      onEnterLounge,
      onLeaveLounge,
      stopAllVoice
    };
  }

  window.createLoungeVoiceController = createLoungeVoiceController;
})();
