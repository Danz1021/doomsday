import { openStandings } from './standings.js';
import { GAMES } from './games-data.js';
import {
  getSavedTheme,
  saveTheme,
  getSavedEcoMode,
  saveEcoMode,
  loadPlayers,
  commitRound,
  loadGameState,
  saveGameState
} from './storage.js';
import {
  initThreeStage,
  getThreeScene,
  renderSceneToCanvas
} from './three-stage.js';
import {
  createPlayersController,
  getAvatarSrc
} from './players-ui.js';
import { createAudioController } from './audio.js';
import { createVoiceController } from './sfx-voice.js';
import { createGameEngine } from './game-engine.js';
import { createPartyController } from './party-games.js';
import {
  getSavedRoomId,
  generateRoomCode,
  saveRoomId,
  buildPlayerJoinUrl,
  publishLiveBoard,
  resetLiveRoom
} from './live-sync.js';

const state = {
  view: 'lobby', // 'lobby' | 'players'
  theme: getSavedTheme(),
  ecoMode: getSavedEcoMode(),
  players: [],
  playersSource: 'local',
  gameState: { completedIds: [], inProgressId: null },
  activeModalGameId: null
};

// 效能追蹤狀態（IntersectionObserver + 閒置降頻 + 背景分頁自動暫停）
const visibleCardCanvases = new Set();
let cardObserver = null;
let rafId = null;
let lastFrameTime = 0;
let lastInteractionTime = performance.now();

function markInteraction() {
  lastInteractionTime = performance.now();
  if (state.ecoMode && state.activeModalGameId && !rafId) {
    rafId = requestAnimationFrame(animateLoop);
  }
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

// ==================== THEME & FULLSCREEN ====================
function applyTheme(mode) {
  state.theme = mode;
  document.body.classList.toggle('mode-light', mode === 'light');
  document.body.classList.toggle('mode-dark', mode === 'dark');
  saveTheme(mode);

  const iconEl = document.getElementById('themeBtnIcon');
  iconEl.innerHTML = mode === 'light'
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;

  renderLobbyGrid();
  if (state.ecoMode) {
    requestAnimationFrame(() => renderStaticAll());
  }
}

function applyEcoMode(enabled, announce = false) {
  state.ecoMode = Boolean(enabled);
  document.body.classList.toggle('mode-eco', state.ecoMode);
  saveEcoMode(state.ecoMode);

  const btn = document.getElementById('btnEcoToggle');
  btn?.classList.toggle('is-eco-on', state.ecoMode);
  btn?.setAttribute('title', state.ecoMode ? '目前：省電模式（點擊切回動態模式）' : '切換省電模式（降低動畫耗能）');

  if (state.ecoMode) {
    stopLoop();
    requestAnimationFrame(() => renderStaticAll());
    setTimeout(() => { if (state.ecoMode) renderStaticAll(); }, 150);
    if (announce) showToast('已開啟省電模式：保留立體畫面並暫停持續動畫');
  } else {
    startLoop();
    if (announce) showToast('已切回標準動態模式（閒置自動降頻節能）');
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => showToast('此瀏覽器目前不支援全螢幕切換'));
  } else {
    document.exitFullscreen?.();
  }
}

