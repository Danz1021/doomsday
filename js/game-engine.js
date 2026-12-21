import {
  GAMES,
  SCORING_TABLES,
  DEFAULT_PARASITE_IDS,
  TEAM_PALETTES
} from './games-data.js';
import { getAvatarSrc } from './players-ui.js';
import {
  SFX,
  VOICE_PROFILES,
  getSavedVoiceId,
  saveVoiceId
} from './sfx-voice.js';

const STEP_TITLES = [
  '1. 開場規則',
  '2. 參賽與寄生',
  '3. 分組抽選',
  '4. 倒數計分',
  '5. 結算入帳'
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getPointsForRank(scoringType, rank, totalEntries, isTie) {
  if (scoringType === 'team2') {
    if (isTie) return SCORING_TABLES.team2.tie;
    return rank === 1 ? SCORING_TABLES.team2.win : SCORING_TABLES.team2.loss;
  }
  const table = SCORING_TABLES[scoringType] || SCORING_TABLES.solo;
  const idx = Math.min(Math.max(0, rank - 1), table.length - 1);
  return table[idx];
}

export function createGameEngine({
  getState,
  voiceCtrl,
  onSaveSession,
  onCommitResult,
  onExitToLobby,
  showToast
}) {
  const rootEl = document.getElementById('gameStageMount');

  let currentGame = null;
  let session = null;
  let swapSource = null; // { teamIdx, playerId }
  let drawAnimTimer = null;

  // Timer runtime
  let timerInterval = null;
  let timerRunning = false;
  let cue30Played = false;
  let readyGoTimeout = null;

  function stopAllRuntime() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (drawAnimTimer) { clearInterval(drawAnimTimer); drawAnimTimer = null; }
    if (readyGoTimeout) { clearTimeout(readyGoTimeout); readyGoTimeout = null; }
    timerRunning = false;
    voiceCtrl?.stop();
  }

  function createFreshSession(game, players) {
    const roles = {};
    players.forEach(p => {
      if (p.status === 'absent') {
        roles[p.id] = 'rest';
      } else if (game.defaultParasiteSuggested && DEFAULT_PARASITE_IDS.includes(p.id)) {
        roles[p.id] = 'parasite';
      } else if (p.status === 'rest') {
        roles[p.id] = 'rest';
      } else {
        roles[p.id] = 'play';
      }
    });

    return {
      gameId: game.id,
      step: 1,
      roles, // { [playerId]: 'play' | 'parasite' | 'rest' }
      parasiteHosts: {}, // { [parasiteId]: hostPlayerId }
      parasiteLocked: false,
      teamCount: game.mode === 'solo' ? 0 : (game.teamCount || 2),
      teams: [], // [{ id, name, color, soft, memberIds: [], rawScore: 0 }]
      soloScores: {}, // { [playerId]: number }
      durationSec: game.defaultSeconds || 180,
      remainingSec: game.defaultSeconds || 180,
      timeUpReached: false,
      updatedAt: new Date().toISOString()
    };
  }

  function persist() {
    if (!currentGame || !session) return;
    session.updatedAt = new Date().toISOString();
    onSaveSession?.(currentGame.id, JSON.parse(JSON.stringify(session)));
  }

  function openGame(gameId) {
    stopAllRuntime();
    const game = GAMES.find(g => g.id === gameId);
    if (!game) return;
    currentGame = game;
    swapSource = null;
    cue30Played = false;

    const { players, gameState } = getState();
    const saved = gameState.sessions?.[gameId];
    if (saved && saved.gameId === gameId) {
      session = JSON.parse(JSON.stringify(saved));
      // 補齊新加入成員的預設角色
      players.forEach(p => {
        if (!session.roles[p.id]) session.roles[p.id] = p.status === 'absent' ? 'rest' : 'play';
      });
    } else {
      session = createFreshSession(game, players);
    }

    persist();
    render();
  }

  function getActivePlayIds() {
    const { players } = getState();
    return players.filter(p => session.roles[p.id] === 'play').map(p => p.id);
  }

  function getParasiteIds() {
    const { players } = getState();
    return players.filter(p => session.roles[p.id] === 'parasite').map(p => p.id);
  }

  function getRestIds() {
    const { players } = getState();
    return players.filter(p => session.roles[p.id] === 'rest').map(p => p.id);
  }

  function playerById(id) {
    return getState().players.find(p => p.id === id) || null;
  }

  function ensureTeamsInitialized(forceRandom = false) {
    const playIds = getActivePlayIds();
    if (currentGame.mode === 'solo') {
      playIds.forEach(id => {
        if (typeof session.soloScores[id] !== 'number') session.soloScores[id] = 0;
      });
      return;
    }

    const desiredTeams = Math.max(2, Math.min(6, session.teamCount || currentGame.teamCount || 2));
    const currentMemberSet = new Set(session.teams.flatMap(t => t.memberIds));
    const sameMembers = session.teams.length === desiredTeams
      && currentMemberSet.size === playIds.length
      && playIds.every(id => currentMemberSet.has(id));

    if (!forceRandom && sameMembers) return;

    const pool = forceRandom ? shuffle(playIds) : [...playIds];
    const nextTeams = Array.from({ length: desiredTeams }, (_, i) => {
      const pal = TEAM_PALETTES[i % TEAM_PALETTES.length];
      const existing = session.teams[i];
      const defaultName = currentGame.mode === 'pairs'
        ? `第 ${i + 1} 組`
        : pal.name;
      return {
        id: `team_${i + 1}`,
        name: existing?.name || defaultName,
        color: pal.color,
        soft: pal.soft,
        memberIds: [],
        rawScore: existing?.rawScore ?? 0
      };
    });

    pool.forEach((pid, idx) => {
      nextTeams[idx % desiredTeams].memberIds.push(pid);
    });
    session.teams = nextTeams;
  }

  function computeSettlement() {
    const playIds = getActivePlayIds();
    const parasiteIds = getParasiteIds();
    const restIds = getRestIds();

    let entries = [];
    if (currentGame.mode === 'solo') {
      entries = playIds.map(pid => {
        const p = playerById(pid);
        return {
          key: pid,
          name: p?.name || pid,
          color: '#D97706',
          memberIds: [pid],
          rawScore: Number(session.soloScores[pid] ?? 0)
        };
      });
    } else {
      entries = session.teams.map(t => ({
        key: t.id,
        name: t.name,
        color: t.color,
        memberIds: [...t.memberIds],
        rawScore: Number(t.rawScore ?? 0)
      }));
    }

    // 依原始分數高到低排序（同分並列名次）
    entries.sort((a, b) => b.rawScore - a.rawScore);

    let lastScore = null;
    let currentRank = 0;
    entries.forEach((e, idx) => {
      if (lastScore === null || e.rawScore !== lastScore) {
        currentRank = idx + 1;
        lastScore = e.rawScore;
      }
      e.rank = currentRank;
    });

    // 判斷兩隊是否平手
    const isTeam2Tie = currentGame.scoringType === 'team2'
      && entries.length === 2
      && entries[0].rawScore === entries[1].rawScore;

    const playerResults = {};
    entries.forEach(e => {
      const pts = getPointsForRank(currentGame.scoringType, e.rank, entries.length, isTeam2Tie);
      e.points = pts;
      e.memberIds.forEach(pid => {
        playerResults[pid] = {
          role: 'play',
          rank: e.rank,
          points: pts,
          rawScore: e.rawScore,
          teamName: currentGame.mode === 'solo' ? '個人賽' : e.name,
          hostId: null
        };
      });
    });

    // 寄生者完全同步宿主名次與積分
    parasiteIds.forEach(pid => {
      const hostId = session.parasiteHosts[pid];
      const hostRes = hostId ? playerResults[hostId] : null;
      playerResults[pid] = hostRes
        ? {
            role: 'parasite',
            rank: hostRes.rank,
            points: hostRes.points,
            rawScore: hostRes.rawScore,
            teamName: hostRes.teamName,
            hostId
          }
        : {
            role: 'parasite',
            rank: null,
            points: 0,
            rawScore: 0,
            teamName: '未綁定宿主',
            hostId: null
          };
    });

    // 本關休息者 0 分、不受罰
    restIds.forEach(pid => {
      playerResults[pid] = {
        role: 'rest',
        rank: null,
        points: 0,
        rawScore: 0,
        teamName: '本關休息',
        hostId: null
      };
    });

    return { entries, playerResults, isTeam2Tie };
  }

  function avatarCircleHtml(player, size = 34) {
    const src = player ? getAvatarSrc(player) : '';
    const initial = player ? player.name.slice(0, 1) : '?';
    return `
      <span class="ge-avatar" style="width:${size}px; height:${size}px;">
        ${src ? `<img src="${src}" alt="${player.name}" />` : `<span>${initial}</span>`}
      </span>
    `;
  }

  function goToStep(nextStep) {
    if (nextStep === session.step) return;
    voiceCtrl?.stop();
    if (timerRunning) pauseTimer();

    // 驗證離開步驟 2 時寄生者皆有合法宿主
    if (session.step === 2 && nextStep > 2) {
      const playIds = getActivePlayIds();
      const parasites = getParasiteIds();
      if (playIds.length < 2) {
        showToast('至少需要 2 位正式參賽者才能開始遊戲');
        return;
      }
      const unbound = parasites.filter(pid => !playIds.includes(session.parasiteHosts[pid]));
      if (unbound.length > 0) {
        showToast('請先替每位寄生者選擇一位正式參賽者作為宿主');
        return;
      }
      if (parasites.length > 0 && !session.parasiteLocked) {
        session.parasiteLocked = true;
        SFX.bindLock();
        showToast('已自動鎖定本關命運寄生關係');
      }
    }

    if (nextStep >= 3) {
      ensureTeamsInitialized(false);
    }

    session.step = nextStep;
    swapSource = null;
    persist();
    SFX.click();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==================== TIMER CONTROLS ====================
  function startTimer() {
    if (timerRunning) return;
    if (session.remainingSec <= 0) {
      session.remainingSec = session.durationSec;
      session.timeUpReached = false;
      cue30Played = false;
    }
    timerRunning = true;
    renderTimerDigitsOnly();

    timerInterval = setInterval(() => {
      session.remainingSec = Math.max(0, session.remainingSec - 1);
      if (session.remainingSec === 30 && !cue30Played && session.durationSec > 35) {
        cue30Played = true;
        voiceCtrl?.playFile('./assets/audio/voice/cue-30s.mp3', '最後 30 秒提醒');
        showToast('注意！只剩下最後 30 秒！');
      } else if (session.remainingSec <= 10 && session.remainingSec >= 1) {
        SFX.urgentTick();
      } else if (session.remainingSec === 0) {
        pauseTimer();
        session.timeUpReached = true;
        SFX.timeUp();
        voiceCtrl?.playFile('./assets/audio/voice/cue-timeup.mp3', '時間到提醒');
        showToast('Time is up！請所有玩家停手，由主持人手動推進');
        persist();
        render();
        return;
      }
      renderTimerDigitsOnly();
    }, 1000);
  }

  function pauseTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    timerRunning = false;
    persist();
    renderTimerDigitsOnly();
  }

  function resetTimer() {
    pauseTimer();
    session.remainingSec = session.durationSec;
    session.timeUpReached = false;
    cue30Played = false;
    persist();
    render();
  }

  function triggerReadyGo() {
    if (timerRunning) return;
    voiceCtrl?.playFile('./assets/audio/voice/cue-ready-go.mp3', '3-2-1 GO 開場');
    const overlay = document.getElementById('geReadyOverlay');
    const numEl = document.getElementById('geReadyNum');
    if (!overlay || !numEl) {
      SFX.go();
      startTimer();
      return;
    }
    overlay.classList.add('is-open');
    const seq = ['3', '2', '1', 'GO!'];
    let idx = 0;
    const step = () => {
      numEl.textContent = seq[idx];
      if (idx < 3) SFX.urgentTick();
      else SFX.go();
      idx++;
      if (idx < seq.length) {
        readyGoTimeout = setTimeout(step, 820);
      } else {
        readyGoTimeout = setTimeout(() => {
          overlay.classList.remove('is-open');
          startTimer();
        }, 620);
      }
    };
    step();
  }

  function renderTimerDigitsOnly() {
    const clockEl = document.getElementById('geClockText');
    const ringEl = document.getElementById('geClockRing');
    const toggleBtn = document.getElementById('geBtnTimerToggle');
    if (!clockEl || !ringEl) return;

    clockEl.textContent = formatClock(session.remainingSec);
    const ratio = session.durationSec > 0 ? session.remainingSec / session.durationSec : 0;
    const circumference = 2 * Math.PI * 86;
    ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));

    let strokeColor = '#30D158';
    if (session.remainingSec <= 10) strokeColor = '#FF453A';
    else if (session.remainingSec <= 30) strokeColor = '#F5D07A';
    ringEl.style.stroke = strokeColor;
    clockEl.style.color = session.remainingSec <= 10 ? '#FF453A' : 'var(--ap-ink)';

    if (toggleBtn) {
      toggleBtn.textContent = timerRunning ? '暫停計時' : (session.remainingSec < session.durationSec && session.remainingSec > 0 ? '繼續計時' : '開始計時');
    }
  }

  // ==================== STAGE RENDERERS ====================
  function renderStep1Rules() {
    const selectedVoice = getSavedVoiceId();
    const voiceProfile = VOICE_PROFILES.find(v => v.id === selectedVoice) || VOICE_PROFILES[0];
    const vState = voiceCtrl?.getState() || {};

    return `
      <div class="ge-hero-card" style="background:${currentGame.bg}; color:#F8F8FA;">
        <div class="ge-hero-eyebrow display-num">${currentGame.code} · ${currentGame.category}</div>
        <h2 class="display-title ge-hero-title">${currentGame.name}</h2>
        <p class="display-sub ge-hero-tagline">${currentGame.tagline}</p>
        <div class="modal-pills" style="margin-top:14px;">
          ${currentGame.meta.map(m => `<span class="modal-pill" style="background:rgba(255,255,255,0.16); color:#FFF;">${m}</span>`).join('')}
        </div>
      </div>

      <div class="ge-two-col">
        <div class="ge-panel">
          <div class="ge-panel-title">遊戲規則說明</div>
          <ol class="ge-rules-list">
            ${currentGame.rules.map(r => `<li>${r}</li>`).join('')}
          </ol>
        </div>

        <div class="ge-panel">
          <div class="ge-panel-title">主持人語音旁白與聲線試聽</div>
          <p class="ge-panel-sub">播放旁白時會自動壓低聖誕背景音樂，播畢自動恢復；請試聽 3 款自然人聲並挑選後續全關卡要採用的聲線：</p>

          <div class="ge-voice-grid">
            ${VOICE_PROFILES.map(v => `
              <button type="button" class="ge-voice-chip ${v.id === selectedVoice ? 'is-selected' : ''}" data-voice-pick="${v.id}">
                <span>${v.short}</span>
                <span style="font-size:11px; opacity:0.75;">點擊試聽</span>
              </button>
            `).join('')}
          </div>

          <div class="ge-voice-controls">
            <button id="geVoicePlay" type="button" class="ap-btn ap-btn-primary">
              ${vState.playing && !vState.paused ? '暫停旁白' : (vState.paused ? '繼續旁白' : `播放試聽（${voiceProfile.short}）`)}
            </button>
            <button id="geVoiceReplay" type="button" class="ap-btn">重播</button>
            <button id="geVoiceSkip" type="button" class="ap-btn">跳過並繼續</button>
          </div>
        </div>
      </div>

      <div class="ge-footer-nav">
        <span style="font-size:13px; color:var(--ap-muted);">規則確認完畢後，進入設定本關參賽人員與命運寄生。</span>
        <button id="geNextStep" type="button" class="ap-btn ap-btn-primary" style="padding:11px 26px;">下一步：參賽與寄生 →</button>
      </div>
    `;
  }

  function renderStep2Participants() {
    const { players } = getState();
    const playIds = getActivePlayIds();
    const parasiteIds = getParasiteIds();

    const roleLabels = {
      play: { text: '正式參賽', cls: 'is-play' },
      parasite: { text: '命運寄生', cls: 'is-parasite' },
      rest: { text: '本關休息', cls: 'is-rest' }
    };

    return `
      <div class="ge-panel">
        <div class="ge-panel-head">
          <div>
            <div class="ge-panel-title">本關參賽身分確認（點擊卡片切換）</div>
            <div class="ge-panel-sub">正式參賽 ${playIds.length} 人 · 命運寄生 ${parasiteIds.length} 人 · 本關休息 ${getRestIds().length} 人</div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button id="geBtnAllPlay" type="button" class="ap-btn">全員參賽</button>
            <button id="geBtnDefaultParasite" type="button" class="ap-btn">套用預設寄生（#01・#04）</button>
          </div>
        </div>

        <div class="ge-roster-select-grid">
          ${players.map(p => {
            const role = session.roles[p.id] || 'play';
            const meta = roleLabels[role];
            return `
              <button type="button" class="ge-role-card ${meta.cls}" data-cycle-role="${p.id}" ${session.parasiteLocked ? 'disabled' : ''}>
                ${avatarCircleHtml(p, 46)}
                <div style="min-width:0; text-align:left; flex:1;">
                  <div style="font-size:14px; font-weight:800; color:var(--ap-ink); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.name}</div>
                  <div style="font-size:12px; color:var(--ap-muted);">#${p.id}</div>
                </div>
                <span class="ge-role-pill ${meta.cls}">${meta.text}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      ${parasiteIds.length > 0 ? `
        <div class="ge-panel ge-parasite-panel">
          <div class="ge-panel-head">
            <div>
              <div class="ge-panel-title">命運寄生綁定（開局鎖定・共享名次與獎懲）</div>
              <div class="ge-panel-sub">每位寄生者請點選一位「正式參賽者」作為本關宿主（允許共用宿主與跨關重選，排除自選與寄生鏈）。</div>
            </div>
            ${session.parasiteLocked
              ? `<button id="geUnlockParasite" type="button" class="ap-btn ap-btn-danger">🔓 主持人解除鎖定</button>`
              : `<button id="geLockParasite" type="button" class="ap-btn ap-btn-primary">🔒 鎖定命運綁定</button>`
            }
          </div>

          <div class="ge-parasite-list">
            ${parasiteIds.map(pid => {
              const parasite = playerById(pid);
              const chosenHostId = session.parasiteHosts[pid] || '';
              return `
                <div class="ge-parasite-row">
                  <div class="ge-parasite-who">
                    ${avatarCircleHtml(parasite, 40)}
                    <div>
                      <div style="font-size:14px; font-weight:800;">${parasite?.name || pid}</div>
                      <div style="font-size:12px; color:var(--ap-gold);">選擇本關宿主</div>
                    </div>
                  </div>
                  <div class="ge-host-chips">
                    ${playIds.map(hid => {
                      const host = playerById(hid);
                      const active = chosenHostId === hid;
                      return `
                        <button type="button" class="ge-host-chip ${active ? 'is-chosen' : ''}" data-bind-parasite="${pid}" data-bind-host="${hid}" ${session.parasiteLocked ? 'disabled' : ''}>
                          ${avatarCircleHtml(host, 24)}
                          <span>${host?.name || hid}</span>
                        </button>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <div class="ge-footer-nav">
        <button id="gePrevStep" type="button" class="ap-btn">← 上一步</button>
        <button id="geNextStep" type="button" class="ap-btn ap-btn-primary" style="padding:11px 26px;">
          ${currentGame.mode === 'solo' ? '下一步：確認個人名單 →' : '下一步：隨機／手動分組 →'}
        </button>
      </div>
    `;
  }

  function renderStep3Grouping() {
    const parasiteIds = getParasiteIds();
    const parasitesByHost = {};
    parasiteIds.forEach(pid => {
      const hid = session.parasiteHosts[pid];
      if (!hid) return;
      if (!parasitesByHost[hid]) parasitesByHost[hid] = [];
      parasitesByHost[hid].push(playerById(pid)?.name || pid);
    });

    if (currentGame.mode === 'solo') {
      const playIds = getActivePlayIds();
      return `
        <div class="ge-panel">
          <div class="ge-panel-title">本關為個人賽（共 ${playIds.length} 位正式參賽者）</div>
          <div class="ge-panel-sub">所有參賽者將獨立計分排名；有寄生的成員將自動跟隨宿主最終名次與積分。</div>
          <div class="ge-roster-select-grid" style="margin-top:16px;">
            ${playIds.map(pid => {
              const p = playerById(pid);
              const guests = parasitesByHost[pid] || [];
              return `
                <div class="ge-role-card is-play" style="cursor:default;">
                  ${avatarCircleHtml(p, 44)}
                  <div style="text-align:left; min-width:0; flex:1;">
                    <div style="font-size:14px; font-weight:800;">${p?.name || pid}</div>
                    <div style="font-size:12px; color:var(--ap-muted);">${guests.length ? `寄生：${guests.join('、')}` : `#${pid}`}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="ge-footer-nav">
          <button id="gePrevStep" type="button" class="ap-btn">← 上一步</button>
          <button id="geNextStep" type="button" class="ap-btn ap-btn-primary" style="padding:11px 26px;">下一步：倒數與計分 →</button>
        </div>
      `;
    }

    return `
      <div class="ge-panel">
        <div class="ge-panel-head">
          <div>
            <div class="ge-panel-title">隊伍分組（支援隨機抽籤＋點擊交換隊友）</div>
            <div class="ge-panel-sub">
              ${swapSource
                ? `已選取「${playerById(swapSource.playerId)?.name}」，請點選另一位成員立即互換隊伍（或再點一次取消）。`
                : '點兩位不同隊伍的成員即可交換隊友，亦可直接編輯隊名或調整組數。'}
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
            <label style="font-size:12px; color:var(--ap-muted); display:inline-flex; align-items:center; gap:6px;">
              隊數
              <select id="geTeamCountSel" class="field-select" style="width:auto; padding:6px 10px; font-size:13px;">
                ${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${session.teamCount === n ? 'selected' : ''}>${n} 組</option>`).join('')}
              </select>
            </label>
            <button id="geBtnShuffle" type="button" class="ap-btn ap-btn-primary">🎲 隨機抽籤分組</button>
          </div>
        </div>

        <div class="ge-teams-grid">
          ${session.teams.map((t, tIdx) => `
            <div class="ge-team-card" style="border-top: 3px solid ${t.color};">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <input type="text" class="ge-team-name-input" value="${t.name}" data-team-name="${tIdx}" maxlength="16" />
                <span class="nav-pill" style="background:${t.soft}; color:${t.color};">${t.memberIds.length} 人</span>
              </div>

              <div class="ge-team-members">
                ${t.memberIds.map(pid => {
                  const p = playerById(pid);
                  const guests = parasitesByHost[pid] || [];
                  const isPicked = swapSource && swapSource.playerId === pid;
                  return `
                    <button type="button" class="ge-member-chip ${isPicked ? 'is-picked' : ''}" data-swap-team="${tIdx}" data-swap-player="${pid}">
                      ${avatarCircleHtml(p, 34)}
                      <div style="text-align:left; min-width:0; flex:1;">
                        <div style="font-size:14px; font-weight:700; color:var(--ap-ink);">${p?.name || pid}</div>
                        ${guests.length ? `<div style="font-size:11px; color:var(--ap-gold);">寄生：${guests.join('、')}</div>` : ''}
                      </div>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="ge-footer-nav">
        <button id="gePrevStep" type="button" class="ap-btn">← 上一步</button>
        <button id="geNextStep" type="button" class="ap-btn ap-btn-primary" style="padding:11px 26px;">確認分組，進入計時台 →</button>
      </div>
    `;
  }

  function renderStep4TimerAndScore() {
    const circumference = 2 * Math.PI * 86;
    const ratio = session.durationSec > 0 ? session.remainingSec / session.durationSec : 0;
    const dashOffset = circumference * (1 - ratio);

    const scoreRows = currentGame.mode === 'solo'
      ? getActivePlayIds().map(pid => {
          const p = playerById(pid);
          return {
            key: pid,
            label: p?.name || pid,
            color: '#F5D07A',
            members: [p],
            score: Number(session.soloScores[pid] ?? 0)
          };
        })
      : session.teams.map(t => ({
          key: t.id,
          label: t.name,
          color: t.color,
          members: t.memberIds.map(playerById),
          score: Number(t.rawScore ?? 0)
        }));

    return `
      <div class="ge-stage-split">
        <!-- Left 60%: Keynote Countdown Clock -->
        <div class="ge-panel ge-clock-panel">
          <div class="ge-panel-title" style="text-align:center;">${currentGame.code} · 挑戰倒數計時</div>

          <div class="ge-clock-wrap">
            <svg viewBox="0 0 200 200" class="ge-clock-svg">
              <circle cx="100" cy="100" r="86" fill="none" stroke="var(--ap-pill)" stroke-width="10"/>
              <circle id="geClockRing" cx="100" cy="100" r="86" fill="none" stroke="#30D158" stroke-width="10"
                stroke-linecap="round" transform="rotate(-90 100 100)"
                stroke-dasharray="${circumference}" stroke-dashoffset="${dashOffset}"
                style="transition: stroke-dashoffset 0.35s linear, stroke 0.3s ease;"/>
            </svg>
            <div class="ge-clock-center">
              <div id="geClockText" class="display-title ge-clock-digits">${formatClock(session.remainingSec)}</div>
              <div style="font-size:12px; color:var(--ap-muted); margin-top:4px;">
                ${session.timeUpReached ? '時間到！等待主持人推進' : `原設定 ${formatClock(session.durationSec)}`}
              </div>
            </div>
          </div>

          <div class="ge-clock-actions">
            <button id="geBtnReadyGo" type="button" class="ap-btn" style="background:linear-gradient(135deg,#D70015,#991B1B); color:#FFF; border:none;">
              🎬 3、2、1 GO!
            </button>
            <button id="geBtnTimerToggle" type="button" class="ap-btn ap-btn-primary">
              ${timerRunning ? '暫停計時' : '開始計時'}
            </button>
            <button id="geBtnTimerReset" type="button" class="ap-btn">重置</button>
          </div>

          <div class="ge-clock-presets">
            <button type="button" class="ap-btn" data-add-sec="-30">-30 秒</button>
            <button type="button" class="ap-btn" data-add-sec="30">+30 秒</button>
            <button type="button" class="ap-btn" data-set-sec="60">1 分鐘</button>
            <button type="button" class="ap-btn" data-set-sec="180">3 分鐘</button>
            <button type="button" class="ap-btn" data-set-sec="300">5 分鐘</button>
          </div>
        </div>

        <!-- Right 40%: Live Raw Scoreboard -->
        <div class="ge-panel">
          <div class="ge-panel-title">即時計分台（原始分數）</div>
          <div class="ge-panel-sub">此處記錄本關原始分數，下一步將自動依名次換算個人積分並同步寄生者。</div>

          <div class="ge-score-list">
            ${scoreRows.map(row => `
              <div class="ge-score-row" style="border-left: 4px solid ${row.color};">
                <div style="min-width:0; flex:1;">
                  <div style="font-size:15px; font-weight:800;">${row.label}</div>
                  <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
                    ${row.members.map(m => avatarCircleHtml(m, 26)).join('')}
                  </div>
                </div>
                <div class="ge-score-ctrl">
                  <button type="button" class="ge-step-btn" data-score-key="${row.key}" data-delta="-5">-5</button>
                  <button type="button" class="ge-step-btn" data-score-key="${row.key}" data-delta="-1">-1</button>
                  <input type="number" class="ge-score-input" value="${row.score}" data-score-input="${row.key}" />
                  <button type="button" class="ge-step-btn" data-score-key="${row.key}" data-delta="1">+1</button>
                  <button type="button" class="ge-step-btn" data-score-key="${row.key}" data-delta="5">+5</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="ge-footer-nav">
        <button id="gePrevStep" type="button" class="ap-btn">← 返回分組</button>
        <button id="geNextStep" type="button" class="ap-btn ap-btn-primary" style="padding:11px 26px;">進入結算與個人積分 →</button>
      </div>

      <!-- 3-2-1 GO Fullscreen Overlay -->
      <div id="geReadyOverlay" class="ge-ready-overlay">
        <div id="geReadyNum" class="display-title ge-ready-num">3</div>
      </div>
    `;
  }

  function renderStep5Settlement() {
    const { entries, playerResults, isTeam2Tie } = computeSettlement();
    const { players } = getState();
    const medals = ['🥇', '🥈', '🥉'];

    return `
      <div class="ge-panel">
        <div class="ge-panel-title">${currentGame.code}｜${currentGame.name} — 單關排名揭曉</div>
        <div class="ge-panel-sub">
          ${isTeam2Tie ? '兩隊原始分數平手，雙方各獲平手個人積分 +6 分。' : '已依原始分數排序並依需求書換算個人積分，寄生者自動同步宿主成績。'}
        </div>

        <div class="ge-rank-list">
          ${entries.map(e => `
            <div class="ge-rank-row" style="border-left: 4px solid ${e.color};">
              <div style="display:flex; align-items:center; gap:12px; min-width:0;">
                <span style="font-size:24px; width:34px; text-align:center;">${medals[e.rank - 1] || `#${e.rank}`}</span>
                <div style="min-width:0;">
                  <div style="font-size:17px; font-weight:900;">${e.name}</div>
                  <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
                    ${e.memberIds.map(pid => {
                      const p = playerById(pid);
                      return `<span class="nav-pill" style="padding:3px 9px 3px 4px; gap:6px;">${avatarCircleHtml(p, 22)}${p?.name || pid}</span>`;
                    }).join('')}
                  </div>
                </div>
              </div>

              <div style="text-align:right; flex-shrink:0;">
                <div style="font-size:12px; color:var(--ap-muted);">原始分數 ${e.rawScore}</div>
                <div style="font-size:20px; font-weight:900; color:var(--ap-gold);">+${e.points} 積分</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="ge-panel">
        <div class="ge-panel-title">12 人個人積分入帳預覽（含命運寄生同步）</div>
        <div class="ge-settle-grid">
          ${players.map(p => {
            const r = playerResults[p.id] || { role: 'rest', rank: null, points: 0, teamName: '本關休息' };
            const hostName = r.hostId ? (playerById(r.hostId)?.name || r.hostId) : '';
            const badgeText = r.role === 'parasite'
              ? `寄生 → ${hostName}`
              : (r.role === 'rest' ? '本關休息' : `第 ${r.rank} 名 · ${r.teamName}`);
            return `
              <div class="ge-settle-chip">
                ${avatarCircleHtml(p, 36)}
                <div style="min-width:0; flex:1;">
                  <div style="font-size:14px; font-weight:800;">${p.name}</div>
                  <div style="font-size:12px; color:${r.role === 'parasite' ? 'var(--ap-gold)' : 'var(--ap-muted)'};">${badgeText}</div>
                </div>
                <span style="font-size:15px; font-weight:900; color:${r.points > 0 ? 'var(--ap-green)' : 'var(--ap-muted)'};">+${r.points}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="ge-footer-nav">
        <button id="gePrevStep" type="button" class="ap-btn">← 返回修正分數</button>
        <button id="geBtnCommit" type="button" class="ap-btn ap-btn-primary" style="padding:12px 28px; background:linear-gradient(135deg,#16A34A,#15803D);">
          🏆 確認結算入帳並返回大廳
        </button>
      </div>
    `;
  }

  // ==================== MASTER RENDER + BIND ====================
  function render() {
    if (!currentGame || !session) return;

    let bodyHtml = '';
    if (session.step === 1) bodyHtml = renderStep1Rules();
    else if (session.step === 2) bodyHtml = renderStep2Participants();
    else if (session.step === 3) bodyHtml = renderStep3Grouping();
    else if (session.step === 4) bodyHtml = renderStep4TimerAndScore();
    else bodyHtml = renderStep5Settlement();

    rootEl.innerHTML = `
      <div class="ge-topbar">
        <button id="geBackLobby" type="button" class="back-pill">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          暫存並返回大廳
        </button>
        <div class="ge-step-pills">
          ${STEP_TITLES.map((label, i) => {
            const num = i + 1;
            const cls = num === session.step ? 'is-current' : (num < session.step ? 'is-done' : '');
            return `<button type="button" class="ge-step-pill ${cls}" data-jump-step="${num}">${label}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="ge-body">
        ${bodyHtml}
      </div>
    `;

    // Global stage nav
    document.getElementById('geBackLobby')?.addEventListener('click', () => {
      stopAllRuntime();
      persist();
      onExitToLobby?.();
    });

    rootEl.querySelectorAll('[data-jump-step]').forEach(btn => {
      btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.jumpStep, 10)));
    });
    document.getElementById('gePrevStep')?.addEventListener('click', () => goToStep(session.step - 1));
    document.getElementById('geNextStep')?.addEventListener('click', () => goToStep(session.step + 1));

    // Step 1 bindings
    if (session.step === 1) {
      rootEl.querySelectorAll('[data-voice-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.voicePick;
          saveVoiceId(id);
          const prof = VOICE_PROFILES.find(v => v.id === id);
          if (prof) voiceCtrl?.playFile(prof.sampleSrc, prof.name);
          render();
        });
      });
      document.getElementById('geVoicePlay')?.addEventListener('click', () => {
        const vState = voiceCtrl?.getState();
        if (vState?.playing || vState?.paused) {
          voiceCtrl.togglePause();
        } else {
          const prof = VOICE_PROFILES.find(v => v.id === getSavedVoiceId()) || VOICE_PROFILES[0];
          voiceCtrl?.playFile(prof.sampleSrc, prof.name);
        }
        render();
      });
      document.getElementById('geVoiceReplay')?.addEventListener('click', () => {
        const prof = VOICE_PROFILES.find(v => v.id === getSavedVoiceId()) || VOICE_PROFILES[0];
        voiceCtrl?.playFile(prof.sampleSrc, prof.name);
      });
      document.getElementById('geVoiceSkip')?.addEventListener('click', () => {
        voiceCtrl?.stop();
        goToStep(2);
      });
    }

    // Step 2 bindings
    if (session.step === 2) {
      document.getElementById('geBtnAllPlay')?.addEventListener('click', () => {
        if (session.parasiteLocked) return;
        getState().players.forEach(p => { session.roles[p.id] = 'play'; });
        session.parasiteHosts = {};
        persist();
        SFX.click();
        render();
      });
      document.getElementById('geBtnDefaultParasite')?.addEventListener('click', () => {
        if (session.parasiteLocked) return;
        getState().players.forEach(p => {
          session.roles[p.id] = DEFAULT_PARASITE_IDS.includes(p.id) ? 'parasite' : 'play';
        });
        persist();
        SFX.click();
        render();
      });
      rootEl.querySelectorAll('[data-cycle-role]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (session.parasiteLocked) return;
          const pid = btn.dataset.cycleRole;
          const order = ['play', 'parasite', 'rest'];
          const next = order[(order.indexOf(session.roles[pid] || 'play') + 1) % order.length];
          session.roles[pid] = next;
          // 清理不合法的寄生綁定（宿主不再是正式參賽者）
          Object.keys(session.parasiteHosts).forEach(k => {
            if (session.roles[k] !== 'parasite' || session.roles[session.parasiteHosts[k]] !== 'play') {
              delete session.parasiteHosts[k];
            }
          });
          persist();
          SFX.click();
          render();
        });
      });
      rootEl.querySelectorAll('[data-bind-parasite]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (session.parasiteLocked) return;
          session.parasiteHosts[btn.dataset.bindParasite] = btn.dataset.bindHost;
          persist();
          SFX.click();
          render();
        });
      });
      document.getElementById('geLockParasite')?.addEventListener('click', () => {
        const playIds = getActivePlayIds();
        const parasites = getParasiteIds();
        const unbound = parasites.filter(pid => !playIds.includes(session.parasiteHosts[pid]));
        if (unbound.length > 0) {
          showToast('請先替每位寄生者選擇宿主再鎖定');
          return;
        }
        session.parasiteLocked = true;
        persist();
        SFX.bindLock();
        showToast('命運寄生已鎖定！開局後不可反悔');
        render();
      });
      document.getElementById('geUnlockParasite')?.addEventListener('click', () => {
        if (!confirm('確定要解除命運寄生鎖定進行修改嗎？')) return;
        session.parasiteLocked = false;
        persist();
        render();
      });
    }

    // Step 3 bindings
    if (session.step === 3 && currentGame.mode !== 'solo') {
      document.getElementById('geTeamCountSel')?.addEventListener('change', (e) => {
        session.teamCount = parseInt(e.target.value, 10);
        ensureTeamsInitialized(true);
        persist();
        SFX.click();
        render();
      });
      document.getElementById('geBtnShuffle')?.addEventListener('click', () => {
        if (drawAnimTimer) return;
        let ticks = 0;
        drawAnimTimer = setInterval(() => {
          ensureTeamsInitialized(true);
          SFX.drawSpin();
          render();
          ticks++;
          if (ticks >= 8) {
            clearInterval(drawAnimTimer);
            drawAnimTimer = null;
            SFX.go();
            persist();
            showToast('隨機抽籤分組完成！');
          }
        }, 110);
      });
      rootEl.querySelectorAll('[data-team-name]').forEach(input => {
        input.addEventListener('input', () => {
          const idx = parseInt(input.dataset.teamName, 10);
          if (session.teams[idx]) {
            session.teams[idx].name = input.value;
            persist();
          }
        });
      });
      rootEl.querySelectorAll('[data-swap-player]').forEach(btn => {
        btn.addEventListener('click', () => {
          const tIdx = parseInt(btn.dataset.swapTeam, 10);
          const pid = btn.dataset.swapPlayer;
          if (!swapSource) {
            swapSource = { teamIdx: tIdx, playerId: pid };
            SFX.click();
            render();
            return;
          }
          if (swapSource.playerId === pid) {
            swapSource = null;
            render();
            return;
          }
          const tA = session.teams[swapSource.teamIdx];
          const tB = session.teams[tIdx];
          const idxA = tA.memberIds.indexOf(swapSource.playerId);
          const idxB = tB.memberIds.indexOf(pid);
          if (idxA !== -1 && idxB !== -1) {
            tA.memberIds[idxA] = pid;
            tB.memberIds[idxB] = swapSource.playerId;
            SFX.correct();
            showToast('已交換兩位成員隊伍');
          }
          swapSource = null;
          persist();
          render();
        });
      });
    }

    // Step 4 bindings
    if (session.step === 4) {
      document.getElementById('geBtnReadyGo')?.addEventListener('click', triggerReadyGo);
      document.getElementById('geBtnTimerToggle')?.addEventListener('click', () => {
        if (timerRunning) pauseTimer();
        else startTimer();
      });
      document.getElementById('geBtnTimerReset')?.addEventListener('click', resetTimer);

      rootEl.querySelectorAll('[data-add-sec]').forEach(btn => {
        btn.addEventListener('click', () => {
          const delta = parseInt(btn.dataset.addSec, 10);
          session.remainingSec = Math.max(5, session.remainingSec + delta);
          session.durationSec = Math.max(session.durationSec, session.remainingSec);
          session.timeUpReached = false;
          persist();
          renderTimerDigitsOnly();
        });
      });
      rootEl.querySelectorAll('[data-set-sec]').forEach(btn => {
        btn.addEventListener('click', () => {
          pauseTimer();
          const sec = parseInt(btn.dataset.setSec, 10);
          session.durationSec = sec;
          session.remainingSec = sec;
          session.timeUpReached = false;
          cue30Played = false;
          persist();
          render();
        });
      });

      const applyScore = (key, val) => {
        const num = Number(val) || 0;
        if (currentGame.mode === 'solo') {
          session.soloScores[key] = num;
        } else {
          const team = session.teams.find(t => t.id === key);
          if (team) team.rawScore = num;
        }
        persist();
      };

      rootEl.querySelectorAll('[data-score-key]').forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.scoreKey;
          const delta = parseInt(btn.dataset.delta, 10);
          const input = rootEl.querySelector(`[data-score-input="${key}"]`);
          const nextVal = (Number(input?.value) || 0) + delta;
          if (input) input.value = String(nextVal);
          applyScore(key, nextVal);
          if (delta > 0) SFX.correct();
          else SFX.click();
        });
      });
      rootEl.querySelectorAll('[data-score-input]').forEach(input => {
        input.addEventListener('change', () => {
          applyScore(input.dataset.scoreInput, input.value);
        });
      });
    }

    // Step 5 bindings
    if (session.step === 5) {
      document.getElementById('geBtnCommit')?.addEventListener('click', async () => {
        const settlement = computeSettlement();
        SFX.victory();
        stopAllRuntime();
        await onCommitResult?.(currentGame.id, settlement);
      });
    }
  }

  return {
    openGame,
    stopAllRuntime
  };
}
