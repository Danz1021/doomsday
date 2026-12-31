// GAME 03｜人臉拼拼湊湊專屬舞台（種子抽籤 → 資格賽 → 敗部排名賽 → 三強爭霸萬胖歸宗 → 調酒儀式）
import { SCORING_TABLES } from './games-data.js';
import { getAvatarSrc } from './players-ui.js';
import { SFX } from './sfx-voice.js';
import { renderSceneToCanvas } from './three-stage.js';

const MAX_ATTEMPTS = 3;

const MATCH_META = {
  q1: {
    code: 'QUALIFIER 01',
    short: '資格賽①',
    title: '第一階段｜資格賽第一場',
    subtitle: '「誰才是真正的整形名醫？」勝者挺進三強，敗者落入敗部！',
    boardLabels: ['盲選人臉板 ①', '盲選人臉板 ②'],
    faces: [
      { board: '盲選人臉板 ①', name: '阿謙', src: './assets/game03/faces/q1-1-aqian.jpg' },
      { board: '盲選人臉板 ②', name: '熱狗', src: './assets/game03/faces/q1-2-hotdog.jpg' }
    ],
    nextKey: 'q2',
    nextLabel: '進入第二場資格賽 →'
  },
  q2: {
    code: 'QUALIFIER 02',
    short: '資格賽②',
    title: '第一階段｜資格賽第二場',
    subtitle: '「誰才是真正的整形名醫？」勝者挺進三強，敗者落入敗部！',
    boardLabels: ['盲選人臉板 ①', '盲選人臉板 ②'],
    faces: [
      { board: '盲選人臉板 ①', name: '鄭玄', src: './assets/game03/faces/q2-1-zhengxuan.jpg' },
      { board: '盲選人臉板 ②', name: '酥酥', src: './assets/game03/faces/q2-2-susu.jpg' }
    ],
    nextKey: 'loser',
    nextLabel: '進入敗部排名賽 →'
  },
  loser: {
    code: 'LOSER BRACKET',
    short: '敗部排名賽',
    title: '第二階段｜敗部排名賽',
    subtitle: '「手術可以失敗，但不能連執照都保不住！」勝者第 4 名，敗者第 5 名喝冠軍特調！',
    boardLabels: ['盲選人臉板 ①', '盲選人臉板 ②'],
    faces: [
      { board: '盲選人臉板 ①', name: '阿姍', src: './assets/game03/faces/loser-1-ashan.jpg' },
      { board: '盲選人臉板 ②', name: '桑尼', src: './assets/game03/faces/loser-2-sunny.jpg' }
    ],
    nextKey: 'final',
    nextLabel: '進入三強爭霸賽・萬胖歸宗 →'
  },
  final: {
    code: 'GRAND FINALS',
    short: '三強萬胖歸宗',
    title: '第三階段｜三強爭霸賽・萬胖歸宗',
    subtitle: '「看了這麼多年的胖子，你真的知道他的五官長在哪裡嗎？」三組盲選胖子型態一決高下！',
    boardLabels: ['胖子型態 ①', '胖子型態 ②', '胖子型態 ③'],
    faces: [
      { board: '胖子型態 ①', name: '胖子一', src: './assets/game03/faces/final-1-fat1.jpg' },
      { board: '胖子型態 ②', name: '胖子二', src: './assets/game03/faces/final-2-fat2.jpg' },
      { board: '胖子型態 ③', name: '胖子三', src: './assets/game03/faces/final-3-fat3.jpg' }
    ],
    nextKey: null,
    nextLabel: '公布最終名次＆調酒配對 →'
  }
};

function faceForBoard(matchKey, boardLabel) {
  const list = MATCH_META[matchKey]?.faces || [];
  return list.find(f => f.board === boardLabel) || list[0] || null;
}

