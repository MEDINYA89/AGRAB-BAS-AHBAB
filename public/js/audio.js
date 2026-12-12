/* مؤثرات صوتية خفيفة ومولّدة برمجياً عبر Web Audio API بدون أي ملفات خارجية */
(function () {
  'use strict';

  const STORAGE_KEY = 'aghrab_sound_enabled';
  let enabled = localStorage.getItem(STORAGE_KEY) !== 'false';
  let ctx = null;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', volume = 0.05, delay = 0) {
    if (!enabled) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  window.ChatAudio = {
    isEnabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      localStorage.setItem(STORAGE_KEY, String(enabled));
      if (enabled) playTone(580, 0.1, 'sine', 0.04);
      return enabled;
    },
    playMatch() {
      playTone(523.25, 0.14, 'triangle', 0.06, 0);
      playTone(659.25, 0.16, 'triangle', 0.06, 0.1);
      playTone(783.99, 0.22, 'triangle', 0.06, 0.2);
    },
    playMessage() {
      playTone(640, 0.09, 'sine', 0.045, 0);
    },
    playGameMove() {
      playTone(460, 0.08, 'triangle', 0.045, 0);
    },
    playWin() {
      playTone(587.33, 0.12, 'triangle', 0.06, 0);
      playTone(739.99, 0.14, 'triangle', 0.06, 0.11);
      playTone(880, 0.25, 'triangle', 0.07, 0.22);
    }
  };
})();
