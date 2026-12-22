// GAME 02｜紅鼻子小丑專屬舞台（上場抽籤 → 60 秒輪番挑戰 → 三順位統一裁決 → 特調賞罰儀式）
import { SCORING_TABLES } from './games-data.js';
import { getAvatarSrc } from './players-ui.js';
import { SFX } from './sfx-voice.js';


const ROUND_SECONDS = 60;
const CIRCUMFERENCE = 2 * Math.PI * 96;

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

// Five-bit rows for the LED timer and the start signal.
const glyphs = {
  0:[14,27,27,27,27,27,14], 1:[4,12,28,12,12,12,31],
  2:[30,3,3,14,24,24,31], 3:[30,3,3,14,3,3,30],
  4:[6,14,22,22,31,6,6], 5:[31,24,24,30,3,3,30],
  6:[14,24,24,30,27,27,14], 7:[31,3,6,6,12,12,12],
  8:[14,27,27,14,27,27,14], 9:[14,27,27,15,3,3,14],
  ':':[0,4,4,0,4,4,0], G:[14,27,24,31,27,27,14],
  O:[14,27,27,27,27,27,14], '!':[12,12,12,12,12,0,12]
};
function led(text) {
  let x = 0, path = '';
  for (const ch of text) {
    if (ch === ':') x -= 2;
    glyphs[ch].forEach((row, y) => {
      for (let i = 0; i < 5; i++) {
        if (row & (16 >> i)) path += `M${x+i} ${y}h1v1h-1Z`;
      }
    });
    x += ch === ':' ? 4 : 6;
  }
  return `<span class="g2-readout">${text}</span><svg class="g2-led" aria-hidden="true" viewBox="0 0 ${x-1} 7"><path fill="currentColor" d="${path}"/></svg>`;
}

function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function avatarHtml(player, size = 44) {
  const src = player ? getAvatarSrc(player) : '';
  const initial = player ? player.name.slice(0, 1) : '?';
  return `<span class="ge-avatar" style="width:${size}px; height:${size}px;">${
    src ? `<img src="${esc(src)}" alt="${esc(player.name)}" />` : `<span>${esc(initial)}</span>`
  }</span>`;
}

function pointsForRank(rank, totalTeams) {
  if (rank === totalTeams) return 3;
  const table = totalTeams <= 5 ? SCORING_TABLES.rank5 : SCORING_TABLES.rank6;
  const idx = Math.min(Math.max(0, rank - 1), table.length - 1);
  return table[idx];
}

// ==================== STATE INITIALIZATION ====================
export function ensureClownState(session) {
  const teams = session.teams || [];
  const teamIds = teams.map(t => t.id);

  if (!session.clown || typeof session.clown !== 'object') {
    session.clown = {
      phase: 'lineup',
      order: [...teamIds],
      activeIdx: 0,
      roles: {},
      runs: {},
      judgments: {},
      boardOrder: [],
      penalty: null
    };
  }

  const c = session.clown;
  // Sync order with current teams
  const validOrder = (c.order || []).filter(id => teamIds.includes(id));
  teamIds.forEach(id => {
    if (!validOrder.includes(id)) validOrder.push(id);
  });
  c.order = validOrder;
  c.activeIdx = Math.max(0, Math.min(c.activeIdx || 0, Math.max(0, c.order.length - 1)));
  c.roles = c.roles || {};
  c.runs = c.runs || {};
  c.judgments = c.judgments || {};
  c.boardOrder = (c.boardOrder || []).filter(id => teamIds.includes(id));

  teams.forEach(t => {
    const m = t.memberIds || [];
    const cur = c.roles[t.id];
    if (!cur || !m.includes(cur.blindId) || !m.includes(cur.guideId) || (m.length >= 2 && cur.blindId === cur.guideId)) {
      c.roles[t.id] = { blindId: m[0] || '', guideId: m[1] || m[0] || '' };
    }
    if (!c.runs[t.id]) {
      c.runs[t.id] = { status: 'pending', elapsedSec: null, remainingSec: ROUND_SECONDS, deadline: null };
    }
    if (!(t.id in c.judgments)) {
      c.judgments[t.id] = null;
    }
  });

  syncBoardOrder(session);
  return c;
}

function syncBoardOrder(session) {
  const c = session.clown;
  if (!c) return;
  const boardIds = c.order.filter(tid => c.runs[tid]?.status === 'stuck' && c.judgments[tid] === 'board');
  const next = c.boardOrder.filter(tid => boardIds.includes(tid));
  boardIds.forEach(tid => {
    if (!next.includes(tid)) next.push(tid);
  });
  c.boardOrder = next;
}

