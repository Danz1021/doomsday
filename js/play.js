import { subscribeRoom, submitGame05Sheet } from './live-sync.js';

const GAME_CODES = ['01', '02', '03', '04', '05', '06'];

const els = {
  liveDot: document.getElementById('playLiveDot'),
  roomBadge: document.getElementById('playRoomBadge'),
  meBtn: document.getElementById('playMeBtn'),
  meAvatar: document.getElementById('playMeAvatar'),
  meName: document.getElementById('playMeName'),
  roomJoinCard: document.getElementById('roomJoinCard'),
  roomJoinForm: document.getElementById('roomJoinForm'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  loadingCard: document.getElementById('loadingCard'),
  loadingTitle: document.getElementById('loadingTitle'),
  loadingSub: document.getElementById('loadingSub'),
  identityView: document.getElementById('identityView'),
  identityGrid: document.getElementById('identityGrid'),
  companionView: document.getElementById('companionView'),
  tabBoard: document.getElementById('tabBoard'),
  tabExam: document.getElementById('tabExam'),
  examLiveTag: document.getElementById('examLiveTag'),
  panelBoard: document.getElementById('panelBoard'),
  panelExam: document.getElementById('panelExam'),
  boardProgressText: document.getElementById('boardProgressText'),
  boardUpdatedText: document.getElementById('boardUpdatedText'),
  boardList: document.getElementById('boardList'),
  examContent: document.getElementById('examContent'),
  toast: document.getElementById('playToast')
};

const state = {
  roomId: '',
  roomData: null,
  meId: '',
  activeTab: 'board', // 'board' | 'exam'
  pickingIdentity: false,
  expandedPlayerId: null,
  draftAnswers: {},
  submitting: false,
  lastExamRenderKey: ''
};

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 2500);
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function draftKey() {
  return `doomsday_g05_draft_${state.roomId}_${state.meId}`;
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(draftKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

function saveDraft() {
  try {
    localStorage.setItem(draftKey(), JSON.stringify(state.draftAnswers));
  } catch {}
}

function getPlayers() {
  const raw = state.roomData?.players;
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') return Object.values(raw);
  return [];
}

function getMePlayer() {
  return getPlayers().find(p => p.id === state.meId) || null;
}

function avatarHtml(p) {
  if (p?.avatar) return `<img src="${esc(p.avatar)}" alt="${esc(p.name)}" />`;
  return esc((p?.name || '?').slice(0, 1));
}

function updateHeaderIdentity() {
  const me = getMePlayer();
  if (!me) {
    els.meBtn.hidden = true;
    return;
  }
  els.meBtn.hidden = false;
  els.meAvatar.innerHTML = avatarHtml(me);
  els.meName.textContent = me.name;
}

function renderIdentityPicker() {
  const players = getPlayers();
  els.identityGrid.innerHTML = players.map(p => `
    <button type="button" class="id-card ${p.id === state.meId ? 'is-selected' : ''}" data-pick-id="${esc(p.id)}">
      <span class="id-avatar">${avatarHtml(p)}</span>
      <span>${esc(p.name)}</span>
    </button>
  `).join('');

  els.identityGrid.querySelectorAll('[data-pick-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.meId = btn.dataset.pickId;
      state.pickingIdentity = false;
      try { localStorage.setItem(`doomsday_player_me_${state.roomId}`, state.meId); } catch {}
      // Merge server submission (if any) with local draft
      const serverAns = state.roomData?.submissions05?.[state.meId]?.answers || {};
      state.draftAnswers = { ...serverAns, ...loadDraft() };
      state.lastExamRenderKey = '';
      updateHeaderIdentity();
      renderView();
      showToast(`已切換為 ${getMePlayer()?.name || state.meId}`);
    });
  });
}

