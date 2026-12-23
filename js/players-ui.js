import { GAMES } from './games-data.js';
import {
  savePlayers,
  resetPlayersToLocalSeed,
  fileToAvatarDataUrl
} from './storage.js';

const FALLBACK_COLORS = [
  '#D70015', '#166534', '#B48327', '#1E40AF',
  '#7C3AED', '#0F766E', '#BE123C', '#9A3412'
];

// 12 套可重用角色視覺主題（純抽象視覺樣式，不含任何個人隱私資料）
export const CARD_THEMES = {
  mastermind: {
    label: '緋紅金冠（主謀風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18h20l-2-11-5 5-3-7-3 7-5-5-2 11z"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 86h76l-8-46-20 20-10-28-10 28-20-20-8 46z"/><circle cx="60" cy="24" r="4" fill="currentColor"/><circle cx="30" cy="36" r="3" fill="currentColor"/><circle cx="90" cy="36" r="3" fill="currentColor"/></svg>`
  },
  trojan: {
    label: '琥珀警戒（引路風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9.5 9.5l5 5"/><path d="M14.5 9.5l-5 5"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><path d="M24 30L92 98M44 22L98 76M22 50L72 100" stroke-linecap="round"/><circle cx="66" cy="54" r="28" stroke-dasharray="6 6"/></svg>`
  },
  starlight: {
    label: '櫻粉星月（幸運風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/><path d="M19 3v4"/><path d="M21 5h-4"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M68 24a28 28 0 1 0 30 36 22 22 0 1 1-30-36z"/><path d="M88 22l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="currentColor"/><circle cx="38" cy="32" r="2.5" fill="currentColor"/></svg>`
  },
  mystic: {
    label: '星夜羅盤（命理風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="62" cy="58" r="42"/><circle cx="62" cy="58" r="30" stroke-dasharray="4 5"/><circle cx="62" cy="58" r="14"/><path d="M62 10v96M14 58h96M28 24l68 68M96 24L28 92" opacity="0.6"/></svg>`
  },
  sunbeam: {
    label: '暖陽蜜柑（元氣風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><circle cx="64" cy="56" r="18"/><path d="M64 14v16M64 82v16M22 56h16M90 56h16M34 26l11 11M83 75l11 11M94 26L83 37M45 75L34 86" stroke-linecap="round"/></svg>`
  },
  zenmaster: {
    label: '松墨玉青（沉穩風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c4-4 6-8 6-12a6 6 0 1 0-12 0c0 4 2 8 6 12z"/><circle cx="12" cy="10" r="2"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="66" cy="58" r="14"/><circle cx="66" cy="58" r="28" stroke-dasharray="14 8"/><circle cx="66" cy="58" r="42" stroke-dasharray="20 12"/></svg>`
  },
  thunder: {
    label: '電光深藍（金句風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><polygon points="68 16 34 64 62 64 54 104 92 52 64 52 68 16" stroke-linejoin="round"/><path d="M22 44c6-8 12-8 18 0M86 76c6 8 12 8 18 0" stroke-linecap="round" opacity="0.65"/></svg>`
  },
  spinner: {
    label: '競速鈷藍（陀螺風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/><path d="M12 8v4l3 2"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><path d="M62 18a42 42 0 0 1 40 30M102 68a42 42 0 0 1-50 32M22 66a42 42 0 0 1 28-46" stroke-linecap="round"/><path d="M62 32a28 28 0 0 1 26 20M88 64a28 28 0 0 1-34 22M36 62a28 28 0 0 1 18-30" stroke-linecap="round"/><circle cx="62" cy="58" r="8"/></svg>`
  },
  rookie: {
    label: '薄荷電競（新人風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4"/><circle cx="15" cy="11" r="1" fill="currentColor"/><circle cx="17.5" cy="13" r="1" fill="currentColor"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><rect x="18" y="34" width="84" height="50" rx="18"/><path d="M36 59h20M46 49v20" stroke-linecap="round"/><circle cx="76" cy="54" r="4" fill="currentColor"/><circle cx="86" cy="64" r="4" fill="currentColor"/></svg>`
  },
  destiny: {
    label: '紅藍交織（孽緣風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><circle cx="48" cy="58" r="26"/><circle cx="76" cy="58" r="26"/><path d="M62 22v10M62 84v10" stroke-linecap="round" opacity="0.6"/></svg>`
  },
  legend: {
    label: '尊榮流金（主角光環）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="62 14 72 44 104 44 78 62 88 92 62 74 36 92 46 62 20 44 52 44" stroke-linejoin="round"/><circle cx="62" cy="58" r="46" stroke-dasharray="4 6" opacity="0.65"/></svg>`
  },
  guardian: {
    label: '玫瑰微醺（看護風）',
    icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M12 8v5M9.5 10.5h5"/></svg>`,
    watermark: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2"><path d="M62 94S24 72 24 44a20 20 0 0 1 38-9 20 20 0 0 1 38 9c0 28-38 50-38 50z"/><path d="M62 42v24M50 54h24" stroke-linecap="round"/></svg>`
  }
};

