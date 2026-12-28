import {
  subscribeRoom,
  submitGame05Sheet,
  submitUndercoverVote,
  pressNunchiButton,
  submitGame04Order,
  submitGame04Bonus
} from './live-sync.js';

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
  tabParty: document.getElementById('tabParty'),
  examLiveTag: document.getElementById('examLiveTag'),
  partyLiveTag: document.getElementById('partyLiveTag'),
  panelBoard: document.getElementById('panelBoard'),
  panelExam: document.getElementById('panelExam'),
  panelParty: document.getElementById('panelParty'),
  boardProgressText: document.getElementById('boardProgressText'),
  boardUpdatedText: document.getElementById('boardUpdatedText'),
  boardList: document.getElementById('boardList'),
  examContent: document.getElementById('examContent'),
  partyContent: document.getElementById('partyContent'),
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
  lastExamRenderKey: '',
  g4Order: [],
  g4Swap: null,
  g4BonusPick: null,
  g4LastOtIdx: -1,
  wordRevealed: false,
  lastUcRoundId: 0,
  localNunchiPressedRound: 0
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

function renderGame04Sheet(g4) {
  const teams = Array.isArray(g4.teams) ? g4.teams : [];
  const teamIdx = teams.findIndex(t => Array.isArray(t.memberIds) && t.memberIds.includes(state.meId));
  const myTeam = teamIdx >= 0 ? teams[teamIdx] : null;
  const mePlayer = getMePlayer();
  const subs04 = state.roomData?.submissions04 || {};

  if (g4.status === 'clock') {
    els.examContent.innerHTML = `
      <div class="play-card play-center">
        <div style="font-size:44px;">📸</div>
        <div class="play-kicker">GAME 04 · 友情排序</div>
        <h2 class="play-h2">5 分鐘討論計時中</h2>
        <p class="play-desc">請先專心在桌面排好 15 張照片（不可偷查相簿）！時間到後這頁會自動開啟兩隊隊長手機交卷。</p>
        ${myTeam ? `<div class="g4-team-pill" style="background:${esc(myTeam.color || '#e11d48')};">你的隊伍：${esc(myTeam.name)}</div>` : ''}
      </div>
    `;
    return;
  }

  if (!myTeam) {
    els.examContent.innerHTML = `
      <div class="play-card play-center">
        <div style="font-size:44px;">👀</div>
        <div class="play-kicker">GAME 04 · 友情排序</div>
        <h2 class="play-h2">兩隊隊長填寫答案中</h2>
        <p class="play-desc">你在本關為場邊／寄生身分，待兩隊隊長送出排序後，看大螢幕一起揭曉回憶！</p>
      </div>
    `;
    return;
  }

  if (g4.status === 'enter') {
    const codes = Array.isArray(g4.codes) ? g4.codes : [];
    const teamSub = subs04.main?.[`team_${teamIdx}`] || null;
    if (state.g4Order.length === 0 && Array.isArray(teamSub?.order) && teamSub.order.length) {
      state.g4Order = [...teamSub.order];
    }
    const ready = state.g4Order.length === codes.length && codes.length > 0;

    els.examContent.innerHTML = `
      <div class="play-card">
        <div class="play-kicker">GAME 04 · 隊長交卷（15 題）</div>
        <h2 class="play-h2">由最早（01）到最近（15）點選代碼</h2>
        <div class="g4-team-pill" style="background:${esc(myTeam.color || '#e11d48')};">代表隊伍：${esc(myTeam.name)}（${state.g4Order.length} / ${codes.length}）</div>
        <p class="play-desc">每隊推派隊長送出即可；點擊兩個已填格子可交換順序。</p>

        <div class="g4-slots">
          ${codes.map((_, j) => `
            <button type="button" class="g4-slot ${state.g4Swap === j ? 'is-swap' : ''}" data-g4-slot="${j}">
              <small>${String(j + 1).padStart(2, '0')}</small>
              <span>${esc(state.g4Order[j] || '·')}</span>
            </button>
          `).join('')}
        </div>

        <div class="g4-pad">
          ${codes.map(c => `
            <button type="button" class="g4-key" data-g4-key="${esc(c)}" ${state.g4Order.includes(c) ? 'disabled' : ''}>${esc(c)}</button>
          `).join('')}
        </div>

        <div class="g4-tools">
          <button type="button" class="g4-tool-btn" id="btnG4Undo" ${state.g4Order.length ? '' : 'disabled'}>⌫ 撤回一張</button>
          <button type="button" class="g4-tool-btn" id="btnG4Clear" ${state.g4Order.length ? '' : 'disabled'}>↺ 清空重排</button>
        </div>

        <button type="button" class="exam-submit-btn" id="btnG4Submit" ${ready ? '' : 'disabled'}>
          ${teamSub ? `📤 更新「${esc(myTeam.name)}」15 題排序` : `📤 代表「${esc(myTeam.name)}」送出 15 題排序`}
        </button>
        ${teamSub ? `<div class="exam-sub-status" style="margin-top:8px;">✅ 本隊已由 ${esc(teamSub.byName || '隊員')} 送出（大螢幕鎖定前仍可修改）</div>` : ''}
      </div>
    `;

    els.examContent.querySelectorAll('[data-g4-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const c = btn.dataset.g4Key;
        if (!state.g4Order.includes(c) && state.g4Order.length < codes.length) {
          state.g4Order.push(c);
          state.g4Swap = null;
          state.lastExamRenderKey = '';
          renderGame04Sheet(g4);
        }
      });
    });

    els.examContent.querySelectorAll('[data-g4-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        const j = Number(btn.dataset.g4Slot);
        if (!state.g4Order[j]) { state.g4Swap = null; return renderGame04Sheet(g4); }
        if (state.g4Swap === null) state.g4Swap = j;
        else if (state.g4Swap === j) state.g4Swap = null;
        else {
          [state.g4Order[state.g4Swap], state.g4Order[j]] = [state.g4Order[j], state.g4Order[state.g4Swap]];
          state.g4Swap = null;
        }
        renderGame04Sheet(g4);
      });
    });

    document.getElementById('btnG4Undo')?.addEventListener('click', () => {
      state.g4Order.pop();
      state.g4Swap = null;
      renderGame04Sheet(g4);
    });
    document.getElementById('btnG4Clear')?.addEventListener('click', () => {
      state.g4Order = [];
      state.g4Swap = null;
      renderGame04Sheet(g4);
    });
    document.getElementById('btnG4Submit')?.addEventListener('click', async () => {
      try {
        await submitGame04Order(state.roomId, teamIdx, [...state.g4Order], mePlayer?.name || '');
        showToast(`✅ 已代表 ${myTeam.name} 送出 15 題排序！`);
      } catch {
        showToast('送出失敗，請重試');
      }
    });
    return;
  }

  if (g4.status === 'bonus' && g4.bonus) {
    const b = g4.bonus;
    if (b.otIdx !== state.g4LastOtIdx) {
      state.g4LastOtIdx = b.otIdx;
      state.g4BonusPick = null;
    }
    const bonusSub = subs04[`bonus_${b.otIdx}`]?.[`team_${teamIdx}`] || null;
    const chosen = state.g4BonusPick ?? bonusSub?.gap ?? null;
    const mainKey = Array.isArray(b.key) ? b.key : [];

    if (b.step !== 'pick') {
      els.examContent.innerHTML = `
        <div class="play-card play-center">
          <div class="play-kicker">OVERTIME #${b.otIdx + 1}</div>
          <h2 class="play-h2">🔒 大螢幕揭曉本題結果中！</h2>
          <p class="play-desc">請看大螢幕公布插入位置與勝場！</p>
        </div>
      `;
      return;
    }

    els.examContent.innerHTML = `
      <div class="play-card">
        <div class="play-kicker">OVERTIME #${b.otIdx + 1} · 秘密選位</div>
        <h2 class="play-h2">這張照片要插在哪兩張之間？</h2>
        <div class="g4-team-pill" style="background:${esc(myTeam.color || '#e11d48')};">代表隊伍：${esc(myTeam.name)}</div>
        <div class="g4-gaps">
          ${mainKey.slice(0, Math.max(0, mainKey.length - 1)).map((id, k) => `
            <button type="button" class="g4-gap-btn ${chosen === k + 1 ? 'is-picked' : ''}" data-g4-gap="${k + 1}">
              ${esc(id)} ｜ ${esc(mainKey[k + 1])}
            </button>
          `).join('')}
        </div>
        <button type="button" class="exam-submit-btn" id="btnG4BonusSubmit" ${chosen ? '' : 'disabled'}>
          ${bonusSub ? '🔒 更新本隊秘密選位' : '🔒 鎖定送出本隊秘密選位'}
        </button>
        ${bonusSub ? `<div class="exam-sub-status" style="margin-top:8px;">✅ 已秘密鎖定送出！等待大螢幕揭曉</div>` : ''}
      </div>
    `;

    els.examContent.querySelectorAll('[data-g4-gap]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.g4BonusPick = Number(btn.dataset.g4Gap);
        renderGame04Sheet(g4);
      });
    });

    document.getElementById('btnG4BonusSubmit')?.addEventListener('click', async () => {
      if (!chosen) return;
      try {
        await submitGame04Bonus(state.roomId, b.otIdx, teamIdx, chosen, mePlayer?.name || '');
        showToast(`🔒 已秘密鎖定 ${myTeam.name} 延長賽選位！`);
      } catch {
        showToast('送出失敗，請重試');
      }
    });
  }
}