function renderBoard() {
  const meta = state.roomData?.meta || {};
  const completedCount = Number(meta.completedCount || 0);
  const totalGames = Number(meta.totalGames || 6);
  els.boardProgressText.textContent = `已完成 ${completedCount} / ${totalGames} 關`;
  if (meta.updatedAt) {
    const t = new Date(meta.updatedAt);
    els.boardUpdatedText.textContent = `更新 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`;
  }

  const sorted = [...getPlayers()].sort((a, b) => {
    const ptsDiff = (Number(b.totalPoints) || 0) - (Number(a.totalPoints) || 0);
    if (ptsDiff !== 0) return ptsDiff;
    const winDiff = (Number(b.wins) || 0) - (Number(a.wins) || 0);
    if (winDiff !== 0) return winDiff;
    return String(a.id).localeCompare(String(b.id));
  });

  let lastKey = '';
  let currentRank = 0;
  const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };

  els.boardList.innerHTML = sorted.map((p, idx) => {
    const key = `${Number(p.totalPoints) || 0}_${Number(p.wins) || 0}`;
    if (key !== lastKey) {
      currentRank = idx + 1;
      lastKey = key;
    }
    const isMe = p.id === state.meId;
    const expanded = state.expandedPlayerId === p.id;
    const rankLabel = medals[currentRank] || `#${currentRank}`;
    const perGame = p.perGame || {};

    return `
      <div class="board-row ${isMe ? 'is-me' : ''}">
        <button type="button" class="board-row-main" data-toggle-player="${esc(p.id)}">
          <span class="board-rank ${currentRank <= 3 ? 'is-top' : ''}">${rankLabel}</span>
          <span class="board-avatar">${avatarHtml(p)}</span>
          <div class="board-info">
            <div class="board-name-row">
              <span class="board-name">${esc(p.name)}</span>
              ${isMe ? '<span class="board-me-tag">我</span>' : ''}
            </div>
            <div class="board-meta">第一名 ${Number(p.wins) || 0} 次 · 點擊查看各關得分</div>
          </div>
          <div class="board-pts">
            <div class="board-pts-num">${Number(p.totalPoints) || 0}</div>
            <div class="board-pts-unit">總分</div>
          </div>
        </button>
        <div class="board-breakdown" ${expanded ? '' : 'hidden'}>
          ${GAME_CODES.map(gid => {
            const g = perGame[gid];
            const pts = g && g.role !== 'rest' ? `+${Number(g.points) || 0}` : '—';
            return `<div class="bd-chip"><span>G${gid}</span><strong>${pts}</strong></div>`;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');

  els.boardList.querySelectorAll('[data-toggle-player]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.togglePlayer;
      state.expandedPlayerId = state.expandedPlayerId === pid ? null : pid;
      renderBoard();
    });
  });
}

function getDuplicateNames(answers) {
  const counts = {};
  for (let i = 0; i < 15; i++) {
    const v = answers[String(i)] || '';
    if (!v) continue;
    counts[v] = (counts[v] || 0) + 1;
  }
  return Object.keys(counts).filter(k => counts[k] > 1);
}

function renderExam(force = false) {
  const g5 = state.roomData?.game05 || { status: 'idle' };
  const mySub = state.roomData?.submissions05?.[state.meId] || null;
  const isOpen = g5.status === 'open';
  const isLocked = g5.status === 'locked';

  els.examLiveTag.hidden = !isOpen;

  const renderKey = JSON.stringify({
    status: g5.status,
    version: g5.version || '',
    choices: g5.choices || [],
    submittedAt: mySub?.submittedAt || 0,
    meId: state.meId
  });

  if (!force && renderKey === state.lastExamRenderKey) {
    updateExamClockOnly();
    return;
  }
  state.lastExamRenderKey = renderKey;

  if (!isOpen && !isLocked) {
    els.examContent.innerHTML = `
      <div class="play-card play-center">
        <div style="font-size:44px;">⛄</div>
        <h2 class="play-h2">等待主持人開啟 GAME 05</h2>
        <p class="play-desc">當大螢幕進入「一個眼神就把你電暈」並開始倒數時，這頁會自動跳出 15 題雪人考卷，作答完可直接線上交卷！</p>
      </div>
    `;
    return;
  }

  if (isLocked) {
    const finalAns = mySub?.answers || state.draftAnswers || {};
    els.examContent.innerHTML = `
      <div class="play-card">
        <div class="play-kicker">TIME UP · LOCKED</div>
        <h2 class="play-h2">🔒 已停止作答並收卷！</h2>
        <p class="play-desc">${mySub ? '系統已收到你的考卷，請看大螢幕揭曉解答與 −10 分隱藏懲罰！' : '主持人已提前收卷。以下顯示你剛才填寫的紀錄：'}</p>
        <div class="exam-locked-list">
          ${Array.from({ length: 15 }, (_, i) => `
            <div class="exam-locked-item">
              <small>#${String(i + 1).padStart(2, '0')}</small>
              <strong>${esc(finalAns[String(i)] || '（空白）')}</strong>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    return;
  }

  // Open exam state
  const choices = Array.isArray(g5.choices) ? g5.choices : [];
  if (mySub?.answers && Object.keys(state.draftAnswers).length === 0) {
    state.draftAnswers = { ...mySub.answers };
  }

  const filledCount = Array.from({ length: 15 }, (_, i) => state.draftAnswers[String(i)]).filter(Boolean).length;
  const dupNames = getDuplicateNames(state.draftAnswers);
  const subTimeStr = mySub?.submittedAt
    ? (() => {
        const d = new Date(mySub.submittedAt);
        return `✅ 已於 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')} 交卷（收卷前仍可修改重送）`;
      })()
    : '尚未送出考卷，填完記得按下方按鈕交卷！';

  els.examContent.innerHTML = `
    <div class="exam-banner">
      <div class="exam-top">
        <div>
          <div class="play-kicker">GAME 05 · 雪夜偵查</div>
          <div style="font-size:18px; font-weight:900; margin-top:2px;">15 題眼神辨識考卷</div>
        </div>
        <div id="examClock" class="exam-clock">--:--</div>
      </div>
      <div id="examProgress" class="exam-progress">已作答 ${filledCount} / 15 題（答對 +1、答錯或空白 −1）</div>
      <div id="examDupWarn" class="exam-warn" ${dupNames.length ? '' : 'hidden'}>
        ⚠️ 注意：你重複選了「${esc(dupNames.join('、'))}」，每個人只會出現一次喔！
      </div>
    </div>

    <div class="exam-list">
      ${Array.from({ length: 15 }, (_, i) => {
        const curVal = state.draftAnswers[String(i)] || '';
        const isDup = curVal && dupNames.includes(curVal);
        return `
          <div class="exam-row ${isDup ? 'is-dup' : ''}" data-row-idx="${i}">
            <span class="exam-num">#${String(i + 1).padStart(2, '0')}</span>
            <select class="exam-select" data-q-idx="${i}" aria-label="第 ${i + 1} 題答案">
              <option value="">— 選擇人名 —</option>
              ${choices.map(c => `<option value="${esc(c)}" ${curVal === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
        `;
      }).join('')}
    </div>

    <div class="exam-submit-bar">
      <button id="btnSubmitExam" type="button" class="exam-submit-btn">
        ${mySub ? '📤 更新並重新送出考卷' : '📤 送出我的 15 題考卷'}
      </button>
      <div id="examSubStatus" class="exam-sub-status">${subTimeStr}</div>
    </div>
  `;

  els.examContent.querySelectorAll('.exam-select').forEach(sel => {
    sel.addEventListener('change', () => {
      state.draftAnswers[sel.dataset.qIdx] = sel.value;
      saveDraft();
      updateExamMetaOnly();
    });
  });

  document.getElementById('btnSubmitExam')?.addEventListener('click', async () => {
    if (state.submitting) return;
    state.submitting = true;
    const btn = document.getElementById('btnSubmitExam');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '送出中…';
    }
    try {
      const payload = {};
      for (let i = 0; i < 15; i++) {
        payload[String(i)] = state.draftAnswers[String(i)] || '';
      }
      await submitGame05Sheet(state.roomId, state.meId, payload);
      showToast('✅ 考卷已成功送出給主持人！');
    } catch {
      showToast('送出失敗，請檢查網路後再試一次');
    } finally {
      state.submitting = false;
      state.lastExamRenderKey = '';
      renderExam(true);
    }
  });

  updateExamClockOnly();
}

function updateExamMetaOnly() {
  const filledCount = Array.from({ length: 15 }, (_, i) => state.draftAnswers[String(i)]).filter(Boolean).length;
  const dupNames = getDuplicateNames(state.draftAnswers);
  const prog = document.getElementById('examProgress');
  if (prog) prog.textContent = `已作答 ${filledCount} / 15 題（答對 +1、答錯或空白 −1）`;
  const warn = document.getElementById('examDupWarn');
  if (warn) {
    warn.hidden = dupNames.length === 0;
    if (dupNames.length) {
      warn.textContent = `⚠️ 注意：你重複選了「${dupNames.join('、')}」，每個人只會出現一次喔！`;
    }
  }
  els.examContent.querySelectorAll('.exam-row').forEach(row => {
    const idx = row.dataset.rowIdx;
    const val = state.draftAnswers[idx] || '';
    row.classList.toggle('is-dup', Boolean(val && dupNames.includes(val)));
  });
}

function updateExamClockOnly() {
  const clockEl = document.getElementById('examClock');
  if (!clockEl) return;
  const g5 = state.roomData?.game05;
  if (!g5 || g5.status !== 'open') return;
  if (!g5.until) {
    clockEl.textContent = '暫停中';
    clockEl.classList.remove('is-urgent');
    return;
  }
  const sec = Math.max(0, Math.ceil((g5.until - Date.now()) / 1000));
  clockEl.textContent = formatClock(sec);
  clockEl.classList.toggle('is-urgent', sec <= 15);
}

function setActiveTab(tab) {
  state.activeTab = tab;
  els.tabBoard.classList.toggle('is-active', tab === 'board');
  els.tabBoard.setAttribute('aria-selected', String(tab === 'board'));
  els.tabExam.classList.toggle('is-active', tab === 'exam');
  els.tabExam.setAttribute('aria-selected', String(tab === 'exam'));
  els.panelBoard.hidden = tab !== 'board';
  els.panelExam.hidden = tab !== 'exam';
}

function renderView() {
  if (!state.roomId) {
    els.roomJoinCard.hidden = false;
    els.loadingCard.hidden = true;
    els.identityView.hidden = true;
    els.companionView.hidden = true;
    return;
  }

  els.roomJoinCard.hidden = true;
  if (!state.roomData || getPlayers().length === 0) {
    els.loadingCard.hidden = false;
    els.identityView.hidden = true;
    els.companionView.hidden = true;
    return;
  }

  els.loadingCard.hidden = true;
  updateHeaderIdentity();

  if (!state.meId || !getMePlayer() || state.pickingIdentity) {
    els.identityView.hidden = false;
    els.companionView.hidden = true;
    renderIdentityPicker();
    return;
  }

  els.identityView.hidden = true;
  els.companionView.hidden = false;
  renderBoard();
  renderExam(false);
}

function connectRoom(roomId) {
  state.roomId = roomId.trim().toUpperCase();
  els.roomBadge.textContent = `房間 ${state.roomId}`;

  try {
    state.meId = localStorage.getItem(`doomsday_player_me_${state.roomId}`) || '';
  } catch {}
  if (state.meId) {
    state.draftAnswers = loadDraft();
  }

  renderView();

  subscribeRoom(
    state.roomId,
    (data) => {
      state.roomData = data;
      if (data) {
        els.liveDot.classList.add('is-online');
        els.roomBadge.textContent = `房間 ${state.roomId} · 即時連線`;
      } else {
        els.liveDot.classList.remove('is-online');
        els.loadingTitle.textContent = `找不到房間 ${state.roomId}`;
        els.loadingSub.textContent = '請確認主持人已開啟網頁並同步房間，或重新掃描最新 QR Code。';
      }
      renderView();
    },
    () => {
      els.liveDot.classList.remove('is-online');
      els.loadingTitle.textContent = '連線發生問題';
      els.loadingSub.textContent = '請檢查手機網路連線後重新整理頁面。';
    }
  );
}

// Event bindings
els.roomJoinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = els.roomCodeInput.value.trim().toUpperCase();
  if (!code) return;
  const u = new URL(window.location.href);
  u.searchParams.set('room', code);
  window.history.replaceState({}, '', u.toString());
  connectRoom(code);
});

els.meBtn.addEventListener('click', () => {
  state.pickingIdentity = !state.pickingIdentity;
  renderView();
});

els.tabBoard.addEventListener('click', () => setActiveTab('board'));
els.tabExam.addEventListener('click', () => setActiveTab('exam'));

setInterval(updateExamClockOnly, 250);

// Boot
const params = new URLSearchParams(window.location.search);
const initialRoom = params.get('room') || '';
if (initialRoom) {
  connectRoom(initialRoom);
} else {
  els.roomBadge.textContent = '請輸入房間代碼';
  renderView();
}
