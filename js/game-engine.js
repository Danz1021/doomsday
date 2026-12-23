import {bindArena, arenaView, pauseArena, stopArena} from './game06.js';
import {arenaReady, arenaReport, totals as arenaTotals, seconds as arenaSeconds} from './arena-score.js';
import {bindSnow, snowView, pauseSnow, stopSnow} from './game05.js';
import {snowReady, snowReport} from './snow-score.js';
import {initMemory, bindMemory, memoryView, memoryReport, memoryReady, winner as memoryWinner, stopMemory, pauseMemory} from './game04.js';
import { beginCase, caseReady, bindCase, renderCase, searchBoard, penaltyRecord, tally } from './case01.js';
import {
  ensureClownState,
  computeClownRanking,
  clownReady,
  buildClownReport,
  renderClownStage,
  bindClownStage,
  stopClownRuntime,
  pauseClownTimer
} from './game02.js';
import {
  ensurePuzzleState,
  computePuzzleRanking,
  puzzleReady,
  buildPuzzleReport,
  renderPuzzleStage,
  bindPuzzleStage,
  stopPuzzleRuntime,
  pausePuzzleStopwatch
} from './game03.js';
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

const STEPS = [
  { num: 1, short: '任務簡報', icon: '📜' },
  { num: 2, short: '陣容與寄生', icon: '🎭' },
  { num: 3, short: '對戰分組', icon: '⚔️' },
  { num: 4, short: '限時挑戰', icon: '⏱️' },
  { num: 5, short: '榮耀結算', icon: '🏆' }
];

const RULE_ICONS = ['🎯', '⚡', '🔥', '👑'];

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