function renderExam(force = false) {
  const g4 = state.roomData?.game04 || { status: 'idle' };
  const g5 = state.roomData?.game05 || { status: 'idle' };
  const g4Active = ['clock', 'enter', 'bonus'].includes(g4.status);
  const g5Open = g5.status === 'open';
  const useG4 = g4Active && (!g5Open || (g4.updatedAt || 0) >= (g5.updatedAt || 0));

  els.examLiveTag.hidden = !(g5Open || g4.status === 'enter' || (g4.status === 'bonus' && g4.bonus?.step === 'pick'));

  if (useG4) {
    const g4Key = JSON.stringify({
      mode: 'g4',
      status: g4.status,
      bonus: g4.bonus,
      sub: state.roomData?.submissions04 || null,
      meId: state.meId
    });
    if (!force && g4Key === state.lastExamRenderKey) return;
    state.lastExamRenderKey = g4Key;
    renderGame04Sheet(g4);
    return;
  }

  const mySub = state.roomData?.submissions05?.[state.meId] || null;
  const isOpen = g5.status === 'open';
  const isLocked = g5.status === 'locked';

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
        <div style="font-size:44px;">📝</div>
        <h2 class="play-h2">等待主持人開啟線上作答</h2>
        <p class="play-desc">當大螢幕進行 <strong>GAME 04（友情排序）</strong> 或 <strong>GAME 05（一個眼神就把你電暈）</strong> 時，這頁會自動跳出對應的作答畫面！</p>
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
  els.tabParty.classList.toggle('is-active', tab === 'party');
  els.tabParty.setAttribute('aria-selected', String(tab === 'party'));
  els.panelBoard.hidden = tab !== 'board';
  els.panelExam.hidden = tab !== 'exam';
  els.panelParty.hidden = tab !== 'party';
}