// ==================== RANKING & SETTLEMENT COMPUTATION ====================
export function computeClownRanking(session, players) {
  const c = ensureClownState(session);
  const teamMap = Object.fromEntries((session.teams || []).map(t => [t.id, t]));
  const totalTeams = c.order.length;
  const boardIds = c.boardOrder;

  const items = c.order.map(tid => {
    const team = teamMap[tid];
    const run = c.runs[tid] || { status: 'pending', elapsedSec: null };
    const judge = c.judgments[tid] || null;
    const role = c.roles[tid] || {};

    let tier = 'unjudged';
    let badge = '待判定';
    let scoreLabel = '尚未判定';

    if (run.status === 'timeout') {
      tier = 'loser';
      badge = '🤡 輸家 · 超時';
      scoreLabel = '🤡 超過 60 秒失敗';
    } else if (run.status === 'dq') {
      tier = 'loser';
      badge = '🤡 輸家 · 違規';
      scoreLabel = '🚫 違規失格';
    } else if (run.status === 'stuck') {
      const secText = run.elapsedSec != null ? `${run.elapsedSec} 秒` : '';
      if (judge === 'inside') {
        tier = 'inside';
        badge = '🥇 第一順位 · 圈內';
        scoreLabel = `🥇 圈內 · ${secText}`;
      } else if (judge === 'touch') {
        tier = 'touch';
        badge = '🥈 第二順位 · 壓線';
        scoreLabel = `🥈 壓線 · ${secText}`;
      } else if (judge === 'board') {
        tier = 'board';
        const bPos = boardIds.indexOf(tid) + 1;
        badge = `🥉 第三順位 · 海報內 #${bPos}`;
        scoreLabel = `🥉 海報內（近 #${bPos}）· ${secText}`;
      } else if (judge === 'outside') {
        tier = 'loser';
        badge = '🤡 輸家 · 海報外';
        scoreLabel = `🤡 海報外 · ${secText}`;
      } else {
        tier = 'unjudged';
        badge = `🔴 已黏貼（${secText}）`;
        scoreLabel = `待判定 · ${secText}`;
      }
    }

    return {
      key: tid,
      name: team?.name || tid,
      color: team?.color || '#E11D48',
      memberIds: [...(team?.memberIds || [])],
      blindId: role.blindId,
      guideId: role.guideId,
      runStatus: run.status,
      elapsedSec: run.elapsedSec,
      judgment: judge,
      tier,
      badge,
      scoreLabel,
      rank: null,
      points: 0,
      rawScore: 0,
      outcome: 'safe' // 'winner' | 'loser' | 'safe'
    };
  });

  const insideList = items.filter(x => x.tier === 'inside');
  const touchList = items.filter(x => x.tier === 'touch');
  const boardList = boardIds
    .map(tid => items.find(x => x.key === tid))
    .filter(Boolean);
  const unjudgedList = items.filter(x => x.tier === 'unjudged');
  const loserList = items.filter(x => x.tier === 'loser');

  let cursor = 1;
  if (insideList.length) {
    insideList.forEach(x => { x.rank = cursor; });
    cursor += insideList.length;
  }
  if (touchList.length) {
    touchList.forEach(x => { x.rank = cursor; });
    cursor += touchList.length;
  }
  boardList.forEach(x => {
    x.rank = cursor;
    cursor += 1;
  });
  unjudgedList.forEach(x => {
    x.rank = cursor;
    cursor += 1;
  });
  // All explicit losers tie at the bottom rank (totalTeams) so they receive the minimum score
  if (loserList.length) {
    const bottomRank = Math.max(cursor, totalTeams);
    loserList.forEach(x => { x.rank = bottomRank; });
  }

  const ordered = [...insideList, ...touchList, ...boardList, ...unjudgedList, ...loserList];
  ordered.forEach(e => {
    e.points = pointsForRank(e.rank, totalTeams);
    e.rawScore = Math.max(0, 1000 - e.rank * 100);
  });

  // Determine cocktail winner / loser / safe groups
  const nonLosers = ordered.filter(e => e.tier !== 'loser' && e.tier !== 'unjudged');
  const minRank = nonLosers.length ? Math.min(...nonLosers.map(e => e.rank)) : null;
  const maxRank = ordered.length ? Math.max(...ordered.map(e => e.rank)) : null;
  const hasExplicitLoser = loserList.length > 0;

  // Only a complete, all-valid round needs a single fallback recipient.
  const bottom = hasExplicitLoser || unjudgedList.length ? [] : ordered.filter(e => e.rank === maxRank);
  const fallback = bottom.length === 1 ? bottom[0] : bottom.find(e => e.key === c.farthest);
  const needsDecision = bottom.length > 1 && !fallback;

  ordered.forEach(e => {
    if (e === fallback || e.tier === 'loser') {
      e.outcome = 'loser';
    } else if (minRank !== null && e.rank === minRank) {
      e.outcome = 'winner';
    } else {
      e.outcome = 'safe';
    }
  });

  const winners = ordered.filter(e => e.outcome === 'winner');
  const losers = ordered.filter(e => e.outcome === 'loser');
  const safeTeams = ordered.filter(e => e.outcome === 'safe');

  // Compute full 12-player settlement including parasites & resting players
  const playerResults = {};
  ordered.forEach(e => {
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

  players.forEach(p => {
    const r = session.roles[p.id];
    if (r === 'parasite') {
      const hostId = session.parasiteHosts[p.id];
      const hostRes = hostId ? playerResults[hostId] : null;
      playerResults[p.id] = hostRes
        ? { ...hostRes, role: 'parasite', hostId }
        : { role: 'parasite', rank: null, points: 0, rawScore: 0, teamName: '未綁定宿主', hostId: null };
    } else if (r === 'rest' || !playerResults[p.id]) {
      playerResults[p.id] = {
        role: 'rest',
        rank: null,
        points: 0,
        rawScore: 0,
        teamName: '本關休息',
        hostId: null
      };
    }
  });

  // Expand loser members to include parasites following any loser host
  const loserMemberIds = new Set(losers.flatMap(e => e.memberIds));
  const loserPlayers = players.filter(p => {
    if (session.roles[p.id] === 'play') return loserMemberIds.has(p.id);
    if (session.roles[p.id] === 'parasite') return loserMemberIds.has(session.parasiteHosts[p.id]);
    return false;
  });

  const winnerMemberIds = new Set(winners.flatMap(e => e.memberIds));
  const winnerPlayers = players.filter(p => {
    if (session.roles[p.id] === 'play') return winnerMemberIds.has(p.id);
    if (session.roles[p.id] === 'parasite') return winnerMemberIds.has(session.parasiteHosts[p.id]);
    return false;
  });

  const allRunsDone = c.order.every(tid => c.runs[tid]?.status && c.runs[tid].status !== 'pending');
  const allJudged = allRunsDone && ordered.every(e => e.tier !== 'unjudged');

  return {
    entries: ordered,
    playerResults,
    winners,
    losers,
    safeTeams,
    winnerPlayers,
    loserPlayers,
    hasExplicitLoser,
    bottom, needsDecision, fallbackId: fallback?.key ?? null,
    allRunsDone,
    allJudged,
    isTeam2Tie: false
  };
}

export function clownReady(session) {
  const c = session.clown;
  if (!c || c.phase !== 'cocktail') return false;
  if (!['done', 'skip'].includes(c.penalty)) return false;
  const teams = session.teams || [];
  if (!teams.length || computeClownRanking(session, []).needsDecision) return false;
  return c.order.every(tid => {
    const r = c.runs[tid];
    if (!r || r.status === 'pending') return false;
    if (r.status === 'stuck') return ['inside', 'touch', 'board', 'outside'].includes(c.judgments[tid]);
    return true;
  });
}

export function buildClownReport(session, players) {
  const c = ensureClownState(session);
  const res = computeClownRanking(session, players);
  return {
    order: [...c.order],
    roles: structuredClone(c.roles),
    runs: structuredClone(c.runs),
    judgments: structuredClone(c.judgments),
    boardOrder: [...c.boardOrder],
    penalty: c.penalty,
    fallbackTeamId: res.fallbackId,
    winnerTeamIds: res.winners.map(w => w.key),
    loserTeamIds: res.losers.map(l => l.key),
    loserPlayerIds: res.loserPlayers.map(p => p.id)
  };
}

// ==================== SUB-STEP HEADER ====================
function renderPhaseBar(phase) {
  const phases = [
    { key: 'lineup', num: '01', label: '上場抽籤', icon: '🎪' },
    { key: 'run', num: '02', label: '60 秒挑戰', icon: '⏱️' },
    { key: 'judge', num: '03', label: '三順位裁決', icon: '🎯' },
    { key: 'cocktail', num: '04', label: '特調儀式', icon: '🍸' }
  ];
  const curIdx = phases.findIndex(p => p.key === phase);
  return `
    <div class="g2-phase-bar">
      ${phases.map((p, i) => {
        const cls = i === curIdx ? 'is-now' : (i < curIdx ? 'is-past' : '');
        return `
          <div class="g2-phase-pill ${cls}">
            <span class="g2-phase-no">${i < curIdx ? '✓' : p.num}</span>
            <span>${p.label}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// ==================== VIEW A: LINEUP & ROLE PICKER ====================
function renderLineup(session, players) {
  const c = ensureClownState(session);
  const byId = Object.fromEntries(players.map(p => [p.id, p]));
  const teamMap = Object.fromEntries(session.teams.map(t => [t.id, t]));

  return `
    <div class="g2-hero-strip">
      <div class="g2-hero-left">
        <div class="stage-kicker display-num">GAME 02 · CIRCUS LINEUP</div>
        <h2 class="display-title g2-title">上場順序與角色分配</h2>
        <p class="stage-sub">每組指定 1 位 <strong>🙈 蒙眼者</strong> 與 1 位 <strong>📣 指揮官</strong>，按隨機抽籤決定挑戰順序！</p>
      </div>
      <div class="g2-hero-actions">
        <button type="button" class="stage-primary-cta" data-g2="shuffle-order">🎲 隨機抽上場順序</button>
        <button type="button" class="stage-ghost-btn" data-g2="speak-lineup">🔊 播報提示</button>
      </div>
    </div>

    <details class="g2-brief">
      <summary>開賽前核對 · 每張貼紙先寫組別、標中心點</summary>
      <p>蒙眼者站在起跑線後，計時開始原地轉 3 圈，不可越線。只能用持貼紙的手貼一次，不摸海報、邊界或其他貼紙，貼完不得移動。</p>
      <p>指揮官只能口頭引導，禁止預約暗號或播放錄音。旁人可模仿或喊假指令，不得碰觸、攙扶、推擠、阻擋或引向危險區域。</p>
    </details>
    <div class="g2-lineup-grid">
      ${c.order.map((tid, idx) => {
        const team = teamMap[tid];
        const role = c.roles[tid] || {};
        const blind = byId[role.blindId];
        const guide = byId[role.guideId];
        const run = c.runs[tid];
        const doneTag = run?.status === 'stuck'
          ? `<span class="g2-mini-tag is-done">已黏貼 ${run.elapsedSec}s</span>`
          : (run?.status === 'timeout' ? `<span class="g2-mini-tag is-fail">超時</span>`
            : (run?.status === 'dq' ? `<span class="g2-mini-tag is-fail">失格</span>` : ''));
        return `
          <div class="g2-pair-card" style="--team-c:${team?.color || '#E11D48'};">
            <div class="g2-pair-head">
              <div class="g2-order-badge display-num">第 ${idx + 1} 棒</div>
              <div class="g2-pair-name display-title">${esc(team?.name || tid)}</div>
              ${doneTag}
              <div class="g2-nudge-group">
                <button type="button" class="g2-nudge-btn" data-g2="move-up" data-tid="${tid}" ${idx === 0 ? 'disabled' : ''} title="往前移">▲</button>
                <button type="button" class="g2-nudge-btn" data-g2="move-down" data-tid="${tid}" ${idx === c.order.length - 1 ? 'disabled' : ''} title="往後移">▼</button>
              </div>
            </div>

            <div class="g2-role-duo">
              <div class="g2-role-box is-blind">
                ${avatarHtml(blind, 48)}
                <div class="g2-role-meta">
                  <span class="g2-role-tag">🙈 蒙眼者</span>
                  <strong class="g2-role-name">${esc(blind?.name || '未指派')}</strong>
                </div>
              </div>

              <button type="button" class="g2-swap-role-btn" data-g2="swap-role" data-tid="${tid}" title="互換蒙眼者與指揮官">⇄</button>

              <div class="g2-role-box is-guide">
                ${avatarHtml(guide, 48)}
                <div class="g2-role-meta">
                  <span class="g2-role-tag">📣 指揮官</span>
                  <strong class="g2-role-name">${esc(guide?.name || '未指派')}</strong>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    <div class="stage-cta-bar">
      <button id="gePrevStep" type="button" class="stage-ghost-btn">← 回分組調整</button>
      <button type="button" class="stage-primary-cta" data-g2="start-runs">🎪 確認順序・開始第 1 棒挑戰 →</button>
    </div>
  `;
}

// ==================== VIEW B: 60-SEC TURN RUNNER ====================
function renderRunStage(session, players) {
  const c = ensureClownState(session);
  const byId = Object.fromEntries(players.map(p => [p.id, p]));
  const teamMap = Object.fromEntries(session.teams.map(t => [t.id, t]));
  const tid = c.order[c.activeIdx];
  const team = teamMap[tid];
  const role = c.roles[tid] || {};
  const blind = byId[role.blindId];
  const guide = byId[role.guideId];
  const run = c.runs[tid];

  const rem = run.deadline ? Math.max(0, (run.deadline - Date.now()) / 1000) : (run.remainingSec ?? ROUND_SECONDS);
  const ratio = Math.max(0, Math.min(1, rem / ROUND_SECONDS));
  const offset = CIRCUMFERENCE * (1 - ratio);
  const urgent = rem <= 10 && rem > 0;
  const warn = rem <= 30 && rem > 10;
  const stroke = (urgent || rem <= 0) ? '#FF453A' : (warn ? '#F5D07A' : '#30D158');
  const isRunning = Boolean(run.deadline && rem > 0);
  const completedCount = c.order.filter(id => c.runs[id]?.status !== 'pending').length;
  const allDone = completedCount === c.order.length;
  const nextPendingIdx = c.order.findIndex((id, i) => i > c.activeIdx && c.runs[id]?.status === 'pending');
  const anyPendingIdx = nextPendingIdx >= 0 ? nextPendingIdx : c.order.findIndex(id => c.runs[id]?.status === 'pending');

  const statusText = run.status === 'stuck'
    ? `🔴 已完成黏貼！耗時 ${run.elapsedSec} 秒`
    : (run.status === 'timeout'
      ? '⏱️ 超過 60 秒未黏貼（判定失敗）'
      : (run.status === 'dq' ? '🚫 違規失格' : '準備就緒 · 限時 60 秒（含轉 3 圈）'));

  return `
    <!-- 6-Team Turn Rail -->
    <div class="g2-turn-rail">
      ${c.order.map((id, idx) => {
        const t = teamMap[id];
        const r = c.runs[id];
        const active = idx === c.activeIdx;
        const cls = active ? 'is-active' : (r.status === 'stuck' ? 'is-ok' : (r.status !== 'pending' ? 'is-bad' : ''));
        const tag = r.status === 'stuck' ? `🔴 ${r.elapsedSec}s`
          : (r.status === 'timeout' ? '⏱️ 超時' : (r.status === 'dq' ? '🚫 失格' : '待上場'));
        return `
          <button type="button" class="g2-turn-chip ${cls}" data-g2="pick-turn" data-idx="${idx}">
            <span class="g2-turn-num display-num">#${idx + 1}</span>
            <span class="g2-turn-name">${esc(t?.name || id)}</span>
            <span class="g2-turn-stat">${tag}</span>
          </button>
        `;
      }).join('')}
    </div>

    <div class="g2-run-grid">
      <!-- Left: 60s Reactor Clock -->
      <div id="g2ReactorWrap" class="reactor-card ${urgent ? 'is-urgent' : ''}">
        <div class="stage-kicker display-num">TURN ${c.activeIdx + 1} / ${c.order.length} · 60S COUNTDOWN</div>

        <div class="reactor-dial">
          <svg viewBox="0 0 220 220" class="reactor-svg">
            <circle cx="110" cy="110" r="96" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="11" />
            <circle id="g2ClockRing" cx="110" cy="110" r="96" fill="none" stroke="${stroke}" stroke-width="11" stroke-linecap="round"
              stroke-dasharray="${CIRCUMFERENCE}" stroke-dashoffset="${offset}" transform="rotate(-90 110 110)" />
          </svg>
          <div class="reactor-center">
            <div id="g2ClockText" class="display-title reactor-digits" style="color:${(urgent || rem <= 0) ? '#FF453A' : '#FFFDF8'};">${led(fmtClock(rem))}</div>
            <div id="g2ClockSub" class="reactor-sub">${esc(statusText)}</div>
          </div>
        </div>

        <div class="reactor-main-btns">
          <button type="button" class="ready-go-btn" data-g2="ready-go" ${run.status !== 'pending' || isRunning ? 'disabled' : ''}>
            🎬 3·2·1 GO!（轉 3 圈開始）
          </button>
          <button id="g2BtnToggle" type="button" class="stage-ghost-btn" data-g2="toggle-timer" ${run.status !== 'pending' ? 'disabled' : ''}>
            ${isRunning ? '⏸ 暫停' : (rem < ROUND_SECONDS && rem > 0 ? '▶ 繼續' : '▶ 直接計時')}
          </button>
          <button type="button" class="stage-ghost-btn" data-g2="reset-run">↺ 本組重來</button>
        </div>
      </div>

      <!-- Right: Spotlight Pair Card + Outcome Controls -->
      <div class="g2-spotlight-card" style="--team-c:${team?.color || '#E11D48'};">
        <div class="g2-spot-top"><span class="g2-mascot" aria-hidden="true"></span>
          <div>
            <div class="stage-kicker display-num">NOW PERFORMING · 第 ${c.activeIdx + 1} 棒</div>
            <h2 class="display-title g2-spot-team">${esc(team?.name || tid)}</h2>
          </div>
        </div>

        <div class="g2-spot-duo">
          <div class="g2-spot-member is-blind">
            ${avatarHtml(blind, 74)}
            <span class="g2-spot-role">🙈 蒙眼者</span>
            <strong class="g2-spot-name">${esc(blind?.name || '')}</strong>
          </div>

          <button type="button" class="g2-swap-role-btn is-lg" data-g2="swap-role" data-tid="${tid}" ${isRunning ? 'disabled' : ''} title="互換角色">⇄</button>

          <div class="g2-spot-member is-guide">
            ${avatarHtml(guide, 74)}
            <span class="g2-spot-role">📣 指揮官</span>
            <strong class="g2-spot-name">${esc(guide?.name || '')}</strong>
          </div>
        </div>

        <div class="g2-rule-pills">
          <span>🌀 原地轉 3 圈再出發</span>
          <span>📢 可出聲干擾・禁碰觸、阻擋與危險引導</span>
          <span>✋ 僅一次黏貼・禁摸海報</span>
        </div>

        ${run.status === 'pending' ? `
          <div class="g2-outcome-zone">
            <button type="button" class="g2-stick-btn" data-g2="mark-stuck" ${isRunning ? '' : 'disabled'}>
              🔴 完成黏貼！立刻停錶
            </button>
            <div class="g2-fail-row">
              <button type="button" class="stage-ghost-btn is-danger" data-g2="mark-timeout" ${isRunning ? '' : 'disabled'}>⏱️ 超過 60 秒失敗</button>
              <button type="button" class="stage-ghost-btn is-danger" data-g2="mark-dq">🚫 違規失格</button>
            </div>
          </div>
        ` : `
          <div class="g2-recorded-box ${run.status === 'stuck' ? 'is-ok' : 'is-bad'}">
            <div class="g2-recorded-main">${esc(statusText)}</div>
            <div class="g2-recorded-sub">貼紙結果將於全部 ${c.order.length} 組挑戰完成後統一公布！</div>
            <div class="g2-recorded-actions">
              <button type="button" class="stage-ghost-btn" data-g2="reset-run">↺ 重測此組</button>
              ${anyPendingIdx >= 0 ? `
                <button type="button" class="stage-primary-cta" data-g2="pick-turn" data-idx="${anyPendingIdx}">
                  下一組上場（#${anyPendingIdx + 1} ${esc(teamMap[c.order[anyPendingIdx]]?.name)}）→
                </button>
              ` : `
                <button type="button" class="stage-commit-cta" data-g2="go-judge">
                  🎯 全部 ${c.order.length} 組完賽！進入統一裁決台 →
                </button>
              `}
            </div>
          </div>
        `}
      </div>
    </div>

    <div class="stage-cta-bar">
      <button type="button" class="stage-ghost-btn" data-g2="back-lineup">← 回上場順序</button>
      <span class="stage-hint">進度：已完成 <strong>${completedCount} / ${c.order.length}</strong> 組</span>
      <button type="button" class="stage-primary-cta" data-g2="go-judge" ${allDone ? '' : 'disabled'}>
        🎯 進入三順位統一裁決 →
      </button>
    </div>

    <!-- Fullscreen 3-2-1 GO Overlay -->
    <div id="g2ReadyOverlay" class="ge-ready-overlay">
      <div id="g2ReadyNum" class="display-title ge-ready-num">3</div>
    </div>
  `;
}

// ==================== VIEW C: THREE-TIER UNIFIED JUDGING BOARD ====================
function renderJudgeStage(session, players) {
  const c = ensureClownState(session);
  const byId = Object.fromEntries(players.map(p => [p.id, p]));
  const teamMap = Object.fromEntries(session.teams.map(t => [t.id, t]));
  const res = computeClownRanking(session, players);
  const boardIds = c.boardOrder;

  return `
    <div class="g2-hero-strip">
      <div class="g2-hero-left">
        <div class="stage-kicker display-num">UNIFIED JUDGING · 三順位裁決台</div>
        <h2 class="display-title g2-title">紅鼻子落點鑑定</h2>
        <p class="stage-sub">點選每組貼紙的實際落點，系統自動依 <strong>🥇 圈內 → 🥈 壓線 → 🥉 海報內（近→遠）→ 🤡 輸家</strong> 計算名次與積分！</p>
      </div>
      <div class="g2-bullseye-legend">
        <svg viewBox="0 0 112 112" width="84" height="84">
          <rect x="6" y="6" width="100" height="100" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
          <circle cx="56" cy="56" r="30" fill="rgba(245,208,122,0.12)" stroke="#F5D07A" stroke-width="2" stroke-dasharray="5 4"/>
          <circle cx="56" cy="56" r="16" fill="rgba(225,29,72,0.75)" stroke="#FFFDF8" stroke-width="1.5"/>
          <circle cx="56" cy="56" r="3" fill="#FFFDF8"/>
        </svg>
        <div class="g2-legend-rows">
          <span><svg aria-hidden="true" viewBox="0 0 60 32" width="58" height="31"><rect x="1" y="1" width="41" height="30" rx="4" fill="#ffffff14" stroke="currentColor"/><circle cx="17" cy="16" r="10" fill="none" stroke="#ffd58f" stroke-dasharray="3 2"/><circle cx="17" cy="16" r="5" fill="#ed294d" stroke="white"/><circle cx="17" cy="16" r="1.5" fill="white"/></svg><b>🥇 圈內</b> 中心點落於虛線內</span>
          <span><svg aria-hidden="true" viewBox="0 0 60 32" width="58" height="31"><rect x="1" y="1" width="41" height="30" rx="4" fill="#ffffff14" stroke="currentColor"/><circle cx="17" cy="16" r="10" fill="none" stroke="#ffd58f" stroke-dasharray="3 2"/><circle cx="30" cy="16" r="5" fill="#ed294d" stroke="white"/><circle cx="30" cy="16" r="1.5" fill="white"/></svg><b>🥈 壓線</b> 貼紙碰觸虛線</span>
          <span><svg aria-hidden="true" viewBox="0 0 60 32" width="58" height="31"><rect x="1" y="1" width="41" height="30" rx="4" fill="#ffffff14" stroke="currentColor"/><circle cx="17" cy="16" r="10" fill="none" stroke="#ffd58f" stroke-dasharray="3 2"/><circle cx="36" cy="16" r="5" fill="#ed294d" stroke="white"/><circle cx="36" cy="16" r="1.5" fill="white"/></svg><b>🥉 海報內</b> 依距圓心由近至遠</span>
          <span><svg aria-hidden="true" viewBox="0 0 60 32" width="58" height="31"><rect x="1" y="1" width="41" height="30" rx="4" fill="#ffffff14" stroke="currentColor"/><circle cx="17" cy="16" r="10" fill="none" stroke="#ffd58f" stroke-dasharray="3 2"/><circle cx="52" cy="16" r="5" fill="#ed294d" stroke="white"/><circle cx="52" cy="16" r="1.5" fill="white"/></svg><b>海報外</b> 完全在海報外即失敗</span>
        </div>
      </div>
    </div>

    <div class="g2-judge-layout">
      <!-- Left: 6-Team Picker Cards -->
      <div class="g2-judge-deck">
        ${c.order.map((tid, idx) => {
          const team = teamMap[tid];
          const run = c.runs[tid];
          const curJudge = c.judgments[tid];
          const members = (team?.memberIds || []).map(pid => byId[pid]).filter(Boolean);
          const isAutoLoser = run.status === 'timeout' || run.status === 'dq';

          return `
            <div class="g2-judge-card ${isAutoLoser ? 'is-locked-loser' : (curJudge ? 'is-judged' : '')}" style="--team-c:${team?.color || '#E11D48'};">
              <div class="g2-judge-top">
                <div class="g2-judge-id">
                  <span class="g2-order-badge display-num">#${idx + 1}</span>
                  <strong class="g2-judge-name">${esc(team?.name || tid)}</strong>
                  <span class="g2-judge-members">${members.map(m => esc(m.name)).join('・')}</span>
                </div>
                <span class="g2-judge-time">
                  ${run.status === 'stuck' ? `🔴 ${run.elapsedSec} 秒` : (run.status === 'timeout' ? '⏱️ 超時失敗' : '🚫 違規失格')}
                </span>
              </div>

              ${isAutoLoser ? `
                <div class="g2-auto-loser-note">
                  <span>🤡 依規則自動列入輸家（並列最末名 +3 積分）</span>
                  <button type="button" class="g2-tiny-link" data-g2="edit-run" data-idx="${idx}">更正計時紀錄</button>
                </div>
              ` : `
                <div class="g2-tier-btns">
                  ${[
                    { k: 'inside', label: '🥇 圈內', cls: 't-inside' },
                    { k: 'touch', label: '🥈 壓線', cls: 't-touch' },
                    { k: 'board', label: '🥉 海報內', cls: 't-board' },
                    { k: 'outside', label: '🤡 海報外', cls: 't-outside' }
                  ].map(opt => `
                    <button type="button" class="g2-tier-btn ${opt.cls} ${curJudge === opt.k ? 'is-picked' : ''}"
                      data-g2="set-tier" data-tid="${tid}" data-tier="${opt.k}">
                      ${opt.label}
                    </button>
                  `).join('')}
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>

      <!-- Right: Live Standings + Near/Far Board Reordering -->
      <aside class="g2-live-standings">
        <div class="stage-kicker display-num">LIVE RANKING · 即時名次預覽</div>
        <h3 class="display-title" style="margin:2px 0 6px; font-size:20px;">系統即時順位表</h3>
        <p class="stage-sub" style="margin-bottom:14px;">
          ${boardIds.length > 1
            ? '💡 多組落於「🥉 海報內」時，請用 <strong>▲ 較近 / ▼ 較遠</strong> 由近至遠排序。距離相同由主持人裁決，最遠組放最後。'
            : (res.allJudged && !res.hasExplicitLoser && res.losers.length
              ? '全組落點有效，僅由最遠的一組接受特調。'
              : '請完成落點判定，若末名並列，需再選出一組受罰。')}
        </p>

        ${res.bottom.length > 1 ? `
          <section class="g2-choice" aria-label="保底處罰裁決">
            <strong>末名並列 · 請指定最遠的一組</strong>
            <p>只決定誰接受特調，並列名次和積分不變。</p>
            <div>${res.bottom.map(e => `
              <button type="button" data-g2="pick-farthest" data-tid="${e.key}"
                aria-pressed="${e.key === res.fallbackId}">${e.key === res.fallbackId ? '✓ ' : ''}${esc(e.name)}</button>`).join('')}</div>
          </section>` : ''}
        <div class="g2-rank-list">
          ${res.entries.map(e => {
            const bIdx = e.tier === 'board' ? boardIds.indexOf(e.key) : -1;
            const rolePill = e.outcome === 'winner'
              ? '<span class="g2-out-pill is-win">👑 調酒權</span>'
              : (e.outcome === 'loser'
                ? '<span class="g2-out-pill is-lose">🤡 喝特調</span>'
                : '<span class="g2-out-pill is-safe">🍻 自由喝</span>');
            return `
              <div class="g2-rank-row ${e.outcome === 'winner' ? 'is-win' : (e.outcome === 'loser' ? 'is-lose' : '')}">
                <div class="g2-rank-num display-num">#${e.rank}</div>
                <div class="g2-rank-main">
                  <div class="g2-rank-title">
                    <strong>${esc(e.name)}</strong>
                    ${e.tier !== 'unjudged' ? rolePill : ''}
                  </div>
                  <div class="g2-rank-sub">${esc(e.badge)}</div>
                </div>
                ${bIdx >= 0 && boardIds.length > 1 ? `
                  <div class="g2-dist-btns">
                    <button type="button" class="g2-nudge-btn" data-g2="board-near" data-tid="${e.key}" ${bIdx === 0 ? 'disabled' : ''} title="較近圓心">▲ 較近</button>
                    <button type="button" class="g2-nudge-btn" data-g2="board-far" data-tid="${e.key}" ${bIdx === boardIds.length - 1 ? 'disabled' : ''} title="較遠圓心">▼ 較遠</button>
                  </div>
                ` : ''}
                <div class="g2-rank-pts display-title">+${e.points}</div>
              </div>
            `;
          }).join('')}
        </div>
      </aside>
    </div>

    <div class="stage-cta-bar">
      <button type="button" class="stage-ghost-btn" data-g2="back-runs">← 回挑戰計時紀錄</button>
      <button type="button" class="stage-primary-cta" data-g2="go-cocktail" ${res.allJudged && !res.needsDecision ? '' : 'disabled'}>
        🍸 公布勝負與調酒特權 →
      </button>
    </div>
  `;
}

// ==================== VIEW D: COCKTAIL AWARD & PENALTY CEREMONY ====================
function renderCocktailStage(session, players) {
  const res = computeClownRanking(session, players);
  const byId = Object.fromEntries(players.map(p => [p.id, p]));

  const renderPeopleChips = (teamList, extraPlayers = []) => {
    const teamMemberIds = new Set(teamList.flatMap(t => t.memberIds));
    const parasites = extraPlayers.filter(p => !teamMemberIds.has(p.id));
    return `
      <div class="g2-ceremony-teams">
        ${teamList.map(t => `
          <div class="g2-ceremony-team-box" style="--team-c:${t.color};">
            <div class="g2-ceremony-team-head">
              <strong>${esc(t.name)}</strong>
              <span>${esc(t.scoreLabel)}</span>
            </div>
            <div class="g2-ceremony-avatars">
              ${t.memberIds.map(pid => {
                const p = byId[pid];
                return `<div class="g2-ceremony-person">${avatarHtml(p, 52)}<span>${esc(p?.name || pid)}</span></div>`;
              }).join('')}
            </div>
          </div>
        `).join('')}
        ${parasites.length ? `
          <div class="g2-ceremony-parasite-row">
            ${parasites.map(p => `
              <div class="g2-ceremony-person is-parasite">
                ${avatarHtml(p, 44)}
                <span>${esc(p.name)}</span>
                <small>👻 寄生同步</small>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  };

  return `
    <div class="g2-ceremony-wrap">
      <div class="stage-kicker display-num" style="text-align:center;">GAME 02 · COCKTAIL CEREMONY</div>
      <h2 class="display-title g2-ceremony-title">🍸 紅鼻子特調賞罰儀式</h2>
      <p class="stage-sub" style="text-align:center; margin-bottom:22px;">
        ${res.winners.length && res.losers.length
          ? '請獲勝組親手為輸家調製今晚的神秘特調，其餘組別自由選酒同樂！'
          : (!res.winners.length
            ? '本關全體失利，沒有隊伍獲得調酒權！'
            : '全體並列第一名，今晚無人受罰，大家自由乾杯！')}
      </p>

      <div class="g2-ceremony-grid">
        <!-- Winners -->
        <div class="g2-ceremony-card is-win">
          <div class="g2-ceremony-badge">👑 獲得調酒權（第 1 名）</div>
          ${res.winners.length
            ? renderPeopleChips(res.winners, res.winnerPlayers)
            : '<p class="g2-empty-note">本關無獲勝組別</p>'}
        </div>

        <!-- Losers -->
        <div class="g2-ceremony-card is-lose">
          <div class="g2-ceremony-badge">
            🤡 神秘特調受罰組${!res.hasExplicitLoser && res.losers.length ? '（最遠墊底）' : ''}
          </div>
          ${res.losers.length
            ? renderPeopleChips(res.losers, res.loserPlayers)
            : '<p class="g2-empty-note">本關無人受罰</p>'}
        </div>
      </div>

      ${res.safeTeams.length ? `
        <div class="g2-safe-strip">
          <div class="g2-ceremony-badge is-safe">🍻 享有自由選酒權（安全過關）</div>
          <div class="g2-safe-chips">
            ${res.safeTeams.map(t => `
              <div class="g2-safe-team-pill">
                <span class="display-num" style="color:var(--ap-gold);">#${t.rank}</span>
                <strong>${esc(t.name)}</strong>
                <span>${t.memberIds.map(pid => esc(byId[pid]?.name || pid)).join('・')}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>

    <div class="stage-cta-bar">
      <button type="button" class="stage-ghost-btn" data-g2="back-judge">← 返回裁決台修正</button>
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button type="button" class="stage-ghost-btn" data-g2="penalty-skip">跳過處罰</button>
        <button type="button" class="stage-commit-cta" data-g2="penalty-done">✅ 已完成特調・查看個人積分 →</button>
      </div>
    </div>
  `;
}

// ==================== MASTER RENDERER ====================
export function renderClownStage(session, players) {
  const c = ensureClownState(session);
  let inner = '';
  if (c.phase === 'lineup') inner = renderLineup(session, players);
  else if (c.phase === 'run') inner = renderRunStage(session, players);
  else if (c.phase === 'judge') inner = renderJudgeStage(session, players);
  else inner = renderCocktailStage(session, players);

  return `
    <div class="g2-root">
      ${renderPhaseBar(c.phase)}
      ${inner}
    </div>
  `;
}

// ==================== RUNTIME & EVENT BINDING ====================
let g2TimerInterval = null;
let g2ShuffleInterval = null;
let cancelG2Ready = null;
let g2Cue30Played = false;

export function stopClownRuntime() {
  if (g2TimerInterval) { clearInterval(g2TimerInterval); g2TimerInterval = null; }
  if (g2ShuffleInterval) { clearInterval(g2ShuffleInterval); g2ShuffleInterval = null; }
  if (cancelG2Ready) { cancelG2Ready(); cancelG2Ready = null; }
}

export function pauseClownTimer(session) {
  stopClownRuntime();
  const c = session?.clown;
  if (!c?.runs) return;
  Object.values(c.runs).forEach(run => {
    if (run?.deadline) {
      run.remainingSec = Math.max(0, (run.deadline - Date.now()) / 1000);
      run.deadline = null;
      if (!run.remainingSec) {
        run.status = 'timeout';
        run.elapsedSec = ROUND_SECONDS;
      }
    }
  });
}

export function bindClownStage(root, session, { players, voice, save, render, finish, toast }) {
  stopClownRuntime();
  const c = ensureClownState(session);

  // Sync team rawScores whenever bound so Step 5/session stay consistent
  const syncScores = () => {
    const res = computeClownRanking(session, players);
    const map = Object.fromEntries(res.entries.map(e => [e.key, e.rawScore]));
    session.teams.forEach(t => { t.rawScore = map[t.id] ?? 0; });
  };
  syncScores();


  // ---- Active run timer helpers ----
  const getActiveTid = () => c.order[c.activeIdx];
  const getActiveRun = () => c.runs[getActiveTid()];

  const updateClockDom = () => {
    const run = getActiveRun();
    const clockEl = root.querySelector('#g2ClockText');
    const ringEl = root.querySelector('#g2ClockRing');
    const wrapEl = root.querySelector('#g2ReactorWrap');
    const subEl = root.querySelector('#g2ClockSub');
    const toggleBtn = root.querySelector('#g2BtnToggle');
    if (!clockEl || !ringEl || !run) return;

    const rem = run.deadline ? Math.max(0, (run.deadline - Date.now()) / 1000) : (run.remainingSec ?? ROUND_SECONDS);
    const label = fmtClock(rem);
    if (clockEl.textContent !== label) clockEl.innerHTML = led(label);
    const ratio = Math.max(0, Math.min(1, rem / ROUND_SECONDS));
    ringEl.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - ratio));

    const urgent = rem <= 10 && rem > 0;
    const warn = rem <= 30 && rem > 10;
    const stroke = (urgent || rem <= 0) ? '#FF453A' : (warn ? '#F5D07A' : '#30D158');
    ringEl.style.stroke = stroke;
    clockEl.style.color = (urgent || rem <= 0) ? '#FF453A' : '#FFFDF8';
    wrapEl?.classList.toggle('is-urgent', urgent);
    if (subEl && run.deadline) subEl.textContent = urgent ? '🔥 最後倒數！快貼上去！' : '🌀 轉 3 圈後聽指揮前進！';
    if (toggleBtn) toggleBtn.textContent = run.deadline ? '⏸ 暫停' : (rem < ROUND_SECONDS && rem > 0 ? '▶ 繼續' : '▶ 直接計時');
  };

  let lastWholeSec = null;
  const tickTimer = () => {
    const run = getActiveRun();
    if (!run || !run.deadline) {
      stopClownRuntime();
      return;
    }
    const rem = Math.max(0, (run.deadline - Date.now()) / 1000);
    run.remainingSec = rem;
    const whole = Math.ceil(rem);

    if (whole !== lastWholeSec) {
      lastWholeSec = whole;
      if (whole === 30 && !g2Cue30Played) {
        g2Cue30Played = true;
        voice?.playFile('./assets/audio/voice/cue-30s.mp3', '剩餘 30 秒');
      }
      if (whole <= 10 && whole > 0) {
        SFX.urgentTick();
      }
    }

    if (rem <= 0) {
      run.deadline = null;
      run.remainingSec = 0;
      run.status = 'timeout';
      run.elapsedSec = ROUND_SECONDS;
      c.judgments[getActiveTid()] = null;
      syncBoardOrder(session);
      syncScores();
      stopClownRuntime();
      SFX.timeUp();
      voice?.playFile('./assets/audio/voice/cue-timeup.mp3', '時間到');
      save();
      render();
      return;
    }
    updateClockDom();
  };

  const startRunTimer = (resuming = false) => {
    const run = getActiveRun();
    if (!run || run.status !== 'pending') return;
    if (run.remainingSec <= 0) run.remainingSec = ROUND_SECONDS;
    if (!resuming) {
      run.deadline = Date.now() + run.remainingSec * 1000;
      session.started = true;
      save();
    }
    g2Cue30Played = run.remainingSec < 30;
    lastWholeSec = Math.ceil(run.remainingSec);
    if (g2TimerInterval) clearInterval(g2TimerInterval);
    g2TimerInterval = setInterval(tickTimer, 120);
    updateClockDom();
    if (!resuming) render();
  };

  const pauseRunTimer = () => {
    const run = getActiveRun();
    if (!run || !run.deadline) return;
    run.remainingSec = Math.max(0, (run.deadline - Date.now()) / 1000);
    if (!run.remainingSec) return tickTimer();
    run.deadline = null;
    if (g2TimerInterval) { clearInterval(g2TimerInterval); g2TimerInterval = null; }
    save();
    render();
  };

  // Auto-resume if reload happened mid-countdown!
  if (c.phase === 'run') {
    const curRun = getActiveRun();
    if (curRun?.deadline && curRun.status === 'pending') {
      const left = (curRun.deadline - Date.now()) / 1000;
      if (left <= 0) {
        curRun.deadline = null;
        curRun.remainingSec = 0;
        curRun.status = 'timeout';
        curRun.elapsedSec = ROUND_SECONDS;
        save();
        render();
        return;
      }
      startRunTimer(true);
    }
  }

  // ---- Action dispatch ----
  root.querySelectorAll('[data-g2]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!btn.isConnected || btn.disabled) return;
      const act = btn.dataset.g2;
      const tid = btn.dataset.tid;

      if (act === 'speak-lineup') {
        voice?.playFile('./assets/game02/lineup.mp3', '紅鼻子小丑開場提示');
        return;
      }

      if (act === 'shuffle-order') {
        if (g2ShuffleInterval) return;
        let ticks = 0;
        g2ShuffleInterval = setInterval(() => {
          c.order = shuffleArr(c.order);
          SFX.drawSpin();
          render();
          ticks++;
          if (ticks >= 7) {
            clearInterval(g2ShuffleInterval);
            g2ShuffleInterval = null;
            SFX.go();
            save();
            render();
            toast('🎲 已隨機抽出 ' + c.order.length + ' 組上場順序！');
          }
        }, 95);
        return;
      }

      if (act === 'move-up' || act === 'move-down') {
        const i = c.order.indexOf(tid);
        const j = act === 'move-up' ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < c.order.length) {
          [c.order[i], c.order[j]] = [c.order[j], c.order[i]];
          SFX.click();
          save();
          render();
        }
        return;
      }

      if (act === 'swap-role') {
        const r = c.roles[tid];
        if (r) {
          [r.blindId, r.guideId] = [r.guideId, r.blindId];
          SFX.click();
          save();
          render();
        }
        return;
      }

      if (act === 'start-runs') {
        c.phase = 'run';
        c.activeIdx = 0;
        SFX.go();
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'back-lineup') {
        pauseRunTimer();
        c.phase = 'lineup';
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'pick-turn' || act === 'edit-run') {
        pauseRunTimer();
        const nextIdx = parseInt(btn.dataset.idx, 10);
        if (!Number.isNaN(nextIdx) && nextIdx >= 0 && nextIdx < c.order.length) {
          c.phase = 'run';
          c.activeIdx = nextIdx;
          SFX.click();
          save();
          render();
        }
        return;
      }

      if (act === 'ready-go') {
        const run = getActiveRun();
        if (!run || run.status !== 'pending' || run.deadline || cancelG2Ready) return;
        cancelG2Ready = voice.countdown(root.querySelector('#g2ReadyOverlay'), () => {
          cancelG2Ready = null;
          startRunTimer(false);
          root.querySelector('.g2-run-grid')?.scrollIntoView({block:'nearest', behavior:'instant'});
        }, led);
        return;
      }

      if (act === 'toggle-timer') {
        const run = getActiveRun();
        if (run?.deadline) pauseRunTimer();
        else startRunTimer(false);
        return;
      }

      if (act === 'reset-run') {
        const run = getActiveRun();
        if (!run) return;
        if ((run.deadline || run.remainingSec < ROUND_SECONDS || run.status !== 'pending') && !confirm('確定要清除本組紀錄並重新計時？')) return;
        stopClownRuntime();
        c.farthest = null;
        c.runs[getActiveTid()] = { status: 'pending', elapsedSec: null, remainingSec: ROUND_SECONDS, deadline: null };
        c.judgments[getActiveTid()] = null;
        c.penalty = null;
        syncBoardOrder(session);
        syncScores();
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'mark-stuck') {
        const run = getActiveRun();
        if (!run?.deadline || run.status !== 'pending') return;
        const rem = (run.deadline - Date.now()) / 1000;
        if (rem <= 0) return tickTimer();
        const used = Math.max(1, Math.min(ROUND_SECONDS, Math.round(ROUND_SECONDS - rem)));
        stopClownRuntime();
        run.deadline = null;
        run.remainingSec = rem;
        run.status = 'stuck';
        run.elapsedSec = used;
        session.started = true;
        SFX.correct();
        voice?.playFile('./assets/game02/stick-done.mp3', '紅鼻子黏貼完成');
        save();
        render();
        return;
      }

      if (act === 'mark-timeout') {
        const run = getActiveRun();
        if (!run) return;
        if (run.deadline && !confirm('時間尚未歸零，確定要直接標記為超時失敗？')) return;
        stopClownRuntime();
        run.deadline = null;
        run.remainingSec = 0;
        run.status = 'timeout';
        run.elapsedSec = ROUND_SECONDS;
        c.judgments[getActiveTid()] = null;
        session.started = true;
        syncBoardOrder(session);
        syncScores();
        SFX.wrong();
        save();
        render();
        return;
      }

      if (act === 'mark-dq') {
        if (!confirm('確定判定本組違規失格（如手摸海報、肢體觸碰或偷看）？')) return;
        const run = getActiveRun();
        stopClownRuntime();
        run.deadline = null;
        run.status = 'dq';
        run.elapsedSec = null;
        c.judgments[getActiveTid()] = null;
        session.started = true;
        syncBoardOrder(session);
        syncScores();
        SFX.wrong();
        save();
        render();
        return;
      }

      if (act === 'go-judge') {
        pauseRunTimer();
        const res = computeClownRanking(session, players);
        if (!res.allRunsDone) {
          toast('請先讓全部組別完成 60 秒挑戰再統一裁決！');
          return;
        }
        c.phase = 'judge';
        c.penalty = null;
        SFX.bindLock();
        voice?.playFile('./assets/game02/judge.mp3', '三順位統一裁決');
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'back-runs') {
        c.phase = 'run';
        c.penalty = null;
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'set-tier') {
        const tier = btn.dataset.tier;
        if (c.judgments[tid] === tier) return;
        c.farthest = null;
        c.judgments[tid] = tier;
        c.penalty = null;
        syncBoardOrder(session);
        syncScores();
        if (tier === 'inside') SFX.correct();
        else if (tier === 'outside') SFX.wrong();
        else SFX.click();
        save();
        render();
        return;
      }

      if (act === 'board-near' || act === 'board-far') {
        const i = c.boardOrder.indexOf(tid);
        const j = act === 'board-near' ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < c.boardOrder.length) {
          c.farthest = null;
          [c.boardOrder[i], c.boardOrder[j]] = [c.boardOrder[j], c.boardOrder[i]];
          syncScores();
          SFX.click();
          save();
          render();
        }
        return;
      }

      if (act === 'pick-farthest') {
        const { bottom } = computeClownRanking(session, players);
        if (bottom.length < 2 || !bottom.some(e => e.key === tid)) return;
        c.farthest = tid;
        c.penalty = null;
        save();
        render();
        return;
      }

      if (act === 'go-cocktail') {
        const res = computeClownRanking(session, players);
        if (res.needsDecision) return toast('請先從末名並列組別指定一組受罰');
        if (!res.allJudged) {
          toast('尚有組別未標記貼紙落點，請完成全部判定！');
          return;
        }
        c.phase = 'cocktail';
        syncScores();
        SFX.victory();
        voice?.playFile('./assets/game02/cocktail.mp3', '特調賞罰儀式');
        save();
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (act === 'back-judge') {
        c.phase = 'judge';
        c.penalty = null;
        SFX.click();
        save();
        render();
        return;
      }

      if (act === 'penalty-done' || act === 'penalty-skip') {
        c.penalty = act === 'penalty-done' ? 'done' : 'skip';
        syncScores();
        save();
        finish?.();
        return;
      }
    });
  });
}