const esc = (v) => String(v ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

function shuffleArr(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function fmtStopwatch(totalSec) {
  const s = Math.max(0, Number(totalSec) || 0);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function fmtSecShort(sec) {
  if (sec == null) return '--';
  return `${Number(sec).toFixed(1)} 秒`;
}

function avatarHtml(player, size = 40) {
  const src = player ? getAvatarSrc(player) : '';
  const initial = player ? player.name.slice(0, 1) : '?';
  return `<span class="ge-avatar" style="width:${size}px; height:${size}px;">${
    src ? `<img src="${esc(src)}" alt="${esc(player.name)}" />` : `<span>${esc(initial)}</span>`
  }</span>`;
}

function createMatch(teamIds, boardLabels) {
  const boards = {};
  const results = {};
  teamIds.forEach((tid, idx) => {
    boards[tid] = boardLabels[idx] || `人臉板 #${idx + 1}`;
    results[tid] = { attempts: 0, status: 'pending', timeSec: null, correctParts: null };
  });
  return {
    teamIds: [...teamIds],
    boards,
    elapsedBaseMs: 0,
    startedAt: null,
    results,
    tieOrder: [],
    answerRevealed: false
  };
}

function getMatchElapsedSec(match) {
  if (!match) return 0;
  const live = match.startedAt ? Math.max(0, Date.now() - match.startedAt) : 0;
  return Math.round(((match.elapsedBaseMs || 0) + live) / 100) / 10;
}

function isTeamFinalized(r) {
  if (!r) return false;
  if (r.status === 'passed') return r.timeSec != null;
  if (r.status === 'failed') return r.timeSec != null && r.correctParts !== null && r.correctParts !== undefined;
  return false;
}

function effectiveParts(r) {
  if (!r) return -1;
  if (r.status === 'passed') return 5;
  return r.correctParts ?? -1;
}

export function rankMatchTeams(match) {
  if (!match || !match.teamIds?.length) {
    return { ready: false, hasExactTie: false, ordered: [] };
  }
  const rows = match.teamIds.map(tid => {
    const r = match.results?.[tid] || { attempts: 0, status: 'pending', timeSec: null, correctParts: null };
    return {
      tid,
      ...r,
      finalized: isTeamFinalized(r),
      parts: effectiveParts(r)
    };
  });

  const ready = rows.every(r => r.finalized);
  const tieOrder = match.tieOrder || [];

  const ordered = [...rows].sort((a, b) => {
    if (a.finalized !== b.finalized) return a.finalized ? -1 : 1;
    if (!a.finalized) return 0;
    if (a.parts !== b.parts) return b.parts - a.parts;
    if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
    const ia = tieOrder.indexOf(a.tid);
    const ib = tieOrder.indexOf(b.tid);
    if (ia !== -1 || ib !== -1) {
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    }
    return 0;
  });

  // A choice orders only the tied rows. One remaining team needs no vote.
  let candidates = [];
  let decisionRank = null;
  if (ready) {
    for (let i = 0; i < ordered.length; i++) {
      const row = ordered[i];
      if (tieOrder.includes(row.tid)) continue;
      const group = ordered.filter(other => other.parts === row.parts &&
        other.timeSec === row.timeSec && !tieOrder.includes(other.tid));
      if (group.length > 1) {
        candidates = group.map(other => other.tid);
        decisionRank = i + 1;
        break;
      }
    }
  }
  return { ready, hasExactTie: candidates.length > 1, candidates, decisionRank, ordered };
}

function sameTeamSet(a = [], b = []) {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

export function syncPuzzleBracket(session) {
  const p = session.puzzle;
  if (!p || p.revision) return;
  const q1Rank = rankMatchTeams(p.matches.q1);
  const q2Rank = rankMatchTeams(p.matches.q2);

  if (q1Rank.ready && !q1Rank.hasExactTie && q2Rank.ready && !q2Rank.hasExactTie) {
    const q1Win = q1Rank.ordered[0].tid;
    const q1Lose = q1Rank.ordered[1].tid;
    const q2Win = q2Rank.ordered[0].tid;
    const q2Lose = q2Rank.ordered[1].tid;

    const desiredLoser = [q1Lose, q2Lose];
    if (!sameTeamSet(p.matches.loser.teamIds, desiredLoser)) {
      p.matches.loser = createMatch(desiredLoser, MATCH_META.loser.boardLabels);
      p.penalty = null;
    }

    const desiredFinal = [q1Win, q2Win, p.seedId].filter(Boolean);
    if (!sameTeamSet(p.matches.final.teamIds, desiredFinal)) {
      p.matches.final = createMatch(desiredFinal, MATCH_META.final.boardLabels);
      p.penalty = null;
    }
  } else {
    if (p.matches.loser.teamIds.length) {
      p.matches.loser = createMatch([], MATCH_META.loser.boardLabels);
    }
    if (p.matches.final.teamIds.length) {
      p.matches.final = createMatch([], MATCH_META.final.boardLabels);
    }
  }
}

export function ensurePuzzleState(session) {
  const teams = session.teams || [];
  const ids = teams.map(t => t.id);

  if (!session.puzzle || typeof session.puzzle !== 'object') {
    session.puzzle = {
      phase: 'draw',
      drawn: false,
      seedId: ids[4] || ids[ids.length - 1] || '',
      activeMatch: 'q1',
      matches: {
        q1: createMatch(ids.slice(0, 2), MATCH_META.q1.boardLabels),
        q2: createMatch(ids.slice(2, 4), MATCH_META.q2.boardLabels),
        loser: createMatch([], MATCH_META.loser.boardLabels),
        final: createMatch([], MATCH_META.final.boardLabels)
      },
      penalty: null
    };
  }

  // Validate team membership matches current session.teams
  const p = session.puzzle;
  const known = new Set([
    ...(p.matches?.q1?.teamIds || []),
    ...(p.matches?.q2?.teamIds || []),
    p.seedId
  ].filter(Boolean));
  const valid = ids.length === 5 && ids.every(id => known.has(id)) && known.size === 5;
  if (!valid && ids.length >= 5) {
    p.phase = 'draw';
    p.drawn = false;
    p.seedId = ids[4];
    p.activeMatch = 'q1';
    p.matches = {
      q1: createMatch(ids.slice(0, 2), MATCH_META.q1.boardLabels),
      q2: createMatch(ids.slice(2, 4), MATCH_META.q2.boardLabels),
      loser: createMatch([], MATCH_META.loser.boardLabels),
      final: createMatch([], MATCH_META.final.boardLabels)
    };
    p.penalty = null;
  }

  syncPuzzleBracket(session);
  return p;
}

// ==================== RANKING & SETTLEMENT ====================
function formatResultTag(stageName, r) {
  if (!r || !isTeamFinalized(r)) return `${stageName} 進行中`;
  if (r.status === 'passed') return `${stageName} 5/5 · ${fmtSecShort(r.timeSec)}`;
  return `${stageName} ${r.correctParts}/5 部位 · ${fmtSecShort(r.timeSec)}`;
}

export function computePuzzleRanking(session, players) {
  const p = ensurePuzzleState(session);
  const teamMap = Object.fromEntries((session.teams || []).map(t => [t.id, t]));
  const finalRank = rankMatchTeams(p.matches.final);
  const loserRank = rankMatchTeams(p.matches.loser);
  const q1Rank = rankMatchTeams(p.matches.q1);
  const q2Rank = rankMatchTeams(p.matches.q2);

  const allMatchesDone = !p.revision && q1Rank.ready && !q1Rank.hasExactTie
    && q2Rank.ready && !q2Rank.hasExactTie
    && loserRank.ready && !loserRank.hasExactTie
    && finalRank.ready && !finalRank.hasExactTie;

  const rankedIds = [];
  const labelMap = {};

  if (finalRank.ready) {
    finalRank.ordered.forEach(r => {
      rankedIds.push(r.tid);
      labelMap[r.tid] = formatResultTag('三強賽', r);
    });
  }
  if (loserRank.ready) {
    loserRank.ordered.forEach((r, idx) => {
      rankedIds.push(r.tid);
      labelMap[r.tid] = formatResultTag(idx === 0 ? '敗部勝' : '敗部敗', r);
    });
  }

  // Fallback fill for preview before all matches finish
  (session.teams || []).forEach(t => {
    if (!rankedIds.includes(t.id)) {
      rankedIds.push(t.id);
      labelMap[t.id] = '賽程進行中';
    }
  });

  const table = SCORING_TABLES.rank5; // [10, 8, 6, 4, 3]
  const entries = rankedIds.map((tid, idx) => {
    const team = teamMap[tid];
    const rank = idx + 1;
    const points = table[Math.min(idx, table.length - 1)] ?? 3;
    return {
      key: tid,
      name: team?.name || tid,
      color: team?.color || '#16A34A',
      memberIds: [...(team?.memberIds || [])],
      rank,
      points,
      rawScore: Math.max(0, 1000 - rank * 100),
      scoreLabel: labelMap[tid]
    };
  });

  const playerResults = {};
  entries.forEach(e => {
    e.memberIds.forEach(pid => {
      playerResults[pid] = {
        role: 'play',
        rank: e.rank,
        points: e.points,
        rawScore: e.rawScore,
        scoreLabel: e.scoreLabel,
        teamName: e.name,
        hostId: null
      };
    });
  });

  players.forEach(pl => {
    const role = session.roles[pl.id];
    if (role === 'parasite') {
      const hostId = session.parasiteHosts[pl.id];
      const hostRes = hostId ? playerResults[hostId] : null;
      playerResults[pl.id] = hostRes
        ? { ...hostRes, role: 'parasite', hostId }
        : { role: 'parasite', rank: null, points: 0, rawScore: 0, teamName: '未綁定宿主', hostId: null };
    } else if (role === 'rest' || !playerResults[pl.id]) {
      playerResults[pl.id] = {
        role: 'rest',
        rank: null,
        points: 0,
        rawScore: 0,
        teamName: '本關休息',
        hostId: null
      };
    }
  });

  const parasitesForTeam = (teamEntry) => {
    if (!teamEntry) return [];
    const set = new Set(teamEntry.memberIds);
    return players.filter(pl => session.roles[pl.id] === 'parasite' && set.has(session.parasiteHosts[pl.id]));
  };

  return {
    entries,
    playerResults,
    allMatchesDone,
    isTeam2Tie: false,
    parasitesForTeam,
    matchStatus: { q1: q1Rank, q2: q2Rank, loser: loserRank, final: finalRank }
  };
}

export function puzzleReady(session) {
  const p = session.puzzle;
  if (!p || p.revision || !p.drawn || p.phase !== 'ceremony') return false;
  if (!['done', 'skip'].includes(p.penalty)) return false;
  const q1 = rankMatchTeams(p.matches.q1);
  const q2 = rankMatchTeams(p.matches.q2);
  const loser = rankMatchTeams(p.matches.loser);
  const final = rankMatchTeams(p.matches.final);
  return q1.ready && !q1.hasExactTie && q2.ready && !q2.hasExactTie
    && loser.ready && !loser.hasExactTie && final.ready && !final.hasExactTie;
}

export function buildPuzzleReport(session, players) {
  const p = ensurePuzzleState(session);
  const res = computePuzzleRanking(session, players);
  return {
    seedId: p.seedId,
    matches: structuredClone(p.matches),
    penalty: p.penalty,
    standings: res.entries.map(e => ({ teamId: e.key, rank: e.rank, points: e.points, scoreLabel: e.scoreLabel }))
  };
}

// ==================== SUB-STEP HEADER ====================
function renderPhaseBar(phase, activeMatch) {
  const items = [
    { key: 'draw', label: '賽程抽籤', icon: '🎲' },
    { key: 'q1', label: '資格賽①', icon: '🩺' },
    { key: 'q2', label: '資格賽②', icon: '🩺' },
    { key: 'loser', label: '敗部排名賽', icon: '⚔️' },
    { key: 'final', label: '三強萬胖歸宗', icon: '👑' },
    { key: 'ceremony', label: '調酒儀式', icon: '🍸' }
  ];
  const curKey = phase === 'match' ? activeMatch : phase;
  const curIdx = items.findIndex(x => x.key === curKey);
  return `
    <div class="g3-phase-bar">
      ${items.map((it, i) => {
        const cls = i === curIdx ? 'is-now' : (i < curIdx ? 'is-past' : '');
        return `<div class="g3-phase-pill ${cls}"><span>${i < curIdx ? '✓' : it.icon}</span><span>${it.label}</span></div>`;
      }).join('')}
    </div>
  `;
}

// ==================== VIEW A: BRACKET DRAW ====================
function renderDrawView(session, players) {
  const p = ensurePuzzleState(session);
  const byId = Object.fromEntries(players.map(pl => [pl.id, pl]));
  const teamMap = Object.fromEntries(session.teams.map(t => [t.id, t]));

  const teamChip = (tid) => {
    const t = teamMap[tid];
    if (!t || !p.drawn) return '<div class="g3-team-slot is-empty">待抽籤</div>';
    return `
      <div class="g3-team-slot" style="--team-c:${t.color};">
        <div class="g3-slot-avatars">
          ${t.memberIds.map(pid => avatarHtml(byId[pid], 36)).join('')}
        </div>
        <div class="g3-slot-info">
          <strong>${esc(t.name)}</strong>
          <span>${t.memberIds.map(pid => esc(byId[pid]?.name || pid)).join('・')}</span>
        </div>
      </div>
    `;
  };

  return `
    <div class="g3-hero-strip">
      <div class="g3-hero-left">
        <div class="stage-kicker display-num">GAME 03 · TOURNAMENT DRAW</div>
        <h2 class="display-title g3-title">三階段賽程抽籤</h2>
        <p class="stage-sub">由電腦隨機抽出 <strong>1 組輪空種子</strong> 直接晉級三強，其餘 4 組分為兩場資格賽對決！</p>
      </div>
      <div class="g3-hero-actions">
        <button type="button" class="stage-primary-cta" data-g3="shuffle-bracket">🎲 電腦隨機抽籤</button>
        <button type="button" class="stage-ghost-btn" data-g3="speak-draw">🔊 播報抽籤</button>
      </div>
    </div>

    <div class="g3-bracket-preview">
      <!-- Qualifier 1 -->
      <div class="g3-bracket-card">
        <div class="g3-bracket-head">
          <span class="g3-tag display-num">MATCH 01</span>
          <strong>資格賽第一場</strong>
        </div>
        ${teamChip(p.matches.q1.teamIds[0])}
        <div class="g3-vs-divider">VS</div>
        ${teamChip(p.matches.q1.teamIds[1])}
      </div>

      <!-- Qualifier 2 -->
      <div class="g3-bracket-card">
        <div class="g3-bracket-head">
          <span class="g3-tag display-num">MATCH 02</span>
          <strong>資格賽第二場</strong>
        </div>
        ${teamChip(p.matches.q2.teamIds[0])}
        <div class="g3-vs-divider">VS</div>
        ${teamChip(p.matches.q2.teamIds[1])}
      </div>

      <!-- Seed Bye -->
      <div class="g3-bracket-card is-seed">
        <div class="g3-bracket-head">
          <span class="g3-tag is-gold display-num">SEED · 輪空晉級</span>
          <strong>👑 幸運種子組</strong>
        </div>
        ${teamChip(p.seedId)}
        <p class="g3-seed-note">免戰資格賽，直接保底挺進最終「三強爭霸賽・萬胖歸宗」！</p>
      </div>
    </div>

    <div class="stage-cta-bar">
      <button id="gePrevStep" type="button" class="stage-ghost-btn">← 回分組調整</button>
      <button type="button" class="stage-primary-cta" data-g3="start-matches" ${p.drawn ? '' : 'disabled'}>
        🩺 確認賽程・開始第一場資格賽 →
      </button>
    </div>
  `;
}

// ==================== VIEW B: LIVE MATCH WORKBENCH ====================
// The live desk is a separate view so the controls stay in fixed positions
// when another team passes or exhausts its three attempts.
function refereeView(p, teams, players) {
  const m = p.matches[p.activeMatch];
  const running = !!m.startedAt;
  const locked = m.teamIds.every(id => m.results[id].status !== 'pending');
  const action = (name, label, tid, disabled = false, extra = '') =>
    `<button type="button" data-g3="${name}" data-tid="${tid}" ${disabled ? 'disabled' : ''} ${extra}>${label}</button>`;
  return `<dialog class="g3-live" aria-label="現場驗收">
    <header>
      <div><small>${MATCH_META[p.activeMatch].short}</small>
        <strong>${running ? '驗收中' : locked ? '已停錶' : '暫停中'}</strong></div>
      <output id="g3WatchDigits">${fmtStopwatch(getMatchElapsedSec(m))}</output>
      <div class="g3-live-nav">
        ${!locked ? action('toggle-watch', running ? '暫停' : '繼續', '', false, 'id="g3BtnToggle"') : ''}
        ${!running ? action('review', locked ? '核對成績' : '回賽程', '') : ''}
      </div>
    </header>
    <div class="g3-lanes" style="--lanes:${m.teamIds.length}">
    ${m.teamIds.map(tid => {
      const team = teams[tid];
      const r = m.results[tid];
      const pending = r.status === 'pending';
      const passed = r.status === 'passed';
      const board = m.boards[tid].slice(-1);
      const names = team.memberIds.map(id => esc(players[id]?.name || id)).join(' · ');
      return `<article class="g3-lane" style="--lane:${team.color}">
        <div class="g3-lane-id">
          <div class="g3-lane-faces">${team.memberIds.map(id => avatarHtml(players[id], 50)).join('')}</div>
          <div class="g3-lane-title"><b>${esc(team.name)}</b><span>${names}</span></div>
          <em>板 ${esc(board)}</em>
        </div>
        <div class="g3-lane-info">
          <span>${pending ? '剩餘 ' + (MAX_ATTEMPTS-r.attempts) + ' / 3 次' : fmtSecShort(r.timeSec)}</span>
          ${action('undo-team', '撤銷一次', tid, !r.attempts)}
        </div>
        ${pending ? `<div class="g3-lane-actions">
          ${action('check-pass','✓ 通過',tid,!running)}
          ${action('check-fail','✕ 失敗',tid,!running)}
        </div>` : passed ? `<strong class="g3-live-pass">✓ 通過 · 5 / 5</strong>` :
        `<div class="g3-live-parts">
          <span>${r.correctParts == null ? '請選正確部位數' : '正確 ' + r.correctParts + ' 處'}</span>
          <div>${[0,1,2,3,4].map(n => action('set-parts', n, tid, false,
            `data-parts="${n}" aria-pressed="${r.correctParts === n}"`)).join('')}</div>
        </div>`}
      </article>`;
    }).join('')}
    </div>
  </dialog>`;
}

function renderMatchView(session, players) {
  const p = ensurePuzzleState(session);
  const key = p.activeMatch;
  const meta = MATCH_META[key];
  const match = p.matches[key];
  const byId = Object.fromEntries(players.map(pl => [pl.id, pl]));
  const teamMap = Object.fromEntries(session.teams.map(t => [t.id, t]));
  const res = computePuzzleRanking(session, players);
  const rankInfo = res.matchStatus[key];
  const elapsed = getMatchElapsedSec(match);
  const isRunning = Boolean(match.startedAt);
  const isFinal = key === 'final';
  if (isRunning || match.desk) return refereeView(p, teamMap, byId);
  const canRun = match.teamIds.some(id => match.results[id].status === 'pending');
  const canSwap = !match.elapsedBaseMs && match.teamIds.every(id => !match.results[id].attempts);

  const canEnterLoser = res.matchStatus.q1.ready && !res.matchStatus.q1.hasExactTie
    && res.matchStatus.q2.ready && !res.matchStatus.q2.hasExactTie;
  const canEnterFinal = canEnterLoser && res.matchStatus.loser.ready && !res.matchStatus.loser.hasExactTie;

  const navOrder = ['q1', 'q2', 'loser', 'final'];
  const matchUnlocked = (k) => {
    if (p.revision) return false;
    if (k === 'q1') return true;
    if (k === 'q2') return res.matchStatus.q1.ready && !res.matchStatus.q1.hasExactTie;
    if (k === 'loser') return canEnterLoser;
    return canEnterFinal;
  };

  return `
    <!-- 4-Match Bracket Tabs -->
    <div class="g3-match-tabs">
      ${navOrder.map(k => {
        const mInfo = res.matchStatus[k];
        const locked = k !== key && !matchUnlocked(k);
        const cls = k === key ? 'is-active' : (mInfo.ready && !mInfo.hasExactTie ? 'is-done' : '');
        const stat = locked ? '待晉級' : (mInfo.ready && !mInfo.hasExactTie ? '已完賽' : k === key ? '本場' : '待開賽');
        return `
          <button type="button" class="g3-match-tab ${cls}" data-g3="pick-match" data-match="${k}" ${locked ? 'disabled' : ''}>
            <span class="g3-tab-name">${MATCH_META[k].short}</span>
            <span class="g3-tab-stat">${stat}</span>
          </button>
        `;
      }).join('')}
    </div>

    <!-- Match Header + Shared Stopwatch -->
    <div class="g3-match-stage-top ${isFinal ? 'is-final' : ''}">
      <div class="g3-match-intro">
        <div class="stage-kicker display-num">${meta.code}</div>
        <h2 class="display-title g3-title">${meta.title}</h2>
        <p class="stage-sub">${meta.subtitle}</p>
        <div class="g3-rule-chips">
          <span>猜拳勝者先盲選，兩人輪流接力拼組</span>
          ${isFinal ? '<span>三組使用相同數量與內容的五官。三張照片時期或表情不同，拿錯照片的五官也算錯。</span>' : ''}
          <span>🧩 五官共 5 處（眉・左眼・右眼・鼻・嘴）</span>
          <span>🩺 每隊最多驗收 3 次</span>
          <button type="button" class="g3-inline-btn" data-g3="rotate-boards" ${!canSwap ? 'disabled' : ''}>🔄 輪換盲選板號</button>
          ${isFinal ? `<button type="button" class="g3-inline-btn" data-g3="swap-boards" ${canSwap ? '' : 'disabled'}>互換前兩隊板號</button>` : ''}
          <button type="button" class="g3-inline-btn" data-g3="speak-stage">🔊 播報本場語音</button>
          <button type="button" class="g3-inline-btn ${match.answerRevealed ? 'is-revealed' : (rankInfo.ready ? 'is-ready-reveal' : '')}" data-g3="toggle-answer">
            ${match.answerRevealed ? '🙈 隱藏原圖答案' : '📸 公布本場完整照片答案'}
          </button>
        </div>
      </div>

      <div class="g3-stopwatch-box ${isRunning ? 'is-running' : ''}">
        <canvas id="geHero3dCanvas" data-stage-three-id="03" class="g3-mini-3d" aria-hidden="true"></canvas>
        <div class="g3-watch-center">
          <div class="stage-kicker display-num">SHARED STOPWATCH</div>
          <div id="g3WatchDigits" class="display-title g3-watch-digits">${fmtStopwatch(elapsed)}</div>
          <div class="g3-watch-btns">
            <button type="button" class="ready-go-btn" data-g3="ready-go" ${!canRun ? 'disabled' : ''}>🎬 3·2·1 GO!</button>
            <button id="g3BtnToggle" type="button" class="stage-ghost-btn" data-g3="toggle-watch" ${!canRun ? 'disabled' : ''}>
              ${isRunning ? '⏸ 暫停' : (elapsed > 0 ? '▶ 繼續' : '▶ 直接開錶')}
            </button>
            <button type="button" class="stage-ghost-btn" data-g3="reset-match">↺ 重置本場</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Team Inspection Cards (2 columns for q1/q2/loser, 3 columns for final) -->
    <div class="g3-teams-grid ${isFinal ? 'is-three' : ''}">
      ${match.teamIds.map(tid => {
        const team = teamMap[tid];
        const r = match.results[tid] || { attempts: 0, status: 'pending', timeSec: null, correctParts: null };
        const boardName = match.boards[tid] || '盲選板';
        const faceAns = match.answerRevealed ? faceForBoard(key, boardName) : null;
        const rankPos = rankInfo.ready && !rankInfo.hasExactTie ? rankInfo.ordered.findIndex(x => x.tid === tid) + 1 : null;
        const isWinner = rankPos === 1;
        const needPartsPick = r.status === 'failed' && (r.correctParts === null || r.correctParts === undefined);
        const triesLeft = Math.max(0, MAX_ATTEMPTS - r.attempts);

        return `
          <div class="g3-team-card ${r.status === 'passed' ? 'is-passed' : (r.status === 'failed' ? 'is-failed' : '')} ${isWinner ? 'is-lead' : ''}"
            style="--team-c:${team?.color || '#16A34A'};">
            <div class="g3-tc-head">
              <div class="g3-tc-title-wrap">
                <span class="g3-board-pill ${isFinal ? 'is-fat' : ''}">🎭 ${esc(boardName)}${faceAns ? ` · ${esc(faceAns.name)}` : ''}</span>
                <h3 class="display-title g3-tc-name">${esc(team?.name || tid)}</h3>
              </div>
              ${rankPos ? `<span class="g3-rank-badge ${rankPos === 1 ? 'is-first' : ''}">${isFinal ? ['🥇 冠軍', '🥈 亞軍', '🥉 季軍'][rankPos - 1] : (rankPos === 1 ? (key === 'loser' ? '✅ 第 4 名' : '🏆 晉級三強') : (key === 'loser' ? '💀 第 5 名' : '⚔️ 落入敗部'))}</span>` : ''}
            </div>

            ${faceAns ? `
              <button type="button" class="g3-answer-photo-card" data-g3="zoom-face" data-face-src="${esc(faceAns.src)}" data-face-label="${esc(boardName)} · ${esc(faceAns.name)}">
                <img src="${esc(faceAns.src)}" alt="${esc(faceAns.name)} 完整照片" />
                <div class="g3-answer-photo-cap">
                  <strong>📸 完整原圖解答：${esc(faceAns.name)}</strong>
                  <span>點擊放大對照五官</span>
                </div>
              </button>
            ` : ''}

            <div class="g3-tc-members">
              ${(team?.memberIds || []).map(pid => {
                const pl = byId[pid];
                return `<div class="g3-tc-person">${avatarHtml(pl, 38)}<span>${esc(pl?.name || pid)}</span></div>`;
              }).join('')}
            </div>

            <!-- 3 Inspection Lights -->
            <div class="g3-attempts-row">
              <span class="g3-attempts-label">驗收次數（剩餘 ${triesLeft} / 3）</span>
              <div class="g3-dots">
                ${[1, 2, 3].map(n => {
                  let cls = '';
                  if (n < r.attempts) cls = 'is-miss';
                  else if (n === r.attempts) cls = r.status === 'passed' ? 'is-hit' : 'is-miss';
                  return `<span class="g3-dot ${cls}">${cls === 'is-hit' ? '✓' : (cls === 'is-miss' ? '✕' : n)}</span>`;
                }).join('')}
              </div>
            </div>

            ${r.status === 'pending' ? `
              <div class="g3-action-stack">
                <span class="stage-sub">開錶後可驗收</span>
                ${r.attempts ? `<button type="button" class="g3-tiny-btn" data-g3="undo-team" data-tid="${tid}">撤銷上一次失敗</button>` : ''}
              </div>
            ` : `
              <div class="g3-locked-panel ${r.status === 'passed' ? 'is-ok' : 'is-fail'}">
                <div class="g3-locked-line">
                  <strong>${r.status === 'passed' ? '🎉 拼組完成（5 / 5 部位）' : '❌ 3 次驗收皆未過關'}</strong>
                  <span class="display-num g3-locked-time">${fmtSecShort(r.timeSec)}</span>
                </div>

                ${r.status === 'failed' ? `
                  <div class="g3-parts-picker">
                    <span class="g3-parts-label">${needPartsPick ? '⚠️ 請選擇最終正確部位數：' : '最終正確部位數：'}</span>
                    <div class="g3-parts-btns">
                      ${[0, 1, 2, 3, 4].map(n => `
                        <button type="button" class="g3-part-chip ${r.correctParts === n ? 'is-chosen' : ''}"
                          data-g3="set-parts" data-tid="${tid}" data-parts="${n}">
                          ${n} 處
                        </button>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}

                <div class="g3-locked-tools">
                  <button type="button" class="g3-tiny-btn" data-g3="adj-time" data-tid="${tid}" data-delta="-1">-1s</button>
                  <button type="button" class="g3-tiny-btn" data-g3="adj-time" data-tid="${tid}" data-delta="1">+1s</button>
                  <button type="button" class="g3-tiny-btn is-undo" data-g3="undo-team" data-tid="${tid}">↺ 撤銷上次驗收</button>
                </div>
              </div>
            `}
          </div>
        `;
      }).join('')}
    </div>

    ${rankInfo.hasExactTie ? `
      <div class="g3-tie-alert">
        <span>同部位數、同秒數，請指定本場第 ${rankInfo.decisionRank} 順位</span>
        <div class="g3-tie-btns">
          ${rankInfo.candidates.map(tid => `
            <button type="button" class="stage-ghost-btn" data-g3="tie-pick" data-tid="${tid}">
              優先：${esc(teamMap[tid]?.name || tid)}
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="stage-cta-bar">
      ${p.revision ? `
        <button type="button" class="stage-ghost-btn" data-g3="cancel-edit">取消改判</button>
        <span class="stage-hint">後續場次暫時保留</span>
        <button type="button" class="stage-primary-cta" data-g3="apply-edit" ${rankInfo.ready && !rankInfo.hasExactTie ? '' : 'disabled'}>確認改判</button>
      ` : `
      <button type="button" class="stage-ghost-btn" data-g3="back-draw">← 回賽程抽籤</button>
      <span class="stage-hint">
        ${rankInfo.ready && !rankInfo.hasExactTie
          ? '✅ 本場勝負已定！可繼續前往下一階段。'
          : '全部隊伍完成驗收（或填完正確部位數）即可推進賽程。'}
      </span>
      ${meta.nextKey ? `
        <button type="button" class="stage-primary-cta" data-g3="advance-match" data-next="${meta.nextKey}"
          ${(rankInfo.ready && !rankInfo.hasExactTie && (meta.nextKey !== 'loser' || canEnterLoser)) ? '' : 'disabled'}>
          ${meta.nextLabel}
        </button>
      ` : `
        <button type="button" class="stage-commit-cta" data-g3="go-ceremony" ${res.allMatchesDone ? '' : 'disabled'}>
          🍸 ${meta.nextLabel}
        </button>
      `}
      `}
    </div>

    <!-- Fullscreen 3-2-1 GO Overlay -->
    <div id="g3ReadyOverlay" class="ge-ready-overlay">
      <div id="g3ReadyNum" class="display-title ge-ready-num">3</div>
    </div>
  `;
}

// ==================== VIEW C: COCKTAIL CEREMONY ====================
function renderCeremonyView(session, players) {
  const res = computePuzzleRanking(session, players);
  const byId = Object.fromEntries(players.map(pl => [pl.id, pl]));
  const [first, second, third, fourth, fifth] = res.entries;

  const teamPeople = (entry, tag) => {
    if (!entry) return '';
    const parasites = res.parasitesForTeam(entry);
    return `
      <div class="g3-cer-team" style="--team-c:${entry.color};">
        <div class="g3-cer-head">
          <strong>${tag} · ${esc(entry.name)}</strong>
          <span>${esc(entry.scoreLabel)} · <b style="color:var(--ap-gold);">+${entry.points} 分</b></span>
        </div>
        <div class="g3-cer-avatars">
          ${entry.memberIds.map(pid => {
            const pl = byId[pid];
            return `<div class="g3-cer-person">${avatarHtml(pl, 46)}<span>${esc(pl?.name || pid)}</span></div>`;
          }).join('')}
          ${parasites.map(pl => `
            <div class="g3-cer-person is-parasite">
              ${avatarHtml(pl, 42)}
              <span>${esc(pl.name)}</span>
              <small>👻 寄生同步</small>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  };

  return `
    <div class="g3-ceremony-wrap">
      <div class="stage-kicker display-num" style="text-align:center;">GAME 03 · COCKTAIL AWARDS</div>
      <h2 class="display-title g3-ceremony-title">🍸 整形名醫特調賞罰儀式</h2>
      <p class="stage-sub" style="text-align:center; margin-bottom:20px;">
        萬胖歸宗激戰落幕！冠軍為第五名特調、亞軍為第四名特調，季軍安全過關！
      </p>

      <div class="g3-pair-matchups">
        <!-- 1st makes drink for 5th -->
        <div class="g3-cocktail-pair is-gold">
          <div class="g3-cp-title">🏆 冠軍特調組（第 1 名 ➔ 供奉 第 5 名）</div>
          <div class="g3-cp-duo">
            ${teamPeople(first, '🥇 調酒師・冠軍')}
            <div class="g3-cp-arrow">🍸 ➔</div>
            ${teamPeople(fifth, '💀 受罰者・第五名')}
          </div>
        </div>

        <!-- 2nd makes drink for 4th -->
        <div class="g3-cocktail-pair is-silver">
          <div class="g3-cp-title">🥈 亞軍特調組（第 2 名 ➔ 供奉 第 4 名）</div>
          <div class="g3-cp-duo">
            ${teamPeople(second, '🥈 調酒師・亞軍')}
            <div class="g3-cp-arrow">🍸 ➔</div>
            ${teamPeople(fourth, '😵 受罰者・第四名')}
          </div>
        </div>
      </div>

      ${third ? `
        <div class="g3-safe-card">
          ${teamPeople(third, '🥉 季軍・安全過關免除懲罰')}
        </div>
      ` : ''}
    </div>

    <div class="stage-cta-bar">
      <button type="button" class="stage-ghost-btn" data-g3="back-final">← 返回三強賽修正</button>
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button type="button" class="stage-ghost-btn" data-g3="penalty-skip">跳過處罰</button>
        <button type="button" class="stage-commit-cta" data-g3="penalty-done">✅ 已完成特調・查看個人積分 →</button>
      </div>
    </div>
  `;
}

// ==================== MASTER RENDERER ====================
export function renderPuzzleStage(session, players) {
  const p = ensurePuzzleState(session);
  let inner = '';
  if (p.phase === 'draw') inner = renderDrawView(session, players);
  else if (p.phase === 'match') inner = renderMatchView(session, players);
  else inner = renderCeremonyView(session, players);

  return `
    <div class="g3-root">
      ${renderPhaseBar(p.phase, p.activeMatch)}
      ${inner}
    </div>
  `;
}

// ==================== RUNTIME & BINDING ====================
let g3WatchInterval = null;
let g3ShuffleInterval = null;
let cancelCountdown = null;

export function stopPuzzleRuntime() {
  if (g3WatchInterval) { clearInterval(g3WatchInterval); g3WatchInterval = null; }
  if (g3ShuffleInterval) { clearInterval(g3ShuffleInterval); g3ShuffleInterval = null; }
  cancelCountdown?.();
  cancelCountdown = null;
}

export function pausePuzzleStopwatch(session) {
  stopPuzzleRuntime();
  const p = session?.puzzle;
  if (!p?.matches) return;
  Object.values(p.matches).forEach(m => {
    if (m?.startedAt) {
      m.elapsedBaseMs = (m.elapsedBaseMs || 0) + Math.max(0, Date.now() - m.startedAt);
      m.startedAt = null;
    }
  });
}

export function bindPuzzleStage(root, session, { players, voice, save, render, finish, toast }) {
  stopPuzzleRuntime();
  const p = ensurePuzzleState(session);

  const syncScores = () => {
    syncPuzzleBracket(session);
    const res = computePuzzleRanking(session, players);
    const map = Object.fromEntries(res.entries.map(e => [e.key, e.rawScore]));
    session.teams.forEach(t => { t.rawScore = map[t.id] ?? 0; });
  };
  syncScores();

  const desk = root.querySelector('.g3-live');
  if (desk) {
    desk.addEventListener('cancel', e => e.preventDefault());
    desk.showModal();
    // Keep GO above the modal until the shared voice cue releases it.
    const signal = document.querySelector('body > .ge-ready-overlay.is-open');
    if (signal) desk.append(signal);
  }
  const cv = root.querySelector('#geHero3dCanvas');
  if (cv) {
    requestAnimationFrame(() => {
      if (cv.isConnected) renderSceneToCanvas('03', cv, false);
    });
  }

  const getMatch = () => p.matches[p.activeMatch];

  const updateWatchDom = () => {
    const m = getMatch();
    const el = root.querySelector('#g3WatchDigits');
    if (el && m) el.textContent = fmtStopwatch(getMatchElapsedSec(m));
  };

  const startWatch = (resuming = false) => {
    const m = getMatch();
    if (!m) return;
    if (!resuming) {
      m.startedAt = Date.now();
      m.desk = true;
      session.started = true;
      save();
    }
    if (g3WatchInterval) clearInterval(g3WatchInterval);
    g3WatchInterval = setInterval(updateWatchDom, 100);
    updateWatchDom();
    if (!resuming) render();
  };

  const pauseWatch = (shouldRender = true) => {
    const m = getMatch();
    if (!m || !m.startedAt) return;
    m.elapsedBaseMs = (m.elapsedBaseMs || 0) + Math.max(0, Date.now() - m.startedAt);
    m.startedAt = null;
    if (g3WatchInterval) { clearInterval(g3WatchInterval); g3WatchInterval = null; }
    save();
    if (shouldRender) render();
  };

  // Keep a qualifier correction separate from the booked bracket until confirmed.
  const beginEdit = () => {
    if (!p.revision && ['q1','q2'].includes(p.activeMatch) && p.matches.final.teamIds.length) {
      p.revision = structuredClone(getMatch());
      p.revision.desk = false;
      p.revision.startedAt = null;
    }
  };

  // Auto-resume stopwatch after reload
  if (p.phase === 'match' && getMatch()?.startedAt) {
    startWatch(true);
  }

  const checkAutoStop = (m) => {
    const allLocked = m.teamIds.every(tid => m.results[tid]?.status !== 'pending');
    if (allLocked && m.startedAt) {
      pauseWatch(false);
    }
  };

  root.querySelectorAll('[data-g3]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!btn.isConnected || btn.disabled) return;
      const act = btn.dataset.g3;
      const tid = btn.dataset.tid;
      if (cancelCountdown || g3ShuffleInterval) return;

      if (act === 'review') {
        if (getMatch().startedAt) return;
        getMatch().desk = false;
        save();
        render();
        window.scrollTo(0, 0);
        return;
      }

      if (act === 'cancel-edit' || act === 'apply-edit') {
        if (!p.revision) return;
        if (act === 'cancel-edit') {
          p.matches[p.activeMatch] = p.revision;
        } else {
          const rank = rankMatchTeams(getMatch());
          if (!rank.ready || rank.hasExactTie) return;
          if (rank.ordered[0].tid !== rankMatchTeams(p.revision).ordered[0].tid &&
              !confirm('晉級隊伍改變，將重新建立敗部排名賽與三強賽，清除這兩場的板號和成績。確定套用？')) return;
          p.penalty = null;
        }
        delete p.revision;
        syncScores();
        save();
        render();
        return;
      }

      if (act === 'speak-draw') {
        voice?.playFile('./assets/game03/draw.mp3', '賽程抽籤說明');
        return;
      }

      if (act === 'shuffle-bracket') {
        if (g3ShuffleInterval) return;
        const anyStarted = ['q1', 'q2', 'loser', 'final'].some(k =>
          p.matches[k].teamIds.some(id => p.matches[k].results[id]?.attempts > 0)
        );
        if (anyStarted && !confirm('重新抽籤將清除已進行的賽程紀錄，確定重抽？')) return;
        if (p.drawn && !anyStarted && !confirm('要清除目前的抽籤、板號與計時，重新抽籤嗎？')) return;
        let ticks = 0;
        const ids = session.teams.map(t => t.id);
        g3ShuffleInterval = setInterval(() => {
          if (!btn.isConnected) {
            clearInterval(g3ShuffleInterval);
            g3ShuffleInterval = null;
            return;
          }
          const mixed = shuffleArr(ids);
          // Animate the preview only. Rebinding the stage would stop this interval.
          if (++ticks < 8) {
            root.querySelectorAll('.g3-team-slot').forEach((el, i) => {
              el.textContent = session.teams.find(team => team.id === mixed[i]).name;
            });
            SFX.drawSpin();
            return;
          }
          p.seedId = mixed[4];
          p.matches.q1 = createMatch(mixed.slice(0, 2), MATCH_META.q1.boardLabels);
          p.matches.q2 = createMatch(mixed.slice(2, 4), MATCH_META.q2.boardLabels);
          p.matches.loser = createMatch([], MATCH_META.loser.boardLabels);
          p.matches.final = createMatch([], MATCH_META.final.boardLabels);
          p.drawn = true;
          p.penalty = null;
          clearInterval(g3ShuffleInterval);
          g3ShuffleInterval = null;
          SFX.go();
          save();
          render();
          toast('🎲 賽程與輪空種子組抽籤完成！');
        }, 95);
        return;
      }

      if (act === 'start-matches') {
        if (!p.drawn) return;
        p.phase = 'match';
        p.activeMatch = 'q1';
        SFX.go();
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'back-draw') {
        pauseWatch(false);
        p.phase = 'draw';
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'pick-match' || act === 'advance-match') {
        pauseWatch(false);
        const nextK = act === 'pick-match' ? btn.dataset.match : btn.dataset.next;
        syncPuzzleBracket(session);
        if (!p.matches[nextK]?.teamIds.length) {
          toast('請先完成前置賽程以決定晉級隊伍！');
          return;
        }
        p.phase = 'match';
        p.activeMatch = nextK;
        SFX.bindLock();
        if (nextK === 'loser') voice?.playFile('./assets/game03/loser-round.mp3', '敗部排名賽');
        else if (nextK === 'final') voice?.playFile('./assets/game03/finals.mp3', '三強爭霸萬胖歸宗');
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'speak-stage') {
        const src = p.activeMatch === 'loser'
          ? './assets/game03/loser-round.mp3'
          : (p.activeMatch === 'final' ? './assets/game03/finals.mp3' : './assets/game03/surgery-go.mp3');
        voice?.playFile(src, '本場賽程播報');
        return;
      }

      if (act === 'toggle-answer') {
        const m = getMatch();
        if (!m) return;
        const anyActivity = Boolean(m.elapsedBaseMs || m.teamIds.some(id => m.results[id]?.attempts > 0));
        if (!m.answerRevealed && !anyActivity && !confirm('本場尚未開始計時，提前公布會讓大家看到完整照片答案！確定要現在顯示嗎？')) {
          return;
        }
        m.answerRevealed = !m.answerRevealed;
        if (m.answerRevealed) SFX.bindLock();
        else SFX.click();
        save();
        render();
        return;
      }

      if (act === 'zoom-face') {
        const src = btn.dataset.faceSrc;
        const lbl = btn.dataset.faceLabel || '完整照片解答';
        if (!src) return;
        const dlg = document.createElement('dialog');
        dlg.className = 'g3-face-lightbox';
        dlg.innerHTML = `
          <div class="g3-lb-inner">
            <div class="g3-lb-head">
              <strong>📸 ${esc(lbl)}</strong>
              <button type="button" class="g3-lb-close" aria-label="關閉">✕ 關閉</button>
            </div>
            <img src="${esc(src)}" alt="${esc(lbl)}" />
          </div>
        `;
        dlg.addEventListener('click', (ev) => {
          if (ev.target === dlg || ev.target.closest('.g3-lb-close')) {
            dlg.close();
            dlg.remove();
          }
        });
        document.body.append(dlg);
        dlg.showModal();
        return;
      }

      if (act === 'rotate-boards' || act === 'swap-boards') {
        const m = getMatch();
        if (!m || m.teamIds.length < 2) return;
        const vals = m.teamIds.map(id => m.boards[id]);
        if (m.startedAt || m.elapsedBaseMs || m.teamIds.some(id => m.results[id].attempts)) return;
        if (act === 'swap-boards') [vals[0], vals[1]] = [vals[1], vals[0]];
        else vals.push(vals.shift());
        m.teamIds.forEach((id, i) => { m.boards[id] = vals[i]; });
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'ready-go') {
        const m = getMatch();
        if (!m || m.startedAt || !m.teamIds.some(id => m.results[id].status === 'pending')) return;
        cancelCountdown = voice.countdown(root.querySelector('#g3ReadyOverlay'), () => {
          cancelCountdown = null;
          startWatch(false);
        });
        return;
      }

      if (act === 'toggle-watch') {
        const m = getMatch();
        if (m?.startedAt) pauseWatch(true);
        else startWatch(false);
        return;
      }

      if (act === 'reset-match') {
        const m = getMatch();
        if (!m) return;
        if ((m.elapsedBaseMs > 0 || m.startedAt || m.teamIds.some(id => m.results[id]?.attempts > 0))
          && !confirm('確定要重置本場計時與所有隊伍驗收紀錄？')) return;
        stopPuzzleRuntime();
        beginEdit();
        p.matches[p.activeMatch] = createMatch(m.teamIds, MATCH_META[p.activeMatch].boardLabels);
        p.penalty = null;
        syncScores();
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'check-pass') {
        const m = getMatch();
        const r = m?.results[tid];
        if (!m?.startedAt || !r || r.status !== 'pending') return;
        const nowSec = getMatchElapsedSec(m);
        r.attempts = Math.min(MAX_ATTEMPTS, r.attempts + 1);
        r.status = 'passed';
        r.timeSec = nowSec;
        r.correctParts = 5;
        session.started = true;
        checkAutoStop(m);
        syncScores();
        SFX.correct();
        save();
        render();
        return;
      }

      if (act === 'check-fail') {
        const m = getMatch();
        const r = m?.results[tid];
        if (!m?.startedAt || !r || r.status !== 'pending') return;
        r.attempts += 1;
        session.started = true;
        SFX.wrong();
        if (r.attempts >= MAX_ATTEMPTS) {
          r.status = 'failed';
          r.timeSec = getMatchElapsedSec(m);
          r.correctParts = null;
          checkAutoStop(m);

        } else {
          toast(`驗收失敗！剩餘 ${MAX_ATTEMPTS - r.attempts} 次機會，繼續接力！`);
        }
        syncScores();
        save();
        render();
        return;
      }

      if (act === 'set-parts') {
        const m = getMatch();
        const r = m?.results[tid];
        if (!r || r.status !== 'failed') return;
        const parts = Number(btn.dataset.parts);
        if (parts === r.correctParts || !Number.isInteger(parts) || parts < 0 || parts > 4) return;
        beginEdit();
        m.tieOrder = [];
        r.correctParts = parts;
        syncScores();
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'adj-time') {
        const m = getMatch();
        const r = m?.results[tid];
        if (!r || r.timeSec == null) return;
        const delta = parseFloat(btn.dataset.delta);
        const adjusted = Math.max(0, Math.round((r.timeSec + delta) * 10) / 10);
        if (adjusted === r.timeSec) return;
        beginEdit();
        m.tieOrder = [];
        r.timeSec = adjusted;
        syncScores();
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'undo-team') {
        const m = getMatch();
        const previous = m?.results[tid];
        if (!previous?.attempts) return;
        beginEdit();
        m.results[tid] = { attempts: previous.attempts - 1, status: 'pending', timeSec: null, correctParts: null };
        m.tieOrder = [];
        p.penalty = null;
        syncScores();
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'tie-pick') {
        const m = getMatch();
        if (!m) return;
        if (!rankMatchTeams(m).candidates?.includes(tid)) return;
        m.tieOrder.push(tid);
        syncScores();
        SFX.correct();
        save();
        render();
        return;
      }

      if (act === 'go-ceremony') {
        pauseWatch(false);
        const res = computePuzzleRanking(session, players);
        if (!res.allMatchesDone) {
          toast('請先完成全部 4 場賽程（資格賽、敗部與三強賽）！');
          return;
        }
        p.phase = 'ceremony';
        syncScores();
        SFX.victory();
        voice?.playFile('./assets/game03/ceremony.mp3', '調酒賞罰儀式');
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'back-final') {
        p.phase = 'match';
        p.activeMatch = 'final';
        p.penalty = null;
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'penalty-done' || act === 'penalty-skip') {
        p.penalty = act === 'penalty-done' ? 'done' : 'skip';
        syncScores();
        save();
        finish?.();
        return;
      }
    });
  });
}
