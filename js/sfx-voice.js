// 派對音效（Web Audio API 零檔案合成）＋ 台灣神經人聲旁白播放引擎（自動壓低 BGM）

const KEY_VOICE_PREF = 'doomsday_voice_pref_v1';

export const VOICE_PROFILES = [
  {
    id: 'hsiaochen',
    name: '曉臻（女聲・自然主持）',
    short: '曉臻女聲',
    sampleSrc: './assets/audio/voice/sample-hsiaochen.mp3'
  },
  {
    id: 'hsiaoyu',
    name: '曉雨（女聲・活潑親切）',
    short: '曉雨女聲',
    sampleSrc: './assets/audio/voice/sample-hsiaoyu.mp3'
  },
  {
    id: 'yunjhe',
    name: '雲希（男聲・沉穩綜藝）',
    short: '雲希男聲',
    sampleSrc: './assets/audio/voice/sample-yunjhe.mp3'
  }
];

export function getSavedVoiceId() {
  try {
    const v = localStorage.getItem(KEY_VOICE_PREF);
    if (VOICE_PROFILES.some(p => p.id === v)) return v;
  } catch {}
  return 'hsiaochen';
}

export function saveVoiceId(id) {
  try {
    localStorage.setItem(KEY_VOICE_PREF, id);
  } catch {}
}

// ==================== WEB AUDIO API 派對音效 ====================
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.14, type = 'sine', gainPeak = 0.18, delay = 0) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const SFX = {
  click() {
    playTone(680, 0.06, 'sine', 0.09);
  },
  tick() {
    playTone(880, 0.09, 'triangle', 0.15);
  },
  urgentTick() {
    playTone(1046.5, 0.11, 'triangle', 0.22);
    playTone(523.25, 0.11, 'sine', 0.12, 0.02);
  },
  go() {
    playTone(523.25, 0.16, 'triangle', 0.20, 0);
    playTone(659.25, 0.16, 'triangle', 0.20, 0.08);
    playTone(783.99, 0.18, 'triangle', 0.22, 0.16);
    playTone(1046.5, 0.42, 'triangle', 0.26, 0.24);
  },
  drawSpin() {
    playTone(440 + Math.random() * 280, 0.055, 'sine', 0.10);
  },
  bindLock() {
    playTone(392, 0.18, 'sine', 0.18, 0);
    playTone(587.33, 0.22, 'triangle', 0.20, 0.1);
    playTone(783.99, 0.36, 'sine', 0.22, 0.2);
  },
  correct() {
    playTone(659.25, 0.13, 'sine', 0.18, 0);
    playTone(987.77, 0.26, 'sine', 0.20, 0.09);
  },
  wrong() {
    playTone(230, 0.18, 'sawtooth', 0.12, 0);
    playTone(175, 0.28, 'sawtooth', 0.12, 0.14);
  },
  timeUp() {
    playTone(622.25, 0.22, 'sawtooth', 0.16, 0);
    playTone(466.16, 0.22, 'sawtooth', 0.16, 0.2);
    playTone(311.13, 0.55, 'sawtooth', 0.18, 0.42);
  },
  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => playTone(f, i === notes.length - 1 ? 0.65 : 0.18, 'triangle', 0.20, i * 0.09));
  }
};