function renderParty() {
  const party = state.roomData?.party?.state || { activeGame: 'none' };
  const activeGame = party.activeGame || 'none';
  els.partyLiveTag.hidden = activeGame === 'none';

  const playerById = id => getPlayers().find(p => p.id === id) || { id, name: id };

  if (activeGame === 'undercover' && party.undercover) {
    const uc = party.undercover;
    if (uc.roundId !== state.lastUcRoundId) {
      state.lastUcRoundId = uc.roundId;
      state.wordRevealed = false;
    }
    const assign = uc.assignments?.[state.meId] || null;
    const isAlive = Array.isArray(uc.aliveIds) && uc.aliveIds.includes(state.meId);
    const myVote = state.roomData?.party?.undercoverVotes?.[uc.roundId]?.[state.meId]?.targetId || '';

    if (uc.phase === 'setup' || !assign) {
      els.partyContent.innerHTML = `
        <div class="play-card play-center">
          <div style="font-size:44px;">🕵️</div>
          <h2 class="play-h2">誰是臥底 · 準備發牌</h2>
          <p class="play-desc">等待主持人按下「開始發詞」，你的專屬秘密詞彙將自動出現在這裡。</p>
        </div>
      `;
      return;
    }

    if (uc.phase === 'result') {
      const spyWon = uc.winner === 'spy';
      els.partyContent.innerHTML = `
        <div class="play-card play-center">
          <div class="play-kicker">GAME OVER</div>
          <h2 class="play-h2">${spyWon ? '🕵️ 臥底獲勝！' : '🎉 平民獲勝！'}</h2>
          <p class="play-desc">平民詞：<strong>${esc(uc.civilianWord)}</strong>　｜　臥底詞：<strong>${esc(uc.spyWord)}</strong></p>
          <p class="play-desc" style="margin-top:10px;">等待主持人開下一局…</p>
        </div>
      `;
      return;
    }

    let voteSection = '';
    if (uc.phase === 'voting' && isAlive) {
      const candidates = (uc.aliveIds || []).filter(id => id !== state.meId);
      voteSection = `
        <div class="play-card" style="margin-top:12px;">
          <div class="play-kicker">VOTING · 匿名投票</div>
          <h2 class="play-h2">你覺得誰是臥底？</h2>
          <p class="play-desc">${myVote ? `✅ 你已投給 <strong>${esc(playerById(myVote).name)}</strong>（結算前可改票）` : '點選一位玩家送出你的淘汰票：'}</p>
          <div class="party-vote-grid">
            ${candidates.map(id => {
              const p = playerById(id);
              return `
                <button type="button" class="party-vote-btn ${myVote === id ? 'is-picked' : ''}" data-uc-vote="${esc(id)}">
                  <span class="id-avatar" style="width:46px;height:46px;">${avatarHtml(p)}</span>
                  <span>${esc(p.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    els.partyContent.innerHTML = `
      <div class="play-card">
        <div class="play-kicker">UNDERCOVER · 誰是臥底</div>
        <h2 class="play-h2">${isAlive ? '你的秘密詞彙（別被偷看！）' : '☠️ 你已在本局出局'}</h2>
        <div id="btnToggleWord" class="party-word-card" role="button" tabindex="0">
          <div style="font-size:12px;color:var(--muted);">${state.wordRevealed ? '點擊隱藏詞彙' : '👁 點擊顯示我的秘密詞彙'}</div>
          <div class="party-word-text ${state.wordRevealed ? '' : 'is-masked'}">${esc(assign.word)}</div>
        </div>
        <p class="play-desc" style="text-align:center;">
          ${uc.phase === 'voting' ? (isAlive ? '👇 請在下方投出你懷疑的臥底！' : '等待存活玩家投票中…') : '輪流用一句話形容你的詞彙，不能說出詞裡的字！'}
        </p>
      </div>
      ${voteSection}
    `;

    document.getElementById('btnToggleWord')?.addEventListener('click', () => {
      state.wordRevealed = !state.wordRevealed;
      renderParty();
    });

    els.partyContent.querySelectorAll('[data-uc-vote]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const targetId = btn.dataset.ucVote;
        try {
          await submitUndercoverVote(state.roomId, uc.roundId, state.meId, targetId);
          showToast(`🗳 已投票給 ${playerById(targetId).name}`);
        } catch {
          showToast('投票失敗，請重試');
        }
      });
    });
    return;
  }

  if (activeGame === 'nunchi' && party.nunchi) {
    const nc = party.nunchi;
    const ordered = Array.isArray(nc.ordered) ? nc.ordered : [];
    const total = Array.isArray(nc.playerIds) ? nc.playerIds.length : getPlayers().length;
    const myEntry = ordered.find(o => o.id === state.meId);
    const hasPressed = Boolean(myEntry) || state.localNunchiPressedRound === nc.roundId;

    if (nc.phase === 'ready') {
      els.partyContent.innerHTML = `
        <div class="play-card play-center">
          <div style="font-size:44px;">⚡</div>
          <h2 class="play-h2">數位眼色 Game · 準備中</h2>
          <p class="play-desc">盯緊大家眼神！等主持人按下開始，按鈕會立刻亮起！</p>
        </div>
      `;
      return;
    }

    if (nc.phase === 'clash' && nc.clashPair) {
      const aName = playerById(nc.clashPair.a).name;
      const bName = playerById(nc.clashPair.b).name;
      const isMe = nc.clashPair.a === state.meId || nc.clashPair.b === state.meId;
      els.partyContent.innerHTML = `
        <div class="play-card play-center party-alert-clash">
          <div style="font-size:48px;">💥</div>
          <h2 class="play-h2" style="color:#ff8080;">強碰警報！</h2>
          <p class="play-desc" style="color:#fff;font-size:16px;font-weight:800;">${esc(aName)} ⚡ ${esc(bName)}<br>相差僅 ${nc.clashPair.diffMs}ms 同時出手！</p>
          <p class="play-desc">${isMe ? '🍺 就是你！快罰喝一杯！' : '安全逃過一劫！看大螢幕開下一局！'}</p>
        </div>
      `;
      return;
    }

    if (nc.phase === 'lastone' && nc.lastOneId) {
      const lName = playerById(nc.lastOneId).name;
      const isMe = nc.lastOneId === state.meId;
      els.partyContent.innerHTML = `
        <div class="play-card play-center">
          <div style="font-size:48px;">🐢</div>
          <h2 class="play-h2" style="color:var(--gold);">最後一位未出手：${esc(lName)}</h2>
          <p class="play-desc">${isMe ? '🍺 慢半拍就是你！快罰喝一杯！' : '全場默契過關，等待下一局！'}</p>
        </div>
      `;
      return;
    }

    els.partyContent.innerHTML = `
      <div class="play-card play-center">
        <div class="play-kicker">LIVE · 目前已出手 ${ordered.length} / ${total}</div>
        <div class="nunchi-btn-wrap">
          <button id="btnNunchiPress" type="button" class="nunchi-big-btn ${hasPressed ? 'is-pressed' : ''}" ${hasPressed ? 'disabled' : ''}>
            ${hasPressed ? `✅ 已出手<br><span style="font-size:18px;">${myEntry ? `第 #${myEntry.seq} 位` : '傳送中…'}</span>` : '⚡ 搶先出手！'}
          </button>
          <p class="play-desc">${hasPressed ? '安全上岸！盯緊剩下的人看誰強碰！' : '抓準空檔大膽按下！與別人相差 0.45 秒內就強碰！'}</p>
        </div>
      </div>
    `;

    const pressBtn = document.getElementById('btnNunchiPress');
    if (pressBtn && !hasPressed) {
      pressBtn.addEventListener('pointerdown', async (e) => {
        e.preventDefault();
        if (state.localNunchiPressedRound === nc.roundId) return;
        state.localNunchiPressedRound = nc.roundId;
        pressBtn.disabled = true;
        pressBtn.classList.add('is-pressed');
        pressBtn.innerHTML = '✅ 已出手<br><span style="font-size:18px;">傳送中…</span>';
        try {
          await pressNunchiButton(state.roomId, nc.roundId, state.meId);
        } catch {
          state.localNunchiPressedRound = 0;
          showToast('連線失敗，請再按一次');
          renderParty();
        }
      });
    }
    return;
  }

  if (activeGame === 'wheel' && party.wheel) {
    const wh = party.wheel;
    const res = wh.lastResult;
    const icon = wh.spinning ? '🎡' : (res?.type === 'lucky' ? '🍀' : (res?.type === 'double' ? '💥' : '🍻'));
    els.partyContent.innerHTML = `
      <div class="play-card play-center ${res?.type === 'double' ? 'party-alert-clash' : ''}">
        <div style="font-size:48px;">${icon}</div>
        <div class="play-kicker">FATE WHEEL · 命運懲罰輪盤</div>
        <h2 class="play-h2">${wh.spinning ? `${esc(wh.targetName)} 正在轉動輪盤…` : (res ? esc(res.label) : '等待大螢幕轉動輪盤')}</h2>
        ${wh.multiplier > 1 ? `<div class="g4-team-pill" style="background:#9333ea;">🔥 目前倍率 ×${wh.multiplier} DOUBLE！</div>` : ''}
        <p class="play-desc" style="margin-top:10px;">
          ${wh.spinning ? '全場屏息以待！幸運空杯還是悲劇大杯？' : (res ? `${esc(res.targetName)}：${esc(res.desc)}` : '幸運空杯＝直接跳過免喝；悲劇大杯＝杯數 DOUBLE 再轉一次！')}
        </p>
      </div>
    `;
    return;
  }

  els.partyContent.innerHTML = `
    <div class="play-card play-center">
      <div style="font-size:44px;">🍻</div>
      <h2 class="play-h2">續攤小遊戲待機中</h2>
      <p class="play-desc">等主持人從底部點開「🍻 續攤遊戲（誰是臥底／數位眼色 Game／命運懲罰輪盤）」後，這頁會自動同步開局！</p>
    </div>
  `;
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
  renderParty();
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
els.tabParty.addEventListener('click', () => setActiveTab('party'));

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