// ==================== VIEW NAVIGATION ====================
let partyCtrl = null;
function switchView(nextView) {
  if (state.view === 'party' && nextView !== 'party') {
    partyCtrl?.close?.();
  }
  state.view = nextView;
  document.body.classList.toggle('on-lobby', nextView === 'lobby');
  document.getElementById('viewLobby').classList.toggle('is-active', nextView === 'lobby');
  document.getElementById('viewPlayers').classList.toggle('is-active', nextView === 'players');
  document.getElementById('viewGameStage').classList.toggle('is-active', nextView === 'game');
  document.getElementById('viewParty')?.classList.toggle('is-active', nextView === 'party');
  document.getElementById('dockLobbyBtn').classList.toggle('is-current', nextView === 'lobby');
  document.getElementById('dockPlayersBtn').classList.toggle('is-current', nextView === 'players');
  document.getElementById('dockPartyBtn')?.classList.toggle('is-current', nextView === 'party');
  document.querySelector('.dock-wrap').style.display = nextView === 'game' ? 'none' : 'flex';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (nextView === 'party') {
    partyCtrl?.open?.();
  }
  if (nextView === 'players') {
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  if (nextView === 'lobby' && state.ecoMode) {
    requestAnimationFrame(() => renderStaticAll());
  }
}

// ==================== DOCK & PROGRESS ====================
function getGameStatus(gameId) {
  if (state.gameState.completedIds?.includes(gameId)) return 'done';
  if (state.gameState.sessions?.[gameId] || state.gameState.inProgressId === gameId) return 'active';
  return 'idle';
}

function renderDockAndProgress() {
  const count = state.players.length;
  document.getElementById('dockPlayersCount').textContent = `參與人員 ${count}`;

  // 顯示真實前 3 位參與人員的去背頭像在懸浮 Liquid Glass Dock 裡
  const dockAvatars = document.getElementById('dockAvatars');
  dockAvatars.innerHTML = state.players.slice(0, 3).map(p => {
    const src = getAvatarSrc(p);
    return `<span class="dock-avatar-mini">${src ? `<img src="${src}" alt="${p.name}" />` : p.name.slice(0, 1)}</span>`;
  }).join('');

  const doneCount = GAMES.filter(g => state.gameState.completedIds.includes(g.id)).length;
  const txt = `${doneCount} / ${GAMES.length}`;
  document.getElementById('navProgressNum').textContent = txt;
  document.getElementById('mobileProgressNum').textContent = txt;
  document.getElementById('heroScoreProgress').textContent = `${doneCount} / ${GAMES.length} 關`;
  document.getElementById('heroUnlockHint').textContent = doneCount >= GAMES.length
    ? '已解鎖！點擊下方揭曉總排行榜'
    : `尚餘 ${GAMES.length - doneCount} 關解鎖總排行榜`;

  const barsHtml = GAMES.map(g => {
    const st = getGameStatus(g.id);
    const bg = st === 'done' ? 'var(--ap-green)' : st === 'active' ? 'var(--ap-gold)' : 'var(--ap-nav-border)';
    return `<span class="progress-seg" style="background:${bg};"></span>`;
  }).join('');
  document.getElementById('navProgressBars').innerHTML = barsHtml;
  document.getElementById('mobileProgressBars').innerHTML = barsHtml;

  const unlocked = doneCount >= GAMES.length;
  const lbBtn = document.getElementById('dockLeaderboardBtn');
  const lbIcon = document.getElementById('dockLockIcon');
  const lbLabel = document.getElementById('dockLeaderboardLabel');
  if (unlocked) {
    lbIcon.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.3 6.9.6-5.2 4.6 1.6 6.8L12 16.8 5.8 20.3l1.6-6.8-5.2-4.6 6.9-.6z"/></svg>`;
    lbLabel.textContent = '揭曉總排行榜';
    lbBtn.style.background = 'linear-gradient(135deg, #D70015, #B91C1C)';
    lbBtn.style.color = '#FFFFFF';
  } else {
    lbIcon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
    lbLabel.textContent = '總排行榜';
    lbBtn.style.background = 'transparent';
    lbBtn.style.color = 'var(--ap-muted)';
  }
}

// ==================== LOBBY BENTO GRID ====================
function renderLobbyGrid() {
  const grid = document.getElementById('bentoGrid');
  grid.innerHTML = GAMES.map(g => {
    const st = getGameStatus(g.id);
    const isDarkSurface = state.theme === 'dark' ? true : g.darkCard;
    const bg = (state.theme === 'dark' && g.darkBgOverride) ? g.darkBgOverride : g.bg;
    const textColor = isDarkSurface ? '#F8F8FA' : '#1D1D1F';
    const subColor = isDarkSurface ? 'rgba(245,245,247,0.82)' : '#525257';
    const pillBg = isDarkSurface ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.06)';
    const glassCls = isDarkSurface ? 'seamless-glass-dark' : 'seamless-glass-light';
    const glowCls = isDarkSurface ? 'seamless-left-glow-dark' : 'seamless-left-glow-light';

    const statusBadge = st === 'done'
      ? `<span class="card-status" style="background: rgba(48,209,88,0.22); color: ${isDarkSurface ? '#6EE7B7' : '#166534'};">✓ 已完成</span>`
      : st === 'active'
      ? `<span class="card-status" style="background: rgba(245,158,11,0.22); color: ${isDarkSurface ? '#FDE68A' : '#92400E'};">● 進行中</span>`
      : `<span class="card-status" style="background: ${pillBg}; color: ${subColor};">尚未挑戰</span>`;

    return `
      <article data-game-id="${g.id}" class="flagship-card ${g.spanClass}" style="background:${bg}; color:${textColor};">
        <div class="card-clip-layer">
          <canvas data-three-id="${g.id}" class="card-3d-canvas"></canvas>
          <div class="${glassCls}"></div>
          <div class="${glowCls}"></div>
        </div>

        <div class="card-top">
          <span class="display-num card-eyebrow" style="color:${subColor};">${g.code} · ${g.category}</span>
          ${statusBadge}
        </div>

        <div class="card-bottom">
          <div class="card-title-wrap">
            <h2 class="display-title card-title">${g.name}</h2>
            <p class="display-sub card-tagline" style="color:${subColor};">${g.tagline}</p>
          </div>
        </div>
      </article>
    `;
  }).join('');

  // 用 IntersectionObserver 追蹤可視範圍內的卡片畫布（零 layout reflow）
  visibleCardCanvases.clear();
  if (cardObserver) cardObserver.disconnect();
  if ('IntersectionObserver' in window) {
    cardObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) visibleCardCanvases.add(entry.target);
        else visibleCardCanvases.delete(entry.target);
      });
    }, { rootMargin: '80px 0px' });
    grid.querySelectorAll('canvas[data-three-id]').forEach(cv => cardObserver.observe(cv));
  } else {
    grid.querySelectorAll('canvas[data-three-id]').forEach(cv => visibleCardCanvases.add(cv));
  }

  grid.querySelectorAll('.flagship-card').forEach(card => {
    const id = card.dataset.gameId;
    const entry = getThreeScene(id);
    card.addEventListener('mouseenter', () => {
      markInteraction();
      if (entry) entry.targetHover = 1;
    });
    card.addEventListener('mouseleave', () => {
      markInteraction();
      if (entry) { entry.targetHover = 0; entry.px = 0; entry.py = 0; }
    });
    card.addEventListener('mousemove', (e) => {
      markInteraction();
      const r = card.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${nx * 100}%`);
      card.style.setProperty('--my', `${ny * 100}%`);
      if (entry) {
        entry.px = (nx - 0.5) * 2;
        entry.py = (ny - 0.5) * 2;
      }
    });
    card.addEventListener('click', () => openGameModal(id));
  });
}

// ==================== GAME DETAIL MODAL ====================
function openGameModal(id) {
  const g = GAMES.find(item => item.id === id);
  if (!g) return;
  state.activeModalGameId = id;
  const entry = getThreeScene(id);
  if (entry) { entry.dragX = 0; entry.dragY = 0; }

  const modal = document.getElementById('gameModal');
  const banner = document.getElementById('gmBanner');
  const isDark = state.theme === 'dark' ? true : g.darkCard;
  banner.style.background = (state.theme === 'dark' && g.darkBgOverride) ? g.darkBgOverride : g.bg;
  banner.style.color = isDark ? '#F5F5F7' : '#1D1D1F';

  const codeEl = document.getElementById('gmCode');
  codeEl.textContent = `${g.code} · ${g.category}`;
  codeEl.style.background = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.07)';
  codeEl.style.color = isDark ? '#FFFFFF' : '#1D1D1F';

  const glassEl = document.getElementById('gmGlass');
  glassEl.className = isDark ? 'seamless-glass-dark' : 'seamless-glass-light';
  glassEl.style.borderRadius = '0';

  document.getElementById('gmTitle').textContent = g.name;
  document.getElementById('gmTagline').textContent = g.tagline;
  document.getElementById('gmDesc').textContent = g.desc;
  document.getElementById('gmMetaPills').innerHTML = g.meta
    .map(m => `<span class="modal-pill">${m}</span>`).join('');

  modal.classList.add('is-open');
  markInteraction();
  if (state.ecoMode) {
    requestAnimationFrame(() => renderSceneToCanvas(id, modalCanvas, true, 0));
  }
}

function closeGameModal() {
  state.activeModalGameId = null;
  document.getElementById('gameModal').classList.remove('is-open');
  if (state.ecoMode) stopLoop();
}

// 360° Drag inside game modal
const modalCanvas = document.getElementById('modal3dCanvas');
let dragging = false, lastX = 0, lastY = 0;
modalCanvas.addEventListener('pointerdown', e => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  modalCanvas.setPointerCapture(e.pointerId);
  markInteraction();
});
modalCanvas.addEventListener('pointermove', e => {
  if (!dragging || !state.activeModalGameId) return;
  const entry = getThreeScene(state.activeModalGameId);
  if (!entry) return;
  entry.dragX += (e.clientX - lastX) * 0.014;
  entry.dragY = Math.max(-0.9, Math.min(0.9, entry.dragY + (e.clientY - lastY) * 0.012));
  lastX = e.clientX;
  lastY = e.clientY;
  markInteraction();
});
modalCanvas.addEventListener('pointerup', () => { dragging = false; });

// ==================== BACKGROUND CHRISTMAS BOKEH, SNOW & RENDER LOOP ====================
const snowCanvas = document.getElementById('snowCanvas');
const snowCtx = snowCanvas.getContext('2d');

// 柔和聖誕燈串散景（頂部微景深光點：香檳金／聖誕紅／松針綠）
const bokehLights = [
  { x: 0.08, y: 0.07, r: 58, hue: 'gold', phase: 0.2 },
  { x: 0.19, y: 0.13, r: 42, hue: 'green', phase: 1.4 },
  { x: 0.31, y: 0.06, r: 46, hue: 'gold', phase: 2.5 },
  { x: 0.48, y: 0.10, r: 52, hue: 'crimson', phase: 3.1 },
  { x: 0.66, y: 0.06, r: 44, hue: 'gold', phase: 0.9 },
  { x: 0.79, y: 0.12, r: 56, hue: 'green', phase: 2.1 },
  { x: 0.92, y: 0.08, r: 48, hue: 'crimson', phase: 4.0 },
  { x: 0.90, y: 0.84, r: 68, hue: 'gold', phase: 1.8 },
  { x: 0.10, y: 0.86, r: 64, hue: 'green', phase: 3.6 }
];

// 雙層飄雪與四芒金星微粒
const flakes = Array.from({ length: 48 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 0.9 + Math.random() * 2.2,
  vy: 0.00022 + Math.random() * 0.00042,
  vx: (Math.random() - 0.5) * 0.00022,
  a: 0.18 + Math.random() * 0.42,
  phase: Math.random() * Math.PI * 2,
  kind: Math.random() > 0.84 ? 'star' : (Math.random() > 0.72 ? 'gold' : 'snow')
}));

let bgTime = 0;

function resizeSnow() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  snowCanvas.width = Math.round(window.innerWidth * dpr);
  snowCanvas.height = Math.round(window.innerHeight * dpr);
  snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (state.ecoMode) renderStaticAll();
}

function drawFourPointStar(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x, y, x + size, y);
  ctx.quadraticCurveTo(x, y, x, y + size);
  ctx.quadraticCurveTo(x, y, x - size, y);
  ctx.quadraticCurveTo(x, y, x, y - size);
  ctx.fill();
}

function drawBackgroundFrame(stepMotion = true) {
  if (stepMotion) bgTime += 0.015;
  const w = window.innerWidth;
  const h = window.innerHeight;
  snowCtx.clearRect(0, 0, w, h);

  // 1. 柔焦聖誕燈光散景（深色模式明顯呈現，淺色模式輕柔點綴）
  const bokehBoost = state.theme === 'dark' ? 1 : 0.35;
  bokehLights.forEach(b => {
    const pulse = 0.72 + Math.sin(bgTime * 0.85 + b.phase) * 0.28;
    const bx = b.x * w + Math.sin(bgTime * 0.35 + b.phase) * 10;
    const by = b.y * h + Math.cos(bgTime * 0.3 + b.phase) * 6;
    const grad = snowCtx.createRadialGradient(bx, by, 0, bx, by, b.r);
    if (b.hue === 'gold') {
      grad.addColorStop(0, `rgba(245, 208, 122, ${0.14 * pulse * bokehBoost})`);
      grad.addColorStop(0.5, `rgba(218, 168, 72, ${0.05 * pulse * bokehBoost})`);
    } else if (b.hue === 'crimson') {
      grad.addColorStop(0, `rgba(225, 42, 68, ${0.13 * pulse * bokehBoost})`);
      grad.addColorStop(0.5, `rgba(180, 20, 42, ${0.045 * pulse * bokehBoost})`);
    } else {
      grad.addColorStop(0, `rgba(48, 209, 118, ${0.12 * pulse * bokehBoost})`);
      grad.addColorStop(0.5, `rgba(18, 128, 74, ${0.04 * pulse * bokehBoost})`);
    }
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    snowCtx.fillStyle = grad;
    snowCtx.beginPath();
    snowCtx.arc(bx, by, b.r, 0, Math.PI * 2);
    snowCtx.fill();
  });

  // 2. 飄雪與香檳金星屑
  flakes.forEach(f => {
    if (stepMotion) {
      f.y += f.vy;
      f.x += f.vx + Math.sin(bgTime * 0.6 + f.phase) * 0.00008;
      if (f.y > 1.04) { f.y = -0.04; f.x = Math.random(); }
      if (f.x < -0.04) f.x = 1.04;
      if (f.x > 1.04) f.x = -0.04;
    }

    const fx = f.x * w;
    const fy = f.y * h;
    const twinkle = 0.65 + Math.sin(bgTime * 1.8 + f.phase) * 0.35;

    if (f.kind === 'star') {
      const starColor = state.theme === 'light'
        ? `rgba(180, 131, 39, ${f.a * 0.55 * twinkle})`
        : `rgba(248, 220, 146, ${f.a * 0.85 * twinkle})`;
      drawFourPointStar(snowCtx, fx, fy, 3.2 + f.r * 1.1, starColor);
    } else {
      snowCtx.beginPath();
      snowCtx.arc(fx, fy, f.r, 0, Math.PI * 2);
      if (state.theme === 'light') {
        snowCtx.fillStyle = f.kind === 'gold'
          ? `rgba(180, 131, 39, ${f.a * 0.45})`
          : `rgba(120, 132, 148, ${f.a * 0.30})`;
      } else {
        snowCtx.fillStyle = f.kind === 'gold'
          ? `rgba(245, 208, 122, ${f.a * 0.62 * twinkle})`
          : `rgba(255, 255, 255, ${f.a * 0.48})`;
      }
      snowCtx.fill();
    }
  });
}

// 省電模式：僅渲染一次高質感靜態 3D 與雪景快照，常駐 0% GPU/CPU
function renderStaticAll() {
  drawBackgroundFrame(false);
  if (state.view === 'lobby') {
    const heroCanvas = document.getElementById('hero3dCanvas');
    if (heroCanvas && heroCanvas.clientWidth > 0) {
      renderSceneToCanvas('hero', heroCanvas, false, 0.5);
    }
    document.querySelectorAll('canvas[data-three-id]').forEach(cv => {
      renderSceneToCanvas(cv.dataset.threeId, cv, false, 0.5);
    });
  } else if (state.view === 'game') {
    const stageCv = document.getElementById('geHero3dCanvas');
    if (stageCv && stageCv.clientWidth > 0 && stageCv.dataset.stageThreeId) {
      renderSceneToCanvas(stageCv.dataset.stageThreeId, stageCv, false, 0.5);
    }
  }
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function startLoop() {
  if (!rafId && !document.hidden && !state.ecoMode) {
    lastFrameTime = 0;
    rafId = requestAnimationFrame(animateLoop);
  }
}

function animateLoop(now) {
  rafId = null;
  if (document.hidden) return;

  const isInteracting = dragging || (now - lastInteractionTime < 1200);
  const playerModalOpen = document.getElementById('playerModal')?.classList.contains('is-open')
    || document.getElementById('liveQrModal')?.classList.contains('is-open');

  // 省電模式下僅於拖曳 3D 彈窗時短暫運行，停手即停止迴圈
  if (state.ecoMode) {
    if (state.activeModalGameId && isInteracting) {
      renderSceneToCanvas(state.activeModalGameId, modalCanvas, true, 0.5);
      rafId = requestAnimationFrame(animateLoop);
    }
    return;
  }

  // 自適應節能幀率：互動時 60fps 絲滑跟隨；閒置自動降頻至 30fps（省下約 50% GPU 功耗）
  const minInterval = isInteracting ? 15 : 32;
  if (lastFrameTime && (now - lastFrameTime) < minInterval) {
    rafId = requestAnimationFrame(animateLoop);
    return;
  }
  lastFrameTime = now;

  // 若彈窗開啟，暫停背景雪景與大廳 3D 卡片渲染，把算力留給前景彈窗
  if (state.activeModalGameId) {
    renderSceneToCanvas(state.activeModalGameId, modalCanvas, true);
    rafId = requestAnimationFrame(animateLoop);
    return;
  }

  if (playerModalOpen) {
    rafId = requestAnimationFrame(animateLoop);
    return;
  }

  drawBackgroundFrame(true);

  if (state.view === 'lobby') {
    const heroCanvas = document.getElementById('hero3dCanvas');
    if (heroCanvas && heroCanvas.clientWidth > 0) {
      renderSceneToCanvas('hero', heroCanvas, false);
    }

    visibleCardCanvases.forEach(cv => {
      renderSceneToCanvas(cv.dataset.threeId, cv, false);
    });
  } else if (state.view === 'game') {
    const stageCv = document.getElementById('geHero3dCanvas');
    if (stageCv && stageCv.clientWidth > 0 && stageCv.dataset.stageThreeId) {
      renderSceneToCanvas(stageCv.dataset.stageThreeId, stageCv, false);
    }
  }

  rafId = requestAnimationFrame(animateLoop);
}

// ==================== BOOTSTRAP ====================
async function boot() {
  initThreeStage();

  const [rosterRes, gameState] = await Promise.all([
    loadPlayers(),
    loadGameState()
  ]);

  state.players = rosterRes.players;
  state.playersSource = rosterRes.source;
  state.gameState = gameState;

  // ==================== LIVE QR & FIREBASE SYNC ====================
  let liveRoomId = getSavedRoomId();
  let liveOnline = false;

  function updateLiveStatusUi(statusText, mode) {
    const dot = document.getElementById('liveSyncDot');
    const pill = document.getElementById('liveQrStatusPill');
    if (dot) {
      dot.classList.toggle('is-online', mode === 'online');
      dot.classList.toggle('is-offline', mode === 'offline');
    }
    if (pill) {
      pill.textContent = statusText;
      pill.classList.toggle('is-online', mode === 'online');
      pill.classList.toggle('is-offline', mode === 'offline');
    }
  }

  function renderLiveQrModalContent() {
    const url = buildPlayerJoinUrl(liveRoomId);
    const codeEl = document.getElementById('liveQrRoomCode');
    const inputEl = document.getElementById('liveQrUrlInput');
    const svgWrap = document.getElementById('liveQrSvgWrap');
    if (codeEl) codeEl.textContent = liveRoomId;
    if (inputEl) inputEl.value = url;
    if (svgWrap) {
      if (typeof window.qrcode === 'function') {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        svgWrap.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
      } else {
        svgWrap.textContent = url;
      }
    }
  }

  async function syncLiveBoard(announce = false) {
    updateLiveStatusUi('同步中…', 'syncing');
    const ok = await publishLiveBoard(liveRoomId, state.players, state.gameState);
    liveOnline = ok;
    if (ok) {
      updateLiveStatusUi('即時連線中', 'online');
      if (announce) showToast(`已同步最新分數到房間 ${liveRoomId}`);
    } else {
      updateLiveStatusUi('離線模式', 'offline');
      if (announce) showToast('目前無法連上雲端，已維持本機正常運作');
    }
    return ok;
  }

  function openLiveQrModal() {
    renderLiveQrModalContent();
    document.getElementById('liveQrModal')?.classList.add('is-open');
    syncLiveBoard(false);
  }

  function closeLiveQrModal() {
    document.getElementById('liveQrModal')?.classList.remove('is-open');
  }

  const playersCtrl = createPlayersController({
    getState: () => state,
    setState: (patch) => Object.assign(state, patch),
    onPlayersUpdated: () => {
      playersCtrl.render();
      renderDockAndProgress();
      syncLiveBoard(false);
    },
    showToast
  });

  // Christmas BGM Audio Controller + iOS Control Center Popover
  const musicPill = document.getElementById('btnMusicPill');
  const musicPillText = document.getElementById('musicPillText');
  const musicPopover = document.getElementById('musicPopover');
  const musicNowTitle = document.getElementById('musicNowTitle');
  const musicNowSub = document.getElementById('musicNowSub');
  const musicPlayIcon = document.getElementById('musicPlayIcon');
  const musicVolSlider = document.getElementById('musicVolSlider');
  const musicVolPct = document.getElementById('musicVolPct');
  const musicTrackList = document.getElementById('musicTrackList');
  let musicHasStartedOnce = false;

  const audioCtrl = createAudioController({
    showToast,
    onStateChange: ({ isPlaying, volume, trackIndex, track, tracks }) => {
      musicPill.classList.toggle('is-playing', isPlaying);
      musicPillText.textContent = isPlaying ? track.title : '開啟聖誕音樂';
      musicNowTitle.textContent = track.title;
      musicNowSub.textContent = track.subtitle;
      const pct = Math.round(volume * 100);
      musicVolSlider.value = String(pct);
      musicVolPct.textContent = `${pct}%`;

      musicPlayIcon.innerHTML = isPlaying
        ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.5"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.5"/></svg>`
        : `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="margin-left:2px;"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;

      musicTrackList.innerHTML = tracks.length > 1 ? tracks.map((t, i) => `
        <button type="button" class="music-track-item ${i === trackIndex ? 'is-active' : ''}" data-track-idx="${i}">
          <div style="min-width:0;">
            <div style="font-size:13px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t.title}</div>
            <div style="font-size:12px; color:var(--ap-muted);">${t.subtitle}</div>
          </div>
          <span style="font-size:12px; font-weight:700; flex-shrink:0;">${i === trackIndex && isPlaying ? '播放中' : (i === trackIndex ? '已選' : '')}</span>
        </button>
      `).join('') : '';

      musicTrackList.querySelectorAll('[data-track-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          musicHasStartedOnce = true;
          audioCtrl.selectTrack(parseInt(btn.dataset.trackIdx, 10), true);
        });
      });
    }
  });

  // 預設網頁開啟即嘗試自動播放；若瀏覽器阻擋自動播放，於首次點擊／觸控畫面時無縫自動啟動
  let autoUnlockBound = false;
  function clearAutoUnlock() {
    if (!autoUnlockBound) return;
    autoUnlockBound = false;
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  }
  function onFirstGesture(e) {
    if (e.target?.closest?.('#btnMusicPlayPause')) {
      clearAutoUnlock();
      return;
    }
    clearAutoUnlock();
    musicHasStartedOnce = true;
    if (!audioCtrl.getState().isPlaying) {
      audioCtrl.play({ silent: true });
    }
  }
  audioCtrl.play({ silent: true }).then((ok) => {
    if (ok) {
      musicHasStartedOnce = true;
    } else {
      autoUnlockBound = true;
      window.addEventListener('pointerdown', onFirstGesture, true);
      window.addEventListener('keydown', onFirstGesture, true);
    }
  });

  function setMusicPopoverOpen(open) {
    musicPopover.classList.toggle('is-open', open);
    musicPill.setAttribute('aria-expanded', String(open));
  }

  musicPill.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = musicPopover.classList.contains('is-open');
    if (!musicHasStartedOnce && !audioCtrl.getState().isPlaying) {
      musicHasStartedOnce = true;
      audioCtrl.play();
      setMusicPopoverOpen(true);
    } else {
      setMusicPopoverOpen(!isOpen);
    }
  });

  document.getElementById('btnMusicPlayPause')?.addEventListener('click', () => {
    clearAutoUnlock();
    musicHasStartedOnce = true;
    audioCtrl.toggle();
  });
  document.getElementById('btnMusicPrev')?.addEventListener('click', () => {
    musicHasStartedOnce = true;
    audioCtrl.prevTrack();
  });
  document.getElementById('btnMusicNext')?.addEventListener('click', () => {
    musicHasStartedOnce = true;
    audioCtrl.nextTrack();
  });
  musicVolSlider.addEventListener('input', (e) => {
    audioCtrl.setVolume(Number(e.target.value) / 100);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.music-menu-wrap')) {
      setMusicPopoverOpen(false);
    }
  });

  let gameEngine = null;
  const voiceCtrl = createVoiceController({
    onDuckBgm: (duck) => audioCtrl.setDucked(duck),
    onStatusChange: (vState) => gameEngine?.syncVoiceUi?.(vState),
    showToast
  });

  gameEngine = createGameEngine({
    getState: () => state,
    getRoomId: () => liveRoomId,
    openLiveQrModal,
    voiceCtrl,
    music: audioCtrl,
    onSaveSession: async (gameId, sessionData) => {
      state.gameState.sessions = state.gameState.sessions || {};
      state.gameState.sessions[gameId] = sessionData;
      if (!state.gameState.completedIds.includes(gameId)) {
        state.gameState.inProgressId = gameId;
      }
      await saveGameState(state.gameState);
      renderLobbyGrid();
      renderDockAndProgress();
    },
    onCommitResult: async (gameId, settlement) => {
      const nextState = structuredClone(state.gameState);
      // 1. 標記該關已完成（不重複累加）
      if (!nextState.completedIds.includes(gameId)) {
        nextState.completedIds.push(gameId);
      }
      if (nextState.inProgressId === gameId) {
        nextState.inProgressId = null;
      }
      nextState.results = nextState.results || {};
      nextState.results[gameId] = {
        committedAt: new Date().toISOString(),
        entries: settlement.entries,
        playerResults: settlement.playerResults,
        ...(settlement.caseReport ? {caseReport:settlement.caseReport} : {}),
        ...(settlement.clownReport ? {clownReport:settlement.clownReport} : {}),
        ...(settlement.arenaReport ? {arenaReport:settlement.arenaReport} : {}),
        ...(settlement.snowReport ? {snowReport:settlement.snowReport} : {}),
        ...(settlement.memoryReport ? {memoryReport:settlement.memoryReport} : {}),
        ...(settlement.puzzleReport ? {puzzleReport:settlement.puzzleReport} : {})
      };

      // 2. 依字串 id 更新每位玩家的本關積分紀錄（覆寫該關，避免重複加總）
      const updatedPlayers = state.players.map(p => {
        const res = settlement.playerResults[p.id];
        if (!res) return p;
        return {
          ...p,
          scores: {
            ...(p.scores || {}),
            [gameId]: {
              role: res.role,
              rank: res.rank,
              points: res.points,
              rawScore: res.rawScore,
              teamName: res.teamName,
              hostId: res.hostId
            }
          }
        };
      });
      state.players = await commitRound(nextState, updatedPlayers, state.playersSource);
      state.gameState = nextState;

      playersCtrl.render();
      renderLobbyGrid();
      renderDockAndProgress();
      syncLiveBoard(false);
      switchView('lobby');
      showToast(`GAME ${gameId} 已完成結算並寫入個人積分！`);
    },
    onExitToLobby: () => {
      renderLobbyGrid();
      renderDockAndProgress();
      switchView('lobby');
    },
    showToast
  });

  // Lobby Blurred Memory Photo Slideshow (6 photos, smooth crossfade)
  const bgSlides = Array.from(document.querySelectorAll('#lobbyBgSlideshow .lobby-bg-slide'));
  if (bgSlides.length === 2) {
    const bgUrls = [1, 2, 3, 4, 5, 6].map(n => `./assets/bg/bg-${n}.jpg`);
    let bgIdx = 0;
    let activeLayer = 0;
    setInterval(() => {
      if (document.hidden || state.view !== 'lobby' || state.ecoMode) return;
      const nextIdx = (bgIdx + 1) % bgUrls.length;
      const nextUrl = bgUrls[nextIdx];
      const pre = new Image();
      pre.onload = () => {
        const nextLayer = 1 - activeLayer;
        bgSlides[nextLayer].style.backgroundImage = `url('${nextUrl}')`;
        bgSlides[nextLayer].classList.add('is-active');
        bgSlides[activeLayer].classList.remove('is-active');
        activeLayer = nextLayer;
        bgIdx = nextIdx;
      };
      pre.src = nextUrl;
    }, 7000);
  }

  applyTheme(state.theme);
  renderDockAndProgress();
  playersCtrl.render();

  partyCtrl = createPartyController({
    getState: () => state,
    getRoomId: () => liveRoomId,
    openLiveQrModal,
    showToast
  });

  // Global bindings
  document.getElementById('btnBackLobby').addEventListener('click', () => switchView('lobby'));
  document.getElementById('dockLobbyBtn').addEventListener('click', () => switchView('lobby'));
  document.getElementById('dockPlayersBtn').addEventListener('click', () => switchView('players'));
  document.getElementById('dockPartyBtn')?.addEventListener('click', () => switchView('party'));
  document.getElementById('dockLeaderboardBtn').addEventListener('click', () => {
    const remaining = GAMES.filter(g => !state.gameState.completedIds.includes(g.id)).length;
    if (remaining > 0) {
      showToast(`尚餘 ${remaining} 關未完成，六關全數結束後自動解鎖總排行榜`);
    } else {
      openStandings(state, showToast);
    }
  });

  document.getElementById('btnEcoToggle').addEventListener('click', () => {
    applyEcoMode(!state.ecoMode, true);
  });
  document.getElementById('btnLiveQr')?.addEventListener('click', openLiveQrModal);
  document.getElementById('liveQrCloseBtn')?.addEventListener('click', closeLiveQrModal);
  document.getElementById('liveQrModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'liveQrModal') closeLiveQrModal();
  });
  document.getElementById('btnCopyJoinUrl')?.addEventListener('click', async () => {
    const url = buildPlayerJoinUrl(liveRoomId);
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製手機連線連結！');
    } catch {
      const inp = document.getElementById('liveQrUrlInput');
      inp?.select();
      document.execCommand?.('copy');
      showToast('已複製手機連線連結！');
    }
  });
  document.getElementById('btnForceSyncLive')?.addEventListener('click', () => {
    syncLiveBoard(true);
  });
  document.getElementById('btnNewLiveRoom')?.addEventListener('click', async () => {
    if (!confirm('要開一個全新房間代碼嗎？原本舊房間的 QR 連結會失效。')) return;
    liveRoomId = saveRoomId(generateRoomCode());
    renderLiveQrModalContent();
    updateLiveStatusUi('建立中…', 'syncing');
    const ok = await resetLiveRoom(liveRoomId, state.players, state.gameState);
    updateLiveStatusUi(ok ? '即時連線中' : '離線模式', ok ? 'online' : 'offline');
    showToast(ok ? `已開啟新房間 ${liveRoomId}！` : '已切換房間代碼（目前離線）');
  });

  // 啟動時自動同步一次目前分數與名單到雲端房間（失敗時靜默降級為本機模式）
  syncLiveBoard(false);
  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    applyTheme(state.theme === 'light' ? 'dark' : 'light');
  });
  document.getElementById('btnFullscreen').addEventListener('click', toggleFullscreen);
  document.getElementById('gmCloseBtn').addEventListener('click', closeGameModal);
  document.getElementById('gameModal').addEventListener('click', (e) => {
    if (e.target.id === 'gameModal') closeGameModal();
  });
  document.getElementById('gmStartBtn').addEventListener('click', () => {
    const targetId = state.activeModalGameId;
    closeGameModal();
    if (!targetId) return;
    switchView('game');
    gameEngine.openGame(targetId);
  });

  // 背景分頁自動暫停所有 WebGL 與 Canvas 動畫，切回再恢復
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else startLoop();
  });

  resizeSnow();
  window.addEventListener('resize', resizeSnow, { passive: true });
  applyEcoMode(state.ecoMode, false);
}

boot();