// ==================== 人聲旁白控制器（支援 MP3 ＋ 自動壓低 BGM） ====================
export function createVoiceController({ onDuckBgm, onStatusChange, showToast }) {
  const voiceAudio = new Audio();
  voiceAudio.preload = 'auto';

  let state = {
    playing: false,
    paused: false,
    currentSrc: '',
    label: ''
  };

  function emit() {
    onStatusChange?.({ ...state });
  }

  // The bundled cue has a spoken lead-in and uneven gaps. Play only the
  // four words, with each visual change and its word sharing one callback.
  let countdownAudio;
  let cancelCountdown = null;
  function countdown(overlay, onGo, formatDigit) {
    stop();
    const ctx = getAudioCtx();
    const words = [[1.57, .55], [2.22, .38], [2.69, .39], [3.12, .64]];
    const panel = overlay.cloneNode(true);
    const digit = panel.querySelector('.ge-ready-num');
    panel.removeAttribute('id');
    digit.removeAttribute('id');
    digit.textContent = '…';
    panel.classList.add('is-open');
    if (formatDigit) panel.classList.add('g2-start');
    panel.style.zIndex = '9999';
    document.body.append(panel);
    onDuckBgm?.(true);
    let timer, source, limit;
    function cancel() {
      clearTimeout(timer);
      clearTimeout(limit);
      source?.stop();
      panel.remove();
      cancelCountdown = null;
      onDuckBgm?.(false);
    }
    cancelCountdown = cancel;

    function begin(buffer) {
      if (cancelCountdown !== cancel) return;
      clearTimeout(limit);
      const origin = performance.now();
      function beat(i) {
        if (cancelCountdown !== cancel) return;
        if (!overlay.isConnected) return cancel();
        const label = ['3', '2', '1', 'GO!'][i];
        if (formatDigit) digit.innerHTML = formatDigit(label);
        else digit.textContent = label;
        digit.classList.remove('pop-anim');
        void digit.offsetWidth;
        digit.classList.add('pop-anim');
        if (buffer && ctx.state === 'running') {
          source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          source.start(0, ...words[i]);
        } else if (i === 3) SFX.go();
        else SFX.urgentTick();
        if (i === 3) {
          timer = setTimeout(cancel, 700);
          onGo();
        } else {
          const next = origin + (i + 1) * 1000;
          timer = setTimeout(() => beat(i + 1), Math.max(850, next - performance.now()));
        }
      }
      beat(0);
    }
    if (ctx) {
      countdownAudio ??= fetch('./assets/audio/voice/cue-ready-go.mp3')
        .then(r => r.arrayBuffer())
        .then(bytes => ctx.decodeAudioData(bytes))
        .catch(() => { countdownAudio = null; return null; });
    }
    // Keep the game playable when audio is unavailable. Late audio must
    // never interrupt a countdown that already started with tones.
    const timeout = new Promise(resolve => { limit = setTimeout(() => resolve(null), 1800); });
    Promise.race([countdownAudio, timeout]).then(begin);
    return cancel;
  }

  function stop() {
    cancelCountdown?.();
    voiceAudio.pause();
    voiceAudio.currentTime = 0;
    state = { playing: false, paused: false, currentSrc: state.currentSrc, label: '' };
    onDuckBgm?.(false);
    emit();
  }

  async function playFile(src, label = '語音旁白') {
    if (!src) return;
    stop();
    state = { playing: true, paused: false, currentSrc: src, label };
    const request = state;
    voiceAudio.src = src;
    voiceAudio.currentTime = 0;
    onDuckBgm?.(true);
    emit();
    try {
      await voiceAudio.play();
    } catch {
      if (state !== request || state.paused) return;
      state.playing = false;
      state.paused = false;
      onDuckBgm?.(false);
      emit();
      showToast?.('無法播放語音，請先點擊畫面啟用音效');
    }
  }

  function togglePause() {
    if (!state.currentSrc) return;
    if (state.playing && !state.paused) {
      voiceAudio.pause();
      state.paused = true;
      onDuckBgm?.(false);
      emit();
    } else if (state.paused) {
      voiceAudio.play().catch(() => {});
      state.paused = false;
      onDuckBgm?.(true);
      emit();
    } else {
      playFile(state.currentSrc, state.label || '語音旁白');
    }
  }

  function replay() {
    if (!state.currentSrc) return;
    playFile(state.currentSrc, state.label || '語音旁白');
  }

  voiceAudio.addEventListener('ended', () => {
    state.playing = false;
    state.paused = false;
    onDuckBgm?.(false);
    emit();
  });

  voiceAudio.addEventListener('error', () => {
    state.playing = false;
    state.paused = false;
    onDuckBgm?.(false);
    emit();
  });

  return {
    countdown,
    playFile,
    togglePause,
    replay,
    stop,
    getState: () => ({ ...state })
  };
}