const THEME_KEYS = Object.keys(CARD_THEMES);

function resolveThemeKey(player, idx) {
  if (player.cardTheme && CARD_THEMES[player.cardTheme]) return player.cardTheme;
  return THEME_KEYS[idx % THEME_KEYS.length];
}

export function getAvatarSrc(player) {
  if (player.avatarDataUrl) return player.avatarDataUrl;
  if (player.avatar) return `./${player.avatar.replace(/^\.?\//, '')}`;
  return '';
}

function getFallbackColor(id) {
  const n = parseInt(id, 10) || 0;
  return FALLBACK_COLORS[n % FALLBACK_COLORS.length];
}

function statusMeta(status) {
  if (status === 'rest') return { label: '本輪休息', cls: 'is-rest', dot: '#D97706' };
  if (status === 'absent') return { label: '未出席', cls: '', dot: '#8E8E93' };
  return { label: '出席中', cls: 'is-active', dot: '#22C55E' };
}

export function createPlayersController({ getState, setState, onPlayersUpdated, showToast }) {
  let editingId = null;
  let pendingAvatarDataUrl = '';
  let isNewPlayer = false;

  const gridEl = document.getElementById('playersGrid');
  const statsEl = document.getElementById('rosterStats');
  const modalEl = document.getElementById('playerModal');
  const prevBtn = document.getElementById('btnPlayersPrev');
  const nextBtn = document.getElementById('btnPlayersNext');

  // Horizontal carousel arrows + desktop mouse-wheel glide for tablet/desktop
  function updateCarouselArrows() {
    if (!gridEl || !prevBtn || !nextBtn) return;
    const maxScroll = gridEl.scrollWidth - gridEl.clientWidth;
    const hasOverflow = maxScroll > 8;
    prevBtn.style.display = hasOverflow ? 'flex' : 'none';
    nextBtn.style.display = hasOverflow ? 'flex' : 'none';
    prevBtn.disabled = gridEl.scrollLeft <= 6;
    nextBtn.disabled = gridEl.scrollLeft >= maxScroll - 6;
  }
  prevBtn?.addEventListener('click', () => {
    gridEl.scrollBy({ left: -Math.max(280, gridEl.clientWidth * 0.72), behavior: 'smooth' });
  });
  nextBtn?.addEventListener('click', () => {
    gridEl.scrollBy({ left: Math.max(280, gridEl.clientWidth * 0.72), behavior: 'smooth' });
  });
  gridEl?.addEventListener('scroll', updateCarouselArrows, { passive: true });
  gridEl?.addEventListener('wheel', (e) => {
    if (window.innerWidth >= 768 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      const maxScroll = gridEl.scrollWidth - gridEl.clientWidth;
      if (maxScroll > 8) {
        e.preventDefault();
        gridEl.scrollLeft += e.deltaY;
      }
    }
  }, { passive: false });
  window.addEventListener('resize', updateCarouselArrows);

  const mHero = document.getElementById('pmHero');
  const mWatermark = document.getElementById('pmWatermark');
  const mAvatarImg = document.getElementById('pmAvatarImg');
  const mAvatarFallback = document.getElementById('pmAvatarFallback');
  const mIdBadge = document.getElementById('pmIdBadge');
  const mTitle = document.getElementById('pmTitle');
  const mPersonaBadge = document.getElementById('pmPersonaBadge');
  const mBioQuote = document.getElementById('pmBioQuote');
  const mInputId = document.getElementById('pmInputId');
  const mInputName = document.getElementById('pmInputName');
  const mInputTitle = document.getElementById('pmInputTitle');
  const mInputBio = document.getElementById('pmInputBio');
  const mInputTheme = document.getElementById('pmInputTheme');
  const mStatusBtns = Array.from(document.querySelectorAll('[data-pm-status]'));
  const mRecords = document.getElementById('pmRecords');
  const mDeleteBtn = document.getElementById('pmDeleteBtn');
  const mAvatarFile = document.getElementById('pmAvatarFile');
  const importPackInput = document.getElementById('importPackInput');

  // Populate theme select options
  mInputTheme.innerHTML = THEME_KEYS.map(k => `<option value="${k}">${CARD_THEMES[k].label}</option>`).join('');

  let currentEditStatus = 'active';

  function applyModalThemePreview(themeKey) {
    const t = CARD_THEMES[themeKey] || CARD_THEMES.mastermind;
    mHero.className = `contact-hero contact-hero-themed theme-${themeKey}`;
    mWatermark.innerHTML = t.watermark;
    const titleVal = mInputTitle.value.trim();
    if (titleVal) {
      mPersonaBadge.style.display = 'inline-flex';
      mPersonaBadge.innerHTML = `${t.icon}<span>${titleVal}</span>`;
    } else {
      mPersonaBadge.style.display = 'none';
    }
    const bioVal = mInputBio.value.trim();
    mBioQuote.textContent = bioVal ? `「${bioVal}」` : '';
    mBioQuote.style.display = bioVal ? 'block' : 'none';
  }

  function setModalAvatarPreview(src, name, id) {
    if (src) {
      mAvatarImg.src = src;
      mAvatarImg.style.display = 'block';
      mAvatarFallback.style.display = 'none';
      mAvatarImg.onerror = () => {
        mAvatarImg.style.display = 'none';
        mAvatarFallback.style.display = 'flex';
        mAvatarFallback.textContent = (name || id || '?').slice(0, 1);
        mAvatarFallback.style.background = getFallbackColor(id);
      };
    } else {
      mAvatarImg.style.display = 'none';
      mAvatarFallback.style.display = 'flex';
      mAvatarFallback.textContent = (name || id || '?').slice(0, 1);
      mAvatarFallback.style.background = getFallbackColor(id);
    }
  }

  function updateStatusSegmentUI(status) {
    currentEditStatus = status;
    mStatusBtns.forEach(btn => {
      btn.classList.toggle('is-selected', btn.dataset.pmStatus === status);
    });
  }

  function render() {
    const { players, gameState } = getState();
    const activeCount = players.filter(p => p.status === 'active').length;
    const restCount = players.filter(p => p.status === 'rest').length;
    const allDone = (gameState.completedIds?.length || 0) >= GAMES.length;

    statsEl.innerHTML = `
      <div class="stat-tile">
        <div class="stat-label">總名單人數</div>
        <div class="stat-value">${players.length}<span class="stat-unit">人</span></div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">目前出席可參賽</div>
        <div class="stat-value" style="color: var(--ap-green);">${activeCount}<span class="stat-unit">人</span></div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">休息／暫離</div>
        <div class="stat-value" style="color: var(--ap-gold);">${restCount}<span class="stat-unit">人</span></div>
      </div>
    `;

    gridEl.innerHTML = players.map((p, idx) => {
      const st = statusMeta(p.status);
      const src = getAvatarSrc(p);
      const themeKey = resolveThemeKey(p, idx);
      const theme = CARD_THEMES[themeKey];
      const playedGames = Object.keys(p.scores || {}).length;
      const totalPts = Object.values(p.scores || {}).reduce((acc, v) => acc + (Number(v?.points) || 0), 0);

      return `
        <article class="player-card theme-${themeKey} ${p.status === 'absent' ? 'is-absent' : ''}" data-player-id="${p.id}">
          <div class="player-watermark" aria-hidden="true">${theme.watermark}</div>
          <span class="player-id-tag">#${p.id}</span>
          <span class="player-status-dot" style="background: ${st.dot};" title="${st.label}"></span>

          <div class="avatar-ring-wrap">
            <div class="avatar-stage">
              ${src
                ? `<img src="${src}" alt="${p.name}" loading="lazy" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                   <div class="avatar-fallback" style="display:none; background:${getFallbackColor(p.id)};">${p.name.slice(0, 1)}</div>`
                : `<div class="avatar-fallback" style="background:${getFallbackColor(p.id)};">${p.name.slice(0, 1)}</div>`
              }
            </div>
            <span class="avatar-emblem" aria-hidden="true">${theme.icon}</span>
          </div>

          <h3 class="player-name">${p.name}</h3>

          ${p.title ? `<span class="player-title-pill">${p.title}</span>` : ''}
          ${p.bio ? `<p class="player-bio-preview">${p.bio}</p>` : ''}

          <div class="player-meta-row">
            <span class="player-chip ${st.cls}">${st.label}</span>
            <span class="player-chip">${allDone ? `${totalPts} 分` : `已參與 ${playedGames} 關`}</span>
          </div>
        </article>
      `;
    }).join('');

    gridEl.querySelectorAll('[data-player-id]').forEach(card => {
      card.addEventListener('click', () => openEditModal(card.dataset.playerId));
    });
    requestAnimationFrame(updateCarouselArrows);
  }

  function openEditModal(id) {
    const { players, gameState } = getState();
    const idx = players.findIndex(p => p.id === id);
    const player = players[idx];
    if (!player) return;

    const themeKey = resolveThemeKey(player, idx);
    isNewPlayer = false;
    editingId = player.id;
    pendingAvatarDataUrl = player.avatarDataUrl || '';

    mIdBadge.textContent = `編號 #${player.id}`;
    mTitle.textContent = player.name;
    mInputId.value = player.id;
    mInputId.disabled = true;
    mInputName.value = player.name;
    mInputTitle.value = player.title || '';
    mInputBio.value = player.bio || '';
    mInputTheme.value = themeKey;
    updateStatusSegmentUI(player.status || 'active');
    setModalAvatarPreview(getAvatarSrc(player), player.name, player.id);
    applyModalThemePreview(themeKey);

    const allDone = (gameState.completedIds?.length || 0) >= GAMES.length;
    mRecords.innerHTML = GAMES.map(g => {
      const rec = player.scores?.[g.id];
      const summary = rec
        ? (allDone ? `+${rec.points} 分（第 ${rec.rank} 名）` : '已完賽・總榜保密')
        : '尚未參賽';
      return `
        <div class="record-item">
          <span style="font-size:12px; font-weight:700; color:var(--ap-muted);">${g.code}</span>
          <span style="font-size:13px; font-weight:700; color:var(--ap-ink);">${g.name}</span>
          <span style="font-size:12px; color:var(--ap-muted);">${summary}</span>
        </div>
      `;
    }).join('');

    mDeleteBtn.style.display = 'inline-flex';
    modalEl.classList.add('is-open');
  }

  function openAddModal() {
    const { players } = getState();
    const maxNum = players.reduce((m, p) => Math.max(m, parseInt(p.id, 10) || 0), 0);
    const nextId = String(maxNum + 1).padStart(2, '0');
    const defaultTheme = THEME_KEYS[players.length % THEME_KEYS.length];

    isNewPlayer = true;
    editingId = null;
    pendingAvatarDataUrl = '';

    mIdBadge.textContent = '新增成員';
    mTitle.textContent = '建立新參與人員';
    mInputId.value = nextId;
    mInputId.disabled = false;
    mInputName.value = '';
    mInputTitle.value = '';
    mInputBio.value = '';
    mInputTheme.value = defaultTheme;
    updateStatusSegmentUI('active');
    setModalAvatarPreview('', '新', nextId);
    applyModalThemePreview(defaultTheme);

    mRecords.innerHTML = `<div style="grid-column:1/-1; font-size:13px; color:var(--ap-muted);">建立後即可於各關分組、寄生與計分中選擇此玩家。</div>`;
    mDeleteBtn.style.display = 'none';
    modalEl.classList.add('is-open');
    setTimeout(() => mInputName.focus(), 120);
  }

  function closeModal() {
    modalEl.classList.remove('is-open');
    mAvatarFile.value = '';
  }

  async function handleSavePlayer(e) {
    e.preventDefault();
    const { players, playersSource } = getState();
    const id = mInputId.value.trim();
    const name = mInputName.value.trim();
    const title = mInputTitle.value.trim();
    const bio = mInputBio.value.trim();
    const cardTheme = mInputTheme.value;

    if (!id || !name) {
      showToast('請填寫編號與名稱');
      return;
    }

    let nextPlayers;
    if (isNewPlayer) {
      if (players.some(p => p.id === id)) {
        showToast(`編號 #${id} 已存在，請換一個編號`);
        return;
      }
      nextPlayers = [
        ...players,
        {
          id,
          name,
          avatar: '',
          avatarDataUrl: pendingAvatarDataUrl,
          status: currentEditStatus,
          roleNote: '',
          cardTheme,
          title,
          bio,
          scores: {}
        }
      ];
    } else {
      nextPlayers = players.map(p => {
        if (p.id !== editingId) return p;
        return {
          ...p,
          name,
          title,
          bio,
          cardTheme,
          status: currentEditStatus,
          avatarDataUrl: pendingAvatarDataUrl || p.avatarDataUrl
        };
      });
    }

    const saved = await savePlayers(nextPlayers, playersSource === 'local' ? 'local' : 'custom');
    setState({ players: saved });
    onPlayersUpdated();
    closeModal();
    showToast(isNewPlayer ? `已新增「${name}」` : `已儲存「${name}」的角色卡`);
  }

  async function handleDeletePlayer() {
    const { players } = getState();
    if (Object.values(getState().gameState.sessions || {}).some(s => s.roles?.[editingId])) {
      return showToast('已有關卡使用此成員，請改為未出席');
    }
    const target = players.find(p => p.id === editingId);
    if (!target) return;
    if (!confirm(`確定要移除「#${target.id} ${target.name}」嗎？此動作無法復原。`)) return;

    const nextPlayers = players.filter(p => p.id !== editingId);
    const saved = await savePlayers(nextPlayers, 'custom');
    setState({ players: saved });
    onPlayersUpdated();
    closeModal();
    showToast(`已移除「${target.name}」`);
  }

  async function handleImportPack(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.players;
      if (!Array.isArray(list) || list.length === 0) {
        showToast('匯入失敗：找不到有效的人員陣列');
        return;
      }
      const ids = list.map(p => String(p?.id ?? '').trim());
      if (ids.some(id => !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) || new Set(ids).size !== ids.length
          || list.some(p => !String(p.name ?? '').trim())) {
        return showToast('名單需有姓名及不重複的英數編號');
      }
      const { players, gameState } = getState();
      if (Object.keys(gameState.sessions || {}).length &&
          (players.length !== ids.length || players.some(p => !ids.includes(p.id)))) {
        return showToast('已有遊戲紀錄，請使用相同編號的名單');
      }
      if (!confirm('匯入 ' + list.length + ' 位成員，取代現有名單與頭像？同編號的成績將保留。')) return;
      const merged = list.map((p,i) => ({
        ...p, id: ids[i], scores: players.find(old => old.id === ids[i])?.scores || {}
      }));
      const saved = await savePlayers(merged, 'imported');
      setState({ players: saved, playersSource: 'imported' });
      onPlayersUpdated();
      showToast(`已成功匯入 ${saved.length} 位參與人員`);
    } catch {
      showToast('匯入失敗：檔案格式不是有效的 JSON');
    } finally {
      importPackInput.value = '';
    }
  }

  async function handleResetSeed() {
    if (Object.keys(getState().gameState.sessions || {}).length) {
      return showToast('已有遊戲紀錄，請用同編號名單匯入以保留成績');
    }
    if (!confirm('確定要重新讀取專案預設的 players.json、角色設定與頭像，並覆蓋目前名單修改嗎？')) return;
    const seed = await resetPlayersToLocalSeed();
    setState({ players: seed.players, playersSource: seed.source });
    onPlayersUpdated();
    showToast(`已恢復預設名單（共 ${seed.players.length} 人）`);
  }

  // Live preview when editing theme / title / bio in modal
  mInputTheme.addEventListener('change', () => applyModalThemePreview(mInputTheme.value));
  mInputTitle.addEventListener('input', () => applyModalThemePreview(mInputTheme.value));
  mInputBio.addEventListener('input', () => applyModalThemePreview(mInputTheme.value));

  mStatusBtns.forEach(btn => {
    btn.addEventListener('click', () => updateStatusSegmentUI(btn.dataset.pmStatus));
  });

  mAvatarFile.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    pendingAvatarDataUrl = await fileToAvatarDataUrl(file, 512);
    setModalAvatarPreview(pendingAvatarDataUrl, mInputName.value, mInputId.value);
    showToast('已更新頭像預覽，按下儲存即生效');
  });

  document.getElementById('playerForm').addEventListener('submit', handleSavePlayer);
  document.getElementById('pmCloseBtn').addEventListener('click', closeModal);
  mDeleteBtn.addEventListener('click', handleDeletePlayer);
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  document.getElementById('btnAddPlayer').addEventListener('click', openAddModal);
  document.getElementById('btnImportPack').addEventListener('click', () => importPackInput.click());
  document.getElementById('btnResetPlayers').addEventListener('click', handleResetSeed);
  importPackInput.addEventListener('change', (e) => handleImportPack(e.target.files?.[0]));

  return { render };
}
