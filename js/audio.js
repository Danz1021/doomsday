// 聖誕背景音樂播放器（支援平順淡入淡出、切歌、音量保存與未來旁白自動壓低 BGM）

const KEY_AUDIO_VOL = 'doomsday_bgm_vol_v1';
const KEY_AUDIO_TRACK = 'doomsday_bgm_track_v1';

export const CHRISTMAS_TRACKS = [
  {
    id: 'deck-the-halls',
    title: 'Deck the Halls',
    subtitle: '歡樂聖誕管弦 · 預設大廳',
    artist: 'Kevin MacLeod (CC BY 4.0)',
    src: './assets/audio/deck-the-halls.mp3'
  },
  {
    id: 'jingle-bells',
    title: 'Jingle Bells',
    subtitle: '經典派對輕快節奏',
    artist: 'Kevin MacLeod (CC BY 4.0)',
    src: './assets/audio/jingle-bells.mp3'
  },
  {
    id: 'sugar-plum-fairy',
    title: 'Sugar Plum Fairy',
    subtitle: '胡桃鉗優雅聖誕夜',
    artist: 'Kevin MacLeod (CC BY 4.0)',
    src: './assets/audio/sugar-plum-fairy.mp3'
  }
];

function readSavedVolume() {
  try {
    const v = parseFloat(localStorage.getItem(KEY_AUDIO_VOL));
    if (!Number.isNaN(v) && v >= 0 && v <= 1) return v;
  } catch {}
  return 0.42;
}

function readSavedTrackIdx() {
  try {
    const i = parseInt(localStorage.getItem(KEY_AUDIO_TRACK), 10);
    if (!Number.isNaN(i) && i >= 0 && i < CHRISTMAS_TRACKS.length) return i;
  } catch {}
  return 0;
}

export function createAudioController({ onStateChange, showToast }) {
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.loop = false; // 自動播完接下一首聖誕歌

  let trackIndex = readSavedTrackIdx();
  let volume = readSavedVolume();
  let isPlaying = false;
  let isDucked = false;
  let fadeRaf = null;

  audio.src = CHRISTMAS_TRACKS[trackIndex].src;
  audio.volume = 0;

  function targetVol() {
    return isDucked ? volume * 0.22 : volume;
  }

  function fadeTo(goal, durationMs = 450, onDone) {
    if (fadeRaf) cancelAnimationFrame(fadeRaf);
    const startVol = audio.volume;
    const startTime = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - startTime) / durationMs);
      audio.volume = Math.max(0, Math.min(1, startVol + (goal - startVol) * p));
      if (p < 1) {
        fadeRaf = requestAnimationFrame(step);
      } else {
        fadeRaf = null;
        onDone?.();
      }
    };
    fadeRaf = requestAnimationFrame(step);
  }

  function notify() {
    onStateChange?.({
      isPlaying,
      volume,
      trackIndex,
      track: CHRISTMAS_TRACKS[trackIndex],
      tracks: CHRISTMAS_TRACKS
    });
  }

  async function play() {
    try {
      await audio.play();
      isPlaying = true;
      fadeTo(targetVol(), 550);
      notify();
      return true;
    } catch {
      isPlaying = false;
      notify();
      showToast?.('瀏覽器需先點擊一次按鈕以啟用聖誕音樂');
      return false;
    }
  }

  function pause() {
    isPlaying = false;
    fadeTo(0, 320, () => {
      if (!isPlaying) audio.pause();
    });
    notify();
  }

  function toggle() {
    if (isPlaying) pause();
    else play();
  }

  function selectTrack(idx, autoPlay = true) {
    const nextIdx = ((idx % CHRISTMAS_TRACKS.length) + CHRISTMAS_TRACKS.length) % CHRISTMAS_TRACKS.length;
    trackIndex = nextIdx;
    try { localStorage.setItem(KEY_AUDIO_TRACK, String(trackIndex)); } catch {}

    const shouldPlay = autoPlay || isPlaying;
    audio.src = CHRISTMAS_TRACKS[trackIndex].src;
    audio.currentTime = 0;
    audio.volume = 0;

    if (shouldPlay) {
      play();
    } else {
      notify();
    }
  }

  function nextTrack() {
    selectTrack(trackIndex + 1, true);
  }

  function prevTrack() {
    selectTrack(trackIndex - 1, true);
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v)));
    try { localStorage.setItem(KEY_AUDIO_VOL, String(volume)); } catch {}
    if (isPlaying) {
      if (fadeRaf) cancelAnimationFrame(fadeRaf);
      audio.volume = targetVol();
    }
    notify();
  }

  // 供未來旁白播放時自動壓低 BGM
  function setDucked(duck) {
    isDucked = Boolean(duck);
    if (isPlaying) fadeTo(targetVol(), 280);
  }

  audio.addEventListener('ended', () => {
    selectTrack(trackIndex + 1, true);
  });

  audio.addEventListener('error', () => {
    isPlaying = false;
    notify();
    showToast?.('音樂檔載入失敗，請確認 assets/audio/ 內的 MP3 檔案');
  });

  notify();

  return {
    play,
    pause,
    toggle,
    selectTrack,
    nextTrack,
    prevTrack,
    setVolume,
    setDucked,
    getState: () => ({ isPlaying, volume, trackIndex, track: CHRISTMAS_TRACKS[trackIndex], tracks: CHRISTMAS_TRACKS })
  };
}