function getPointsForRank(scoringType, rank, isTie) {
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
  music,
  onSaveSession,
  onCommitResult,
  onExitToLobby,
  showToast
}) {
  const rootEl = document.getElementById('gameStageMount');

  let currentGame = null;
  let session = null;
  let swapSource = null;
  let drawAnimTimer = null;
  let isShuffling = false;

  // Timer runtime
  let timerInterval = null;
  let timerRunning = false;
  let cue30Played = false;
  let cancelReadyGo = null;

  function stopAllRuntime() {
    if (isArena()) stopArena();
    if (isSnow()) stopSnow();
    if (isMemory()) stopMemory();
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (drawAnimTimer) { clearInterval(drawAnimTimer); drawAnimTimer = null; }
    if (cancelReadyGo) { cancelReadyGo(); cancelReadyGo = null; }
    stopClownRuntime();
    stopPuzzleRuntime();
    timerRunning = false;
    isShuffling = false;
    voiceCtrl?.stop();
  }

  let committing = false;
  function createFreshSession(game, players) {
    const roles = {};
    players.forEach(p => {
      if (['absent','rest'].includes(p.status)) {
        roles[p.id] = 'rest';
      } else if (game.defaultParasiteSuggested && DEFAULT_PARASITE_IDS.includes(p.id)) {
        roles[p.id] = 'parasite';
      } else {
        roles[p.id] = 'play';
      }
    });

    return {
      gameId: game.id,
      step: 1,
      roles,
      parasiteHosts: {},
      parasiteLocked: false,
      teamCount: game.mode === 'solo' ? 0 : (game.teamCount || 2),
      teams: [],
      soloScores: {},
      durationSec: game.defaultSeconds || 180,
      remainingSec: game.defaultSeconds || 180,
      timeUpReached: false,
      updatedAt: new Date().toISOString()
    };
  }

  function persist() {
    if (!currentGame || !session) return;
    session.updatedAt = new Date().toISOString();
    onSaveSession?.(currentGame.id, JSON.parse(JSON.stringify(session)))
      ?.catch(() => showToast('暫存失敗，請檢查裝置儲存空間'));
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
      players.forEach(p => {
        if (!session.roles[p.id]) session.roles[p.id] = p.status === 'absent' ? 'rest' : 'play';
      });
    } else {
      session = createFreshSession(game, players);
    }

    if (session.step === 5 && !session.reviewed && !gameState.completedIds.includes(gameId)) {
      session.step = 4;
    }
    // A pre-upgrade practice game has no card records. Leave its booked result intact.
    if (isCase() && !session.investigation && session.step >= 4) {
      if (session.step === 5) session.reviewed = false;
      else session.teams.forEach(t => { t.rawScore = 0; });
    }
    if (isClown() && !session.clown && session.step >= 4) {
      if (session.step === 5) session.reviewed = false;
      else ensureClownState(session);
    }
    if (isPuzzle() && !session.puzzle && session.step >= 4) {
      if (session.step === 5) session.reviewed = false;
      else ensurePuzzleState(session);
    }
    if (isMemory()) {
      session.deadline = null;
      if (session.step === 4) initMemory(session);
      if (session.step === 5 && !memoryReady(session)) session.reviewed = false;
    }
    if (isSnow()) {
      session.deadline = null;
      if (session.step === 5 && !snowReady(session)) session.reviewed = false;
    }
    if (isArena()) {
      session.deadline = null;
      if (session.step === 5 && !arenaReady(session)) session.reviewed = false;
    }
    const resume = session.step === 4 && session.deadline;
    if (resume) {
      session.remainingSec = secondsLeft();
      session.timeUpReached = !session.remainingSec;
      if (session.timeUpReached) session.deadline = null;
    }
    persist();
    render();
    if (resume && session.remainingSec) startTimer(true);
    else if (session.step === 4) renderTimerDigitsOnly();
  }

  function getActivePlayIds() {
    return getState().players.filter(p => session.roles[p.id] === 'play').map(p => p.id);
  }

  function getParasiteIds() {
    return getState().players.filter(p => session.roles[p.id] === 'parasite').map(p => p.id);
  }

  function getRestIds() {
    return getState().players.filter(p => session.roles[p.id] === 'rest').map(p => p.id);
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
      const pal = isArena() && i===1
        ? {name:'極光藍隊',color:'#259CFF',soft:'rgba(37,156,255,.15)'}
        : TEAM_PALETTES[i % TEAM_PALETTES.length];
      const existing = session.teams[i];
      const defaultName = currentGame.mode === 'pairs' ? `第 ${i + 1} 組` : pal.name;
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
    if (isClown() && session.clown) {
      return computeClownRanking(session, getState().players);
    }
    if (isPuzzle() && session.puzzle) {
      return computePuzzleRanking(session, getState().players);
    }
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
          color: '#F5D07A',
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

    const extra = isMemory() && session.memory?.phase === 'result' && session.memory.gaps[0] !== null
      ? memoryWinner(session.memory) : null;
    if (extra === 0 || extra === 1) {
      if (entries[0].key !== session.teams[extra].id) entries.reverse();
      entries.forEach((e,i) => {
        e.rank = i+1;
        e.scoreLabel = '正賽 '+e.rawScore+' 分 · 加賽'+(i?'敗':'勝');
      });
    }
    const arena = isArena() && session.arena ? arenaTotals(session.arena) : null;
    if (arena && arena.winner !== null) {
      if (entries[0].key !== session.teams[arena.winner].id) entries.reverse();
      entries.forEach((e,i) => {
        e.rank = i+1;
        const side = session.teams.findIndex(t => t.id === e.key);
        e.scoreLabel = '正賽 '+e.rawScore+' 分 · '+arenaSeconds(arena.times[side])+' 秒 · '+arena.reason;
      });
    }
    const isTeam2Tie = !arena && extra !== 0 && extra !== 1 && currentGame.scoringType === 'team2'
      && entries.length === 2
      && entries[0].rawScore === entries[1].rawScore;

    const playerResults = {};
    entries.forEach(e => {
      const pts = getPointsForRank(currentGame.scoringType, e.rank, isTeam2Tie);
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

  function avatarCircleHtml(player, size = 40, extraClass = '') {
    const src = player ? getAvatarSrc(player) : '';
    const initial = player ? player.name.slice(0, 1) : '?';
    return `
      <span class="ge-avatar ${extraClass}" style="width:${size}px; height:${size}px;">
        ${src ? `<img src="${src}" alt="${player.name}" />` : `<span>${initial}</span>`}
      </span>
    `;
  }

  function spawnScoreFloat(btnEl, delta) {
    const row = btnEl.closest('.arcade-score-card');
    if (!row) return;
    const pop = document.createElement('span');
    pop.className = `score-float-pop ${delta > 0 ? 'is-plus' : 'is-minus'}`;
    pop.textContent = delta > 0 ? `+${delta}` : `${delta}`;
    row.appendChild(pop);
    setTimeout(() => pop.remove(), 750);
  }

  const isCase = () => currentGame.id === '01';
  const isClown = () => currentGame.id === '02';
  const isArena = () => currentGame?.id === '06';
  const isSnow = () => currentGame?.id === '05';
  const isMemory = () => currentGame?.id === '04';
  const isPuzzle = () => currentGame.id === '03';

  function finishSearch() {
    if (session.investigation) return goToStep(5);
    if (cancelReadyGo || (!session.timeUpReached && !confirm('提前結束尋寶並集合？進入鑑定後將停止計時。'))) return;
    if (timerRunning) pauseTimer();
    beginCase(session);
    voiceCtrl.playFile('./assets/case01/gather.mp3','集合通知');
    persist();
    render();
    window.scrollTo(0,0);
  }

  function rosterError(checkTeams) {
    const ids = getActivePlayIds();
    const guests = getParasiteIds();
    const count = isClown() ? ids.length / 2 : currentGame.teamCount;
    if (new Set(ids).size !== ids.length || ids.length < 2) return '至少需要兩位不同的參賽者';
    if ([...ids, ...guests].some(id => playerById(id).status === 'absent')) return '請先將未出席者改為休息';
    if (guests.some(id => !ids.includes(session.parasiteHosts[id]))) return '請先替每位寄生者選好一位宿主！';
    if (checkTeams && guests.length && !session.parasiteLocked) return '請先鎖定寄生關係';
    if (isSnow() && ids.length < 3) return '雪人挑戰至少需要 3 位參賽者';
    if (currentGame.mode === 'solo') return '';
    const size = currentGame.mode === 'pairs' ? 2 : currentGame.teamSize;
    if (isClown() && (!Number.isInteger(count) || count < 2 || count > 6)) {
      return '紅鼻子小丑需 4 至 12 位雙數出戰者，請調整休息或寄生人選';
    }
    if (ids.length !== count * size) return '需要 ' + count + ' 組 × ' + size + ' 人，目前出戰 ' + ids.length + ' 人';
    if (checkTeams) {
      const members = session.teams.flatMap(t => t.memberIds);
      if (session.teams.length !== count || session.teams.some(t => t.memberIds.length !== size)
          || ids.some(id => !members.includes(id))) return '隊伍人數或成員不符，請重新分組';
    }
    return '';
  }

  function reviewScores() {
    const { entries } = computeSettlement();
    const missing = entries.filter(e => !session.marked?.[e.key] && e.rawScore === 0);
    if (missing.length === entries.length && (!session.started || currentGame.scoringType !== 'team2')) {
      showToast('尚未登記成績，請先核對並輸入分數');
      return false;
    }
    const notices = [];
    if (timerRunning) notices.push('計時尚未結束，將提前停止。');
    if (missing.length) notices.push('未登記的 ' + missing.length + ' 筆將以 0 分結算。');
    if (currentGame.scoringType !== 'team2' && entries.some((e,i) => i && entries[i-1].rawScore === e.rawScore)) {
      notices.push('有同分，將以並列名次計分。需要加賽請取消。');
    }
    return !notices.length || confirm(notices.join('\n') + '\n已核對所有成績，進入結算？');
  }

  function goToStep(nextStep) {
    if (nextStep === session.step || committing || isShuffling || cancelReadyGo) return;
    if (nextStep > session.step + 1) return showToast('請先完成目前階段，再依序前進');
    if (nextStep > session.step && nextStep >= 3) {
      const error = rosterError(nextStep >= 4);
      if (error) return showToast(error);
      if (nextStep === 5) {
        if (isCase() && !caseReady(session)) return showToast('請先完成鑑定與處罰流程');
        if (isClown() && !clownReady(session)) return showToast('請先完成全部組別挑戰、三順位裁決與特調儀式');
        if (isPuzzle() && !puzzleReady(session)) return showToast('請先完成三階段賽程與調酒儀式');
        if (isMemory() && !memoryReady(session)) return showToast('請完成回憶揭曉及處罰流程');
        if (isSnow() && !snowReady(session)) return showToast('請先完成揭曉、批改及調酒配對');
        if (isArena() && !arenaReady(session)) return showToast('請完成六回合與特調配對');
        if (!isArena() && !isSnow() && !isMemory() && !isCase() && !isClown() && !isPuzzle() && !reviewScores()) return;
      }
      if (nextStep === 3 && getParasiteIds().length && !session.parasiteLocked) {
        session.parasiteLocked = true;
        SFX.bindLock();
      }
    }
    if (isCase() && session.step === 5 && !session.investigation && nextStep === 4) nextStep = 3;
    if (isClown() && session.step === 5 && !session.clown && nextStep === 4) nextStep = 3;
    if (isPuzzle() && session.step === 5 && !session.puzzle && nextStep === 4) nextStep = 3;
    if (isMemory() && session.step === 5 && !session.memory && nextStep === 4) nextStep = 3;
    if (isSnow() && session.step === 5 && !session.snow && nextStep === 4) nextStep = 3;
    if (isArena() && session.step === 5 && !session.arena && nextStep === 4) nextStep = 3;
    const reset = session.step >= 4 && nextStep < 4;
    if (reset && !confirm('返回調整陣容會清除本次計時及分數，已入帳成績保留。確定繼續？')) return;
    voiceCtrl?.stop();
    if (timerRunning) pauseTimer();
    if (isClown()) pauseClownTimer(session);
    if (isPuzzle()) pausePuzzleStopwatch(session);
    if (isMemory()) {
      stopMemory();
      voiceCtrl.stop();
      if (reset) delete session.memory;
      if (nextStep === 4) {
        initMemory(session);
        session.memory.penalty = null;
      }
    }
    if (isSnow()) {
      stopSnow();
      if (reset) delete session.snow;
      if (nextStep === 4 && session.snow) session.snow.penalty = null;
    }
    if (isArena()) {
      stopArena();
      if (reset) delete session.arena;
      if (nextStep === 4 && session.arena) session.arena.penalty = null;
    }
    if (reset) {
      delete session.investigation;
      delete session.clown;
      delete session.puzzle;
      session.teams.forEach(t => { t.rawScore = 0; });
      session.soloScores = {};
      session.marked = {};
      session.started = false;
      session.remainingSec = session.durationSec;
      session.timeUpReached = false;
      session.deadline = null;
    }
    if (isCase() && nextStep === 4 && session.step === 5 && session.investigation) {
      session.investigation.penalty = null;
    }
    if (isClown() && nextStep === 4 && session.step === 5 && session.clown) {
      session.clown.penalty = null;
    }
    if (isPuzzle() && nextStep === 4 && session.step === 5 && session.puzzle) {
      session.puzzle.penalty = null;
    }
    if (nextStep === 3) session.teamCount = isClown() ? getActivePlayIds().length / 2 : currentGame.teamCount || 0;
    session.reviewed = nextStep === 5;
    if (nextStep >= 3) {
      ensureTeamsInitialized(false);
    }
    if (isClown() && nextStep === 4) {
      ensureClownState(session);
    }
    if (isPuzzle() && nextStep === 4) {
      ensurePuzzleState(session);
    }

    session.step = nextStep;
    swapSource = null;
    persist();
    if (nextStep === 5) {
      SFX.victory();
      if (isArena()) {
        if (!session.arena.muted) voiceCtrl.playFile(session.arena.penalty==='done'?'./assets/game06/done.mp3':'./assets/audio/voice/cue-settlement.mp3','本關結算揭曉');
      } else voiceCtrl?.playFile('./assets/audio/voice/cue-settlement.mp3', '本關結算揭曉');
    } else {
      SFX.click();
    }
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==================== TIMER CONTROLS ====================
  function secondsLeft() {
    return Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
  }

  function startTimer(resume = false) {
    if (timerRunning) return;
    if (session.remainingSec <= 0) {
      session.remainingSec = session.durationSec;
      session.timeUpReached = false;
      cue30Played = false;
    }
    session.started = true;
    if (!resume) session.deadline = Date.now() + session.remainingSec * 1000;
    persist();
    timerRunning = true;
    renderTimerDigitsOnly();

    timerInterval = setInterval(() => {
      const remaining = secondsLeft();
      if (remaining === session.remainingSec) return;
      session.remainingSec = remaining;
      if (session.remainingSec === 30 && !cue30Played && session.durationSec > 35) {
        cue30Played = true;
        voiceCtrl?.playFile('./assets/audio/voice/cue-30s.mp3', '最後 30 秒提醒');
        showToast('🔥 注意！最後 30 秒衝刺！');
      } else if (session.remainingSec <= 10 && session.remainingSec >= 1) {
        SFX.urgentTick();
      } else if (session.remainingSec === 0) {
        pauseTimer();
        session.timeUpReached = true;
        SFX.timeUp();
        voiceCtrl?.playFile('./assets/audio/voice/cue-timeup.mp3', '時間到提醒');
        showToast('⏰ Time is up！全場停手！');
        persist();
        render();
        return;
      }
      renderTimerDigitsOnly();
    }, 200);
  }

  function pauseTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    if (timerRunning) session.remainingSec = secondsLeft();
    session.deadline = null;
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
    if (timerRunning || cancelReadyGo) return;
    cancelReadyGo = voiceCtrl.countdown(document.getElementById('geReadyOverlay'), () => {
      cancelReadyGo = null;
      startTimer();
    });
  }

  function renderTimerDigitsOnly() {
    const clockEl = document.getElementById('geClockText');
    const ringEl = document.getElementById('geClockRing');
    const reactorEl = document.getElementById('geReactorWrap');
    const toggleBtn = document.getElementById('geBtnTimerToggle');
    if (!clockEl || !ringEl) return;

    clockEl.textContent = formatClock(session.remainingSec);
    const ratio = session.durationSec > 0 ? session.remainingSec / session.durationSec : 0;
    const circumference = 2 * Math.PI * 96;
    ringEl.style.strokeDashoffset = String(circumference * (1 - ratio));

    const urgent = session.remainingSec <= 10 && session.remainingSec > 0;
    const warn = session.remainingSec <= 30 && session.remainingSec > 10;
    let strokeColor = '#30D158';
    if (urgent || session.timeUpReached) strokeColor = '#FF453A';
    else if (warn) strokeColor = '#F5D07A';

    ringEl.style.stroke = strokeColor;
    clockEl.style.color = (urgent || session.timeUpReached) ? '#FF453A' : 'var(--ap-ink)';
    reactorEl?.classList.toggle('is-urgent', urgent);
    reactorEl?.classList.toggle('is-running', timerRunning);

    if (toggleBtn) {
      toggleBtn.innerHTML = timerRunning
        ? '⏸ 暫停'
        : (session.remainingSec < session.durationSec && session.remainingSec > 0 ? '▶ 繼續' : '▶ 開始');
    }
  }

  function updateTugBars() {
    const rows = Array.from(rootEl.querySelectorAll('.arcade-score-card'));
    if (!rows.length) return;
    const vals = rows.map(r => Number(r.querySelector('.arcade-score-num')?.value) || 0);
    const maxAbs = Math.max(10, ...vals.map(v => Math.abs(v)));
    rows.forEach((r, i) => {
      const bar = r.querySelector('.arcade-bar-fill');
      if (!bar) return;
      const pct = Math.max(6, Math.min(100, Math.round((Math.max(0, vals[i]) / maxAbs) * 100)));
      bar.style.width = `${pct}%`;
    });
  }

  function getBriefingVoiceSrc(voiceId) {
    if (voiceId === 'hsiaochen' && currentGame?.id) {
      return `./assets/audio/voice/game-${currentGame.id}.mp3`;
    }
    const prof = VOICE_PROFILES.find(v => v.id === voiceId) || VOICE_PROFILES[0];
    return prof.sampleSrc;
  }

  // ==================== STAGE 1: CINEMATIC MISSION BRIEFING ====================
  function renderStep1Rules() {
    const selectedVoice = getSavedVoiceId();
    const vState = voiceCtrl?.getState() || {};
    const bg = (getState().theme === 'dark' && currentGame.darkBgOverride)
      ? currentGame.darkBgOverride
      : currentGame.bg;
    const playLabel = selectedVoice === 'hsiaochen' ? '播放本關規則語音' : '試聽此聲線';

    return `
      <!-- Live 3D Cinematic Briefing Stage -->
      <div class="stage-banner" style="background:${bg};">
        <canvas id="geHero3dCanvas" data-stage-three-id="${currentGame.id}" class="stage-banner-3d"></canvas>
        <div class="stage-banner-scrim"></div>

        <div class="stage-banner-content">
          <div class="stage-banner-badges">
            <span class="stage-code-pill display-num">${currentGame.code}</span>
            <span class="stage-cat-pill">${currentGame.category}</span>
            ${currentGame.meta.map(m => `<span class="stage-meta-pill">${m}</span>`).join('')}
          </div>

          <h2 class="display-title stage-banner-title">${currentGame.name}</h2>
          <p class="display-sub stage-banner-tagline">「${currentGame.tagline}」</p>

          <!-- Compact Broadcast Voice Bar integrated right into stage -->
          <div class="broadcast-dock">
            <button id="geVoicePlay" type="button" class="broadcast-play-btn ${vState.playing && !vState.paused ? 'is-live' : ''}">
              <span>${vState.playing && !vState.paused ? '⏸' : '▶'}</span>
              <span>${vState.playing && !vState.paused ? '旁白播報中' : playLabel}</span>
            </button>

            <div class="broadcast-voices">
              ${VOICE_PROFILES.map(v => `
                <button type="button" class="voice-actor-pill ${v.id === selectedVoice ? 'is-active' : ''}" data-voice-pick="${v.id}">
                  🎙 ${v.short}
                </button>
              `).join('')}
            </div>

            <button id="geVoiceReplay" type="button" class="broadcast-mini-btn" title="重播語音">↺</button>
          </div>
        </div>
      </div>

      <!-- Visual Mission Cards (01 - 04) instead of dry bullet list -->
      <div class="mission-grid">
        ${currentGame.rules.map((rule, i) => `
          <div class="mission-card" style="animation-delay:${i * 70}ms;">
            <div class="mission-card-top">
              <span class="mission-num display-num">RULE 0${i + 1}</span>
              <span class="mission-emoji">${RULE_ICONS[i % RULE_ICONS.length]}</span>
            </div>
            <p class="mission-text">${rule}</p>
          </div>
        `).join('')}
      </div>

      <div class="stage-cta-bar">
        <span class="stage-hint">全部玩家都聽懂規則了嗎？</span>
        <button id="geNextStep" type="button" class="stage-primary-cta">
          準備點名＆命運寄生 →
        </button>
      </div>
    `;
  }

  // ==================== STAGE 2: PORTRAIT ROSTER + FATE ALTAR ====================
  function renderStep2Participants() {
    const { players } = getState();
    const playIds = getActivePlayIds();
    const parasiteIds = getParasiteIds();

    const roleCfg = {
      play: { badge: '⚔️ 出戰', cls: 'is-play' },
      parasite: { badge: '👻 寄生', cls: 'is-parasite' },
      rest: { badge: '💤 休息', cls: 'is-rest' }
    };

    return `
      <div class="stage-section-head">
        <div>
          <div class="stage-kicker display-num">STAGE 02 · CAST &amp; FATE</div>
          <h2 class="display-title stage-h2">點選頭像決定本關身分</h2>
          <p class="stage-sub">
            出戰 <strong style="color:#4ADE80;">${playIds.length}</strong> 人 ·
            命運寄生 <strong style="color:var(--ap-gold);">${parasiteIds.length}</strong> 人 ·
            休息 <strong>${getRestIds().length}</strong> 人（點頭像循環切換）
          </p>
        </div>

        <div class="stage-quick-actions">
          <button id="geBtnAllPlay" type="button" class="stage-ghost-btn" ${session.parasiteLocked ? 'disabled' : ''}>⚔️ 全員出戰</button>
          <button id="geBtnDefaultParasite" type="button" class="stage-ghost-btn" ${session.parasiteLocked ? 'disabled' : ''}>👻 預設寄生（#01・#04）</button>
        </div>
      </div>

      <!-- Tactile Portrait Token Grid (Game Character Select feel) -->
      <div class="roster-token-grid">
        ${players.map(p => {
          const role = session.roles[p.id] || 'play';
          const cfg = roleCfg[role];
          return `
            <button type="button" class="portrait-token ${cfg.cls}" data-cycle-role="${p.id}" ${session.parasiteLocked ? 'disabled' : ''}>
              <div class="token-avatar-ring">
                ${avatarCircleHtml(p, 64)}
                <span class="token-role-tag ${cfg.cls}">${cfg.badge}</span>
              </div>
              <div class="token-name">${p.name}</div>
            </button>
          `;
        }).join('')}
      </div>

      ${parasiteIds.length > 0 ? `
        <!-- Dramatic Fate Parasite Altar -->
        <div class="fate-altar ${session.parasiteLocked ? 'is-locked' : ''}">
          <div class="fate-altar-head">
            <div>
              <div class="fate-kicker">✦ 命運寄生儀式 ✦</div>
              <div class="fate-sub">「選對宿主，躺著致富；選錯宿主，陪他受苦。」開局後鎖定不得反悔。</div>
            </div>
            ${session.parasiteLocked
              ? `<button id="geUnlockParasite" type="button" class="stage-ghost-btn is-danger">🔓 解除封印</button>`
              : `<button id="geLockParasite" type="button" class="fate-lock-btn">🔒 封印命運綁定</button>`
            }
          </div>

          <div class="fate-links">
            ${parasiteIds.map(pid => {
              const parasite = playerById(pid);
              const hostId = session.parasiteHosts[pid] || '';
              const host = hostId ? playerById(hostId) : null;
              return `
                <div class="fate-bond-box">
                  <!-- Visual Bond Duo -->
                  <div class="fate-duo">
                    <div class="fate-node">
                      ${avatarCircleHtml(parasite, 52)}
                      <span>${parasite?.name || pid}</span>
                    </div>

                    <div class="fate-beam ${host ? 'is-linked' : ''}">
                      <span class="fate-beam-line"></span>
                      <span class="fate-beam-badge">${session.parasiteLocked ? '🔒 已封印' : (host ? '✦ 綁定中' : '請選宿主')}</span>
                      <span class="fate-beam-line"></span>
                    </div>

                    <div class="fate-node ${host ? '' : 'is-empty'}">
                      ${host ? avatarCircleHtml(host, 52) : `<span class="fate-empty-orb">?</span>`}
                      <span>${host ? host.name : '尚未選擇'}</span>
                    </div>
                  </div>

                  <!-- Host Picker Row -->
                  <div class="fate-picker-row">
                    ${playIds.map(hid => {
                      const cand = playerById(hid);
                      const chosen = hostId === hid;
                      return `
                        <button type="button" class="fate-pick-chip ${chosen ? 'is-chosen' : ''}" data-bind-parasite="${pid}" data-bind-host="${hid}" ${session.parasiteLocked ? 'disabled' : ''}>
                          ${avatarCircleHtml(cand, 24)}
                          <span>${cand?.name || hid}</span>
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

      <div class="stage-cta-bar">
        <button id="gePrevStep" type="button" class="stage-ghost-btn">← 回任務簡報</button>
        <button id="geNextStep" type="button" class="stage-primary-cta">
          ${currentGame.mode === 'solo' ? '確認個人出戰名單 →' : '進入隨機／手動分組 →'}
        </button>
      </div>
    `;
  }

  // ==================== STAGE 3: VS BATTLE ARENA / PODS ====================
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
        <div class="stage-section-head">
          <div>
            <div class="stage-kicker display-num">STAGE 03 · SOLO LINEUP</div>
            <h2 class="display-title stage-h2">個人混戰名單就位（${playIds.length} 人）</h2>
            <p class="stage-sub">每人獨立計分，憑實力拿前 3 名特調權！</p>
          </div>
        </div>

        <div class="roster-token-grid">
          ${playIds.map((pid, idx) => {
            const p = playerById(pid);
            const guests = parasitesByHost[pid] || [];
            return `
              <div class="portrait-token is-play" style="cursor:default; animation-delay:${idx * 35}ms;">
                <div class="token-avatar-ring">
                  ${avatarCircleHtml(p, 64)}
                  <span class="token-role-tag is-play">#${pid}</span>
                </div>
                <div class="token-name">${p?.name || pid}</div>
                ${guests.length ? `<div class="token-parasite-tag">👻 ${guests.join('、')}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>

        <div class="stage-cta-bar">
          <button id="gePrevStep" type="button" class="stage-ghost-btn">← 上一步</button>
          <button id="geNextStep" type="button" class="stage-primary-cta">進入挑戰計時台 →</button>
        </div>
      `;
    }

    const isTwoTeamVs = session.teams.length === 2;

    return `
      <div class="stage-section-head">
        <div>
          <div class="stage-kicker display-num">STAGE 03 · BATTLE MATCHUP</div>
          <h2 class="display-title stage-h2">隊伍對戰陣容</h2>
          <p class="stage-sub">
            ${swapSource
              ? `✨ 已選取「<strong style="color:var(--ap-gold);">${playerById(swapSource.playerId)?.name}</strong>」— 點擊另一位隊員即可瞬間交換！`
              : '按「隨機抽籤」享受刺激洗牌，或直接點兩位成員互換隊友、點擊隊名自由改名。'}
          </p>
        </div>

        <div class="stage-quick-actions">
          <span class="stage-sub">${isClown() ? session.teamCount : currentGame.teamCount} 組對戰</span>
          <button id="geBtnShuffle" type="button" class="stage-primary-cta ${isShuffling ? 'is-spinning' : ''}" style="padding:10px 22px;">
            🎲 隨機抽籤分組
          </button>
        </div>
      </div>

      <div class="${isTwoTeamVs ? 'vs-arena' : 'pods-arena'}">
        ${session.teams.map((t, tIdx) => `
          ${isTwoTeamVs && tIdx === 1 ? `<div class="vs-emblem display-title">VS</div>` : ''}
          <div class="arena-team-card ${isShuffling ? 'is-shuffling' : ''}" style="--team-c:${t.color}; --team-soft:${t.soft};">
            <div class="arena-team-head">
              <span class="arena-team-dot"></span>
              <input type="text" class="arena-team-input display-title" value="${t.name}" data-team-name="${tIdx}" maxlength="14" />
              <span class="arena-team-count">${t.memberIds.length} 人</span>
            </div>

            <div class="arena-roster">
              ${t.memberIds.map(pid => {
                const p = playerById(pid);
                const guests = parasitesByHost[pid] || [];
                const picked = swapSource && swapSource.playerId === pid;
                return `
                  <button type="button" class="arena-player-pill ${picked ? 'is-picked' : ''}" data-swap-team="${tIdx}" data-swap-player="${pid}">
                    ${avatarCircleHtml(p, 42)}
                    <div class="arena-player-info">
                      <span class="arena-player-name">${p?.name || pid}</span>
                      ${guests.length ? `<span class="arena-player-guest">👻 ${guests.join('、')}</span>` : `<span class="arena-player-id">#${pid}</span>`}
                    </div>
                    <span class="arena-swap-hint">${picked ? '已選' : '⇄'}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        `).join('')}
      </div>

      <div class="stage-cta-bar">
        <button id="gePrevStep" type="button" class="stage-ghost-btn">← 回陣容設定</button>
        <button id="geNextStep" type="button" class="stage-primary-cta">陣容鎖定，開戰計時 →</button>
      </div>
    `;
  }

  // ==================== STAGE 4: BROADCAST REACTOR CLOCK + SCORE ARENA ====================
  function renderStep4TimerAndScore() {
    const circumference = 2 * Math.PI * 96;
    const ratio = session.durationSec > 0 ? session.remainingSec / session.durationSec : 0;
    const dashOffset = circumference * (1 - ratio);

    const scoreRows = currentGame.mode === 'solo'
      ? getActivePlayIds().map((pid, idx) => {
          const p = playerById(pid);
          const pal = TEAM_PALETTES[idx % TEAM_PALETTES.length];
          return {
            key: pid,
            label: p?.name || pid,
            color: pal.color,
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

    const maxAbs = Math.max(10, ...scoreRows.map(r => Math.abs(r.score)));

    return `
      <div class="arena-live-grid">
        <!-- Left: Broadcast Countdown Reactor -->
        <div id="geReactorWrap" class="reactor-card ${timerRunning ? 'is-running' : ''} ${session.remainingSec <= 10 && session.remainingSec > 0 ? 'is-urgent' : ''}">
          <div class="stage-kicker display-num">${currentGame.code} · LIVE TIMER</div>

          <div class="reactor-dial">
            <svg viewBox="0 0 220 220" class="reactor-svg">
              <circle cx="110" cy="110" r="104" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5" stroke-dasharray="4 6"/>
              <circle cx="110" cy="110" r="96" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="11"/>
              <circle id="geClockRing" cx="110" cy="110" r="96" fill="none" stroke="#30D158" stroke-width="11"
                stroke-linecap="round" transform="rotate(-90 110 110)"
                stroke-dasharray="${circumference}" stroke-dashoffset="${dashOffset}"
                style="transition: stroke-dashoffset 0.35s linear, stroke 0.3s ease;"/>
            </svg>
            <div class="reactor-center">
              <div id="geClockText" class="display-title reactor-digits">${formatClock(session.remainingSec)}</div>
              <div class="reactor-sub">
                ${session.timeUpReached ? '⏰ 時間到！由主持人推進' : `限時 ${formatClock(session.durationSec)}`}
              </div>
            </div>
          </div>

          <div class="reactor-main-btns">
            <button id="geBtnReadyGo" type="button" class="ready-go-btn">🎬 3·2·1 GO!</button>
            <button id="geBtnTimerToggle" type="button" class="stage-primary-cta" style="padding:11px 22px;">
              ${timerRunning ? '⏸ 暫停' : '▶ 開始'}
            </button>
            <button id="geBtnTimerReset" type="button" class="stage-ghost-btn">↺ 重置</button>
          </div>

          <div class="reactor-presets">
            <button type="button" class="preset-chip" data-add-sec="-30">-30s</button>
            <button type="button" class="preset-chip" data-add-sec="30">+30s</button>
            <button type="button" class="preset-chip" data-set-sec="60">1 分</button>
            <button type="button" class="preset-chip" data-set-sec="180">3 分</button>
            <button type="button" class="preset-chip" data-set-sec="300">5 分</button>
          </div>
        </div>

        <!-- Right: Live Arcade Scoreboard with Animated Bars -->
        <div class="scoreboard-panel">
          <div class="stage-kicker display-num">LIVE SCOREBOARD</div>
          <h3 class="display-title" style="margin:2px 0 12px; font-size:22px;">即時戰況記分板</h3>

          <div class="arcade-score-list">
            ${scoreRows.map(row => {
              const pct = Math.max(6, Math.min(100, Math.round((Math.max(0, row.score) / maxAbs) * 100)));
              return `
                <div class="arcade-score-card" style="--team-c:${row.color};">
                  <div class="arcade-score-top">
                    <div class="arcade-team-meta">
                      <span class="arcade-team-title">${row.label}</span>
                      <div class="arcade-mini-avatars">
                        ${row.members.map(m => avatarCircleHtml(m, 26)).join('')}
                      </div>
                    </div>

                    <div class="arcade-ctrl-group">
                      <button type="button" class="arcade-adj-btn" data-score-key="${row.key}" data-delta="-5">-5</button>
                      <button type="button" class="arcade-adj-btn" data-score-key="${row.key}" data-delta="-1">-1</button>
                      <input type="number" class="arcade-score-num display-title" value="${row.score}" data-score-input="${row.key}" />
                      <button type="button" class="arcade-adj-btn is-plus" data-score-key="${row.key}" data-delta="1">+1</button>
                      <button type="button" class="arcade-adj-btn is-plus" data-score-key="${row.key}" data-delta="5">+5</button>
                    </div>
                  </div>
                  <div class="arcade-bar-track">
                    <div class="arcade-bar-fill" style="width:${pct}%;"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="stage-cta-bar">
        <button id="gePrevStep" type="button" class="stage-ghost-btn">← 調整分組</button>
        <button id="geNextStep" type="button" class="stage-primary-cta">揭曉本關排名＆積分 →</button>
      </div>

      <!-- Fullscreen 3-2-1 GO Overlay -->
      <div id="geReadyOverlay" class="ge-ready-overlay">
        <div id="geReadyNum" class="display-title ge-ready-num">3</div>
      </div>
    `;
  }

  // ==================== STAGE 5: CHAMPION PODIUM & TICKETS ====================
  function renderStep5Settlement() {
    const { entries, playerResults, isTeam2Tie } = computeSettlement();
    const { players } = getState();
    const topThree = entries.slice(0, 3);
    // Podium visual order: 2nd (left), 1st (center elevated), 3rd (right)
    const podiumOrder = topThree.length >= 3
      ? [topThree[1], topThree[0], topThree[2]]
      : (topThree.length === 2 ? [topThree[0], topThree[1]] : topThree);

    const confettiPieces = Array.from({ length: 18 }, (_, i) => {
      const colors = ['#F5D07A', '#E11D48', '#30D158', '#60A5FA', '#FFFDF8'];
      return `<span class="confetti-bit" style="left:${4 + i * 5.3}%; animation-delay:${(i % 6) * 0.25}s; background:${colors[i % colors.length]};"></span>`;
    }).join('');

    return `
      <!-- Celebration Champion Podium -->
      <div class="podium-stage">
        <div class="confetti-rain" aria-hidden="true">${confettiPieces}</div>
        <div class="stage-kicker display-num" style="text-align:center;">${currentGame.code} · OFFICIAL RESULT</div>
        <h2 class="display-title podium-headline">${currentGame.name}・榮耀揭曉</h2>
        <p class="podium-sub">
          ${isTeam2Tie ? '🤝 雙方戰成平手，各自帶走 +6 個人積分！' : '原始分數結算完畢，個人積分已自動換算並同步寄生者！'}
        </p>

        <div class="podium-grid">
          ${podiumOrder.map(e => {
            const isChamp = e.rank === 1;
            const medal = e.rank === 1 ? '🥇' : (e.rank === 2 ? '🥈' : '🥉');
            return `
              <div class="podium-pillar ${isChamp ? 'is-champ' : ''}" style="--team-c:${e.color};">
                <div class="podium-medal">${medal}</div>
                <div class="podium-rank-label">第 ${e.rank} 名</div>
                <div class="podium-team-name display-title">${e.name}</div>
                <div class="podium-avatars">
                  ${e.memberIds.map(pid => avatarCircleHtml(playerById(pid), isChamp ? 44 : 36)).join('')}
                </div>
                <div class="podium-score-pill">
                  <span>${e.scoreLabel || `原始 ${e.rawScore} 分`}</span>
                  <strong>+${e.points} 積分</strong>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${entries.length > 3 ? `
          <div class="podium-rest-list">
            ${entries.slice(3).map(e => `
              <div class="podium-rest-row">
                <span><strong>#${e.rank}</strong> ${e.name}</span>
                <span>${e.scoreLabel || `原始 ${e.rawScore} 分`} · <strong style="color:var(--ap-gold);">+${e.points} 積分</strong></span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- 12 Collectible Point Tickets -->
      <div class="tickets-section">
        <div class="stage-kicker display-num">PERSONAL POINTS · 12 PLAYERS</div>
        <h3 class="display-title" style="margin:2px 0 14px; font-size:20px;">全員個人積分入帳清單</h3>

        <div class="tickets-grid">
          ${players.map(p => {
            const r = playerResults[p.id] || { role: 'rest', rank: null, points: 0, teamName: '本關休息' };
            const hostName = r.hostId ? (playerById(r.hostId)?.name || r.hostId) : '';
            const sub = r.role === 'parasite'
              ? `👻 寄生 → ${hostName}`
              : (r.role === 'rest' ? '💤 本關休息' : `第 ${r.rank} 名 · ${r.teamName}`);
            return `
              <div class="point-ticket ${r.role === 'parasite' ? 'is-parasite' : ''} ${r.points >= 10 ? 'is-gold' : ''}">
                ${avatarCircleHtml(p, 42)}
                <div style="min-width:0; flex:1;">
                  <div class="ticket-name">${p.name}</div>
                  <div class="ticket-sub">${sub}</div>
                </div>
                <div class="ticket-pts display-title">+${r.points}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="stage-cta-bar">
        <button id="gePrevStep" type="button" class="stage-ghost-btn">← 返回修正分數</button>
        <button id="geBtnCommit" type="button" class="stage-commit-cta">
          🏆 確認入帳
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
    else if (session.step === 4 && isCase() && session.investigation) {
      bodyHtml = renderCase(session, getState().players);
    } else if (session.step === 4 && isClown()) {
      bodyHtml = renderClownStage(session, getState().players);
    } else if (session.step === 4 && isArena()) {
      bodyHtml = arenaView();
    } else if (session.step === 4 && isSnow()) {
      bodyHtml = snowView();
    } else if (session.step === 4 && isMemory()) {
      bodyHtml = memoryView();
    } else if (session.step === 4 && isPuzzle()) {
      bodyHtml = renderPuzzleStage(session, getState().players);
    } else if (session.step === 4) bodyHtml = renderStep4TimerAndScore();
    else bodyHtml = renderStep5Settlement();

    rootEl.classList.toggle('g2-arcade', isClown());
    rootEl.innerHTML = `
      <div class="quest-topbar">
        <button id="geBackLobby" type="button" class="back-pill">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          暫存返回大廳
        </button>

        <div class="quest-track">
          ${STEPS.map(s => {
            const cls = s.num === session.step ? 'is-current' : (s.num < session.step ? 'is-done' : '');
            return `
              <button type="button" class="quest-node ${cls}" data-jump-step="${s.num}">
                <span class="quest-icon">${s.num < session.step ? '✓' : s.icon}</span>
                <span class="quest-label">${s.short}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="quest-stage-body">
        ${bodyHtml}
      </div>
    `;

    if (isCase()) {
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = session.investigation ? '案件鑑定' : '尋寶行動';
      if (session.step === 4 && !session.investigation) {
        rootEl.querySelector('.scoreboard-panel').outerHTML = searchBoard(session);
        rootEl.querySelector('#geNextStep').remove();
        rootEl.querySelector('.reactor-presets')?.remove();
      }
      if (session.step === 5) {
        const prev = rootEl.querySelector('#gePrevStep');
        prev.textContent = session.investigation ? '← 返回受罰名單' : '重新開始調查';
        if (session.investigation) {
          const p = document.createElement('p');
          p.className = 'ci-summary';
          p.textContent = session.investigation.penalty === 'done' ? '處罰已完成' : '已跳過處罰';
          rootEl.querySelector('.tickets-section').prepend(p);
        }
      }
    }

    if (isClown()) {
      const phaseLabels = { lineup: '上場抽籤', run: '紅鼻子挑戰', judge: '三順位裁決', cocktail: '特調儀式' };
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = phaseLabels[session.clown?.phase] || '紅鼻子挑戰';
      if (session.step === 5) {
        const prev = rootEl.querySelector('#gePrevStep');
        prev.textContent = session.clown ? '← 返回特調儀式' : '重新開始挑戰';
        if (session.clown) {
          const p = document.createElement('p');
          p.className = 'ci-summary';
          p.textContent = session.clown.penalty === 'done' ? '特調處罰已完成' : '已跳過特調處罰';
          rootEl.querySelector('.tickets-section').prepend(p);
        }
      }
    }

    if (isPuzzle()) {
      const p = session.puzzle;
      const lbl = p?.phase === 'draw' ? '賽程抽籤'
        : (p?.phase === 'ceremony' ? '調酒儀式'
          : ({ q1: '資格賽①', q2: '資格賽②', loser: '敗部賽', final: '萬胖歸宗' }[p?.activeMatch] || '拼圖對決'));
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = lbl;
      if (session.step === 5) {
        const prev = rootEl.querySelector('#gePrevStep');
        prev.textContent = session.puzzle ? '← 返回調酒儀式' : '重新開始賽程';
        if (session.puzzle) {
          const pNote = document.createElement('p');
          pNote.className = 'ci-summary';
          pNote.textContent = session.puzzle.penalty === 'done' ? '特調處罰已完成' : '已跳過特調處罰';
          rootEl.querySelector('.tickets-section').prepend(pNote);
        }
      }
    }

    if (isMemory()) {
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = '回憶排序';
      if (session.step === 5) rootEl.querySelector('#gePrevStep').textContent = session.memory ? '← 返回核對' : '重新分隊';
    }
    if (isSnow()) {
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = '雪夜偵查';
      if (session.step === 5) rootEl.querySelector('#gePrevStep').textContent = session.snow ? '← 返回調酒配對' : '重新確認名單';
    }
    if (isArena()) {
      rootEl.querySelector('[data-jump-step="4"] .quest-label').textContent = '問題對決';
      if (session.step === 3) rootEl.querySelector('#geNextStep').textContent = '陣容鎖定，猜拳選先後攻 →';
      if (session.step === 5) rootEl.querySelector('#gePrevStep').textContent = session.arena ? '← 返回配對' : '重新分隊';
    }
    // Global nav bindings
    document.getElementById('geBackLobby')?.addEventListener('click', () => {
      if (committing || isShuffling) return;
      if (timerRunning) pauseTimer();
      if (isClown()) pauseClownTimer(session);
      if (isPuzzle()) pausePuzzleStopwatch(session);
      if (isArena()) pauseArena(session);
      if (isSnow()) pauseSnow(session);
      if (isMemory()) pauseMemory(session);
      stopAllRuntime();
      persist();
      onExitToLobby?.();
    });
    rootEl.querySelectorAll('[data-jump-step]').forEach(btn => {
      btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.jumpStep, 10)));
    });
    document.getElementById('gePrevStep')?.addEventListener('click', () => {
      if (isCase() && session.step === 5 && !session.investigation) goToStep(3);
      else if (isClown() && session.step === 5 && !session.clown) goToStep(3);
      else if (isPuzzle() && session.step === 5 && !session.puzzle) goToStep(3);
      else goToStep(session.step - 1);
    });
    document.getElementById('geNextStep')?.addEventListener('click', () => goToStep(session.step + 1));

    if (isMemory() && [1,4].includes(session.step)) {
      bindMemory(rootEl,session,{players:getState().players,voice:voiceCtrl,save:persist,finish:()=>goToStep(5),toast:showToast});
      if (session.step === 4) return;
    }
    if (isSnow() && [1,4].includes(session.step)) {
      bindSnow(rootEl,session,{players:getState().players,voice:voiceCtrl,music,save:persist,finish:()=>goToStep(5),toast:showToast})
        .catch(()=>showToast('雪人載入失敗，請檢查相片與裝置儲存空間'));
      if (session.step === 4) return;
    }
    if (isArena() && [1,4].includes(session.step)) {
      bindArena(rootEl,session,{players:getState().players,voice:voiceCtrl,save:persist,finish:()=>goToStep(5),toast:showToast})
        .catch(()=>showToast('無法載入人物題庫，請確認瀏覽器儲存空間'));
      if (session.step === 4) return;
    }
    // Step 1 bindings
    if (session.step === 1) {
      rootEl.querySelectorAll('[data-voice-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.voicePick;
          saveVoiceId(id);
          const prof = VOICE_PROFILES.find(v => v.id === id);
          if (prof) voiceCtrl?.playFile(getBriefingVoiceSrc(id), prof.name);
          render();
        });
      });
      document.getElementById('geVoicePlay')?.addEventListener('click', () => {
        const vState = voiceCtrl?.getState();
        if (vState?.playing || vState?.paused) {
          voiceCtrl.togglePause();
        } else {
          const vid = getSavedVoiceId();
          const prof = VOICE_PROFILES.find(v => v.id === vid) || VOICE_PROFILES[0];
          voiceCtrl?.playFile(getBriefingVoiceSrc(vid), prof.name);
        }
        render();
      });
      document.getElementById('geVoiceReplay')?.addEventListener('click', () => {
        const vid = getSavedVoiceId();
        const prof = VOICE_PROFILES.find(v => v.id === vid) || VOICE_PROFILES[0];
        voiceCtrl?.playFile(getBriefingVoiceSrc(vid), prof.name);
      });
    }

    // Step 2 bindings
    if (session.step === 2) {
      document.getElementById('geBtnAllPlay')?.addEventListener('click', () => {
        if (session.parasiteLocked) return;
        getState().players.forEach(p => { session.roles[p.id] = p.status === 'absent' ? 'rest' : 'play'; });
        session.parasiteHosts = {};
        persist();
        SFX.click();
        render();
      });
      document.getElementById('geBtnDefaultParasite')?.addEventListener('click', () => {
        if (session.parasiteLocked) return;
        session.parasiteHosts = {};
        getState().players.forEach(p => {
          session.roles[p.id] = p.status === 'absent' ? 'rest' : DEFAULT_PARASITE_IDS.includes(p.id) ? 'parasite' : 'play';
        });
        persist();
        SFX.click();
        render();
      });
      rootEl.querySelectorAll('[data-cycle-role]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (session.parasiteLocked) return;
          const pid = btn.dataset.cycleRole;
          if (playerById(pid).status === 'absent') {
            session.roles[pid] = 'rest';
            persist();
            render();
            return showToast('此人未出席，請先更新出席狀態');
          }
          const order = ['play', 'parasite', 'rest'];
          session.roles[pid] = order[(order.indexOf(session.roles[pid] || 'play') + 1) % order.length];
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
          SFX.correct();
          render();
        });
      });
      document.getElementById('geLockParasite')?.addEventListener('click', () => {
        const playIds = getActivePlayIds();
        const parasites = getParasiteIds();
        const unbound = parasites.filter(pid => !playIds.includes(session.parasiteHosts[pid]));
        if (unbound.length > 0) {
          showToast('請先替每位寄生者選擇宿主再封印');
          return;
        }
        session.parasiteLocked = true;
        persist();
        SFX.bindLock();
        voiceCtrl?.playFile('./assets/audio/voice/cue-parasite-locked.mp3', '命運寄生封印');
        showToast('🔒 命運寄生已封印！開局後不可反悔');
        render();
      });
      document.getElementById('geUnlockParasite')?.addEventListener('click', () => {
        if (!confirm('確定要解除命運封印進行修改嗎？')) return;
        session.parasiteLocked = false;
        persist();
        render();
      });
    }

    // Step 3 bindings
    if (session.step === 3 && currentGame.mode !== 'solo') {
      document.getElementById('geBtnShuffle')?.addEventListener('click', () => {
        if (drawAnimTimer) return;
        isShuffling = true;
        let ticks = 0;
        drawAnimTimer = setInterval(() => {
          ensureTeamsInitialized(true);
          SFX.drawSpin();
          render();
          ticks++;
          if (ticks >= 8) {
            clearInterval(drawAnimTimer);
            drawAnimTimer = null;
            isShuffling = false;
            SFX.go();
            persist();
            render();
            showToast('🎲 隨機抽籤分組完成！');
          }
        }, 105);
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
          if (isShuffling) return;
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
            showToast('⇄ 已交換兩位隊員！');
          }
          swapSource = null;
          persist();
          render();
        });
      });
    }

    if (session.step === 4 && isCase()) {
      bindCase(rootEl, session, {
        players:getState().players, voice:voiceCtrl, save:persist, render,
        finish:finishSearch, toast:showToast
      });
      if (session.investigation) return;
    }

    if (session.step === 4 && isClown()) {
      bindClownStage(rootEl, session, {
        players: getState().players,
        voice: voiceCtrl,
        save: persist,
        render,
        finish: () => goToStep(5),
        toast: showToast
      });
      return;
    }

    if (session.step === 4 && isPuzzle()) {
      bindPuzzleStage(rootEl, session, {
        players: getState().players,
        voice: voiceCtrl,
        save: persist,
        render,
        finish: () => goToStep(5),
        toast: showToast
      });
      return;
    }

    // Step 4 bindings
    if (session.step === 4) {
      document.getElementById('geBtnReadyGo')?.addEventListener('click', triggerReadyGo);
      document.getElementById('geBtnTimerToggle')?.addEventListener('click', () => {
        if (timerRunning) pauseTimer();
        else startTimer();
      });
      document.getElementById('geBtnTimerReset')?.addEventListener('click', () => {
        if (!timerRunning || confirm('計時中，確定要重置時間？')) resetTimer();
      });

      rootEl.querySelectorAll('[data-add-sec]').forEach(btn => {
        btn.addEventListener('click', () => {
          const delta = parseInt(btn.dataset.addSec, 10);
          session.remainingSec = Math.max(5, session.remainingSec + delta);
          session.durationSec = Math.max(session.durationSec, session.remainingSec);
          if (timerRunning) session.deadline = Date.now() + session.remainingSec * 1000;
          cue30Played = session.remainingSec < 30;
          session.timeUpReached = false;
          persist();
          render();
          renderTimerDigitsOnly();
        });
      });
      rootEl.querySelectorAll('[data-set-sec]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (timerRunning && !confirm('計時中，確定要設定新時間？')) return;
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
        const num = Number(val);
        if (!Number.isFinite(num) || !String(val).trim()) {
          showToast('請輸入有效分數');
          render();
          return;
        }
        session.marked ??= {};
        session.marked[key] = true;
        session.reviewed = false;
        if (currentGame.mode === 'solo') {
          session.soloScores[key] = num;
        } else {
          const team = session.teams.find(t => t.id === key);
          if (team) team.rawScore = num;
        }
        persist();
        updateTugBars();
      };

      rootEl.querySelectorAll('[data-score-key]').forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.scoreKey;
          const delta = parseInt(btn.dataset.delta, 10);
          const input = rootEl.querySelector(`[data-score-input="${key}"]`);
          const nextVal = (Number(input?.value) || 0) + delta;
          if (input) input.value = String(nextVal);
          applyScore(key, nextVal);
          spawnScoreFloat(btn, delta);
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
      const savedResult = getState().gameState.completedIds.includes(currentGame.id);
      const commitButton = document.getElementById('geBtnCommit');
      if (savedResult) commitButton.textContent = session.reviewed ? '確認覆寫成績' : '已入帳';
      commitButton.disabled = !session.reviewed;
      document.getElementById('geBtnCommit')?.addEventListener('click', async () => {
        if (committing) return;
        const error = rosterError(true);
        if (error) return showToast(error);
        if (!session.reviewed) return showToast('請先返回計分頁核對成績');
        const overwrite = getState().gameState.completedIds.includes(currentGame.id);
        if (overwrite && !confirm('本關已入帳，將覆寫成績與個人積分。確定更新？')) return;
        committing = true;
        const settlement = computeSettlement();
        if (isArena()) {
          if (!arenaReady(session)) {
            committing = false;
            return showToast('請先完成對決及特調配對');
          }
          settlement.arenaReport = arenaReport(session);
        }
        if (isSnow()) {
          if (!snowReady(session)) {
            committing = false;
            return showToast('請先完成調酒配對');
          }
          settlement.snowReport = snowReport(session);
        }
        if (isMemory()) {
          if (!memoryReady(session)) {
            committing = false;
            return showToast('請完成回憶揭曉及處罰流程');
          }
          settlement.memoryReport = memoryReport(session);
        }
        if (isCase()) {
          if (!caseReady(session)) {
            committing = false;
            return showToast('請先完成三階段鑑定與處罰流程');
          }
          settlement.caseReport = {
            ...tally(session), records:structuredClone(session.investigation.records),
            penalty:penaltyRecord(session, getState().players)
          };
        }
        if (isClown()) {
          if (!clownReady(session)) {
            committing = false;
            return showToast('請先完成全部組別挑戰、三順位裁決與特調儀式');
          }
          settlement.clownReport = buildClownReport(session, getState().players);
        }
        if (isPuzzle()) {
          if (!puzzleReady(session)) {
            committing = false;
            return showToast('請先完成三階段賽程與調酒儀式');
          }
          settlement.puzzleReport = buildPuzzleReport(session, getState().players);
        }
        SFX.victory();
        stopAllRuntime();
        try {
          await onCommitResult?.(currentGame.id, settlement);
        } catch {
          showToast('成績保存失敗，請保留畫面並重試');
        } finally {
          committing = false;
        }
      });
    }
  }

  return {
    openGame,
    stopAllRuntime,
    getActiveStageGameId: () => (currentGame && session?.step === 1 ? currentGame.id : null)
  };
}
