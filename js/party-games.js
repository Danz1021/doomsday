import { SFX } from './sfx-voice.js';
import { getAvatarSrc } from './players-ui.js';
import {
  publishPartyState,
  clearPartyNode,
  subscribePartyNode
} from './live-sync.js';

// 48 組精選台灣派對「誰是臥底」詞庫 [平民詞, 臥底詞]
const UNDERCOVER_WORDS = [
  ['珍珠奶茶', '波霸奶茶'], ['麥當勞', '肯德基'], ['啤酒', '高粱酒'], ['威士忌', '伏特加'],
  ['宿醉', '失眠'], ['夜市', '菜市場'], ['捷運', '高鐵'], ['跨年', '聖誕節'],
  ['前任', '暗戀對象'], ['湯圓', '水餃'], ['滷肉飯', '控肉飯'], ['燒烤', '火鍋'],
  ['麻將', '撲克牌'], ['唱歌', '跳舞'], ['健身房', '遊樂園'], ['眼鏡', '隱形眼鏡'],
  ['咖啡', '紅茶'], ['枕頭', '抱枕'], ['雨傘', '雨衣'], ['電影院', 'KTV'],
  ['牙刷', '牙線'], ['衛生紙', '濕紙巾'], ['拖鞋', '涼鞋'], ['手機', '平板'],
  ['口罩', '墨鏡'], ['冰淇淋', '雪花冰'], ['薯條', '洋芋片'], ['泡麵', '拉麵'],
  ['壽司', '生魚片'], ['披薩', '蔥油餅'], ['臭豆腐', '鹹酥雞'], ['蛋餅', '蔥抓餅'],
  ['小籠包', '煎餃'], ['牛肉麵', '陽春麵'], ['蘋果', '水梨'], ['西瓜', '哈密瓜'],
  ['香蕉', '芭蕉'], ['狗', '狼'], ['貓', '老虎'], ['企鵝', '北極熊'],
  ['超商', '大賣場'], ['飯店', '民宿'], ['飛機', '郵輪'], ['機車', '腳踏車'],
  ['洗澡', '泡湯'], ['自拍', '合照'], ['加班', '熬夜'], ['紅包', '年終獎金']
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createPartyController({ getState, getRoomId, openLiveQrModal, showToast }) {
  const mountEl = document.getElementById('partyStageMount');

  let activeMode = 'hub'; // 'hub' | 'undercover' | 'nunchi'
  let unsubVotes = null;
  let unsubPresses = null;
  let usedWordIndices = new Set();

  // Undercover local state
  const uc = {
    roundId: 0,
    phase: 'setup', // 'setup' | 'speaking' | 'voting' | 'eliminated' | 'result'
    spyCount: 2,
    blankCount: 0,
    playerIds: [],
    aliveIds: [],
    eliminated: [], // [{ id, role, word }]
    assignments: {}, // { pid: { role, word } }
    civilianWord: '',
    spyWord: '',
    votes: {}, // live from firebase: { voterId: { targetId } }
    lastEliminated: null,
    winner: null // 'civilian' | 'spy' | null
  };

  // Digital Nunchi (數位眼色 Game) local state
  const nc = {
    roundId: 0,
    phase: 'ready', // 'ready' | 'live' | 'clash' | 'lastone' | 'allclear'
    clashWindowMs: 450,
    playerIds: [],
    presses: {}, // live from firebase: { pid: { pressedAt } }
    ordered: [], // [{ id, pressedAt, seq }]
    clashPair: null, // [{ id, pressedAt }, { id, pressedAt }, diffMs]
    lastOneId: null
  };

  function cleanupSubs() {
    unsubVotes?.(); unsubVotes = null;
    unsubPresses?.(); unsubPresses = null;
  }

  function getActivePlayers() {
    const players = getState().players || [];
    const present = players.filter(p => p.status !== 'absent');
    return present.length >= 3 ? present : players;
  }

  function playerById(id) {
    return (getState().players || []).find(p => p.id === id) || { id, name: id };
  }

  function avatarHtml(id, size = 44) {
    const p = playerById(id);
    const src = getAvatarSrc(p);
    return `<span class="pg-avatar" style="width:${size}px;height:${size}px;">${src ? `<img src="${esc(src)}" alt="${esc(p.name)}">` : esc((p.name || '?').slice(0, 1))}</span>`;
  }

  function pickWordPair() {
    if (usedWordIndices.size >= UNDERCOVER_WORDS.length) usedWordIndices.clear();
    const avail = UNDERCOVER_WORDS.map((_, i) => i).filter(i => !usedWordIndices.has(i));
    const idx = avail[Math.floor(Math.random() * avail.length)];
    usedWordIndices.add(idx);
    const pair = UNDERCOVER_WORDS[idx];
    return Math.random() < 0.5 ? [pair[0], pair[1]] : [pair[1], pair[0]];
  }

  function pushPartyToCloud() {
    const roomId = getRoomId?.();
    if (!roomId) return;
    if (activeMode === 'hub') {
      publishPartyState(roomId, { activeGame: 'none' });
      return;
    }
    if (activeMode === 'undercover') {
      publishPartyState(roomId, {
        activeGame: 'undercover',
        undercover: {
          roundId: uc.roundId,
          phase: uc.phase,
          playerIds: uc.playerIds,
          aliveIds: uc.aliveIds,
          eliminated: uc.eliminated,
          spyCount: uc.spyCount,
          blankCount: uc.blankCount,
          assignments: uc.assignments,
          lastEliminated: uc.lastEliminated,
          winner: uc.winner,
          civilianWord: uc.phase === 'result' ? uc.civilianWord : '',
          spyWord: uc.phase === 'result' ? uc.spyWord : ''
        }
      });
      return;
    }
    if (activeMode === 'nunchi') {
      publishPartyState(roomId, {
        activeGame: 'nunchi',
        nunchi: {
          roundId: nc.roundId,
          phase: nc.phase,
          clashWindowMs: nc.clashWindowMs,
          playerIds: nc.playerIds,
          ordered: nc.ordered.map(o => ({ id: o.id, seq: o.seq })),
          clashPair: nc.clashPair,
          lastOneId: nc.lastOneId
        }
      });
    }
  }

  // ==================== UNDERCOVER LOGIC ====================
  function startUndercoverRound(customCiv = '', customSpy = '') {
    const players = getActivePlayers();
    const ids = players.map(p => p.id);
    const maxSpies = Math.max(1, Math.min(3, Math.floor((ids.length - 1) / 2)));
    uc.spyCount = Math.min(uc.spyCount, maxSpies);
    uc.blankCount = Math.min(uc.blankCount, ids.length - uc.spyCount - 2 > 0 ? 1 : 0);

    const [civW, spyW] = (customCiv && customSpy)
      ? [customCiv.trim(), customSpy.trim()]
      : pickWordPair();

    const shuffled = shuffle(ids);
    const assignments = {};
    shuffled.forEach((pid, idx) => {
      if (idx < uc.spyCount) {
        assignments[pid] = { role: 'spy', word: spyW };
      } else if (idx < uc.spyCount + uc.blankCount) {
        assignments[pid] = { role: 'blank', word: '（你是白板！請靠聽別人描述假裝知道）' };
      } else {
        assignments[pid] = { role: 'civilian', word: civW };
      }
    });

    uc.roundId = Date.now();
    uc.phase = 'speaking';
    uc.playerIds = ids;
    uc.aliveIds = [...ids];
    uc.eliminated = [];
    uc.assignments = assignments;
    uc.civilianWord = civW;
    uc.spyWord = spyW;
    uc.votes = {};
    uc.lastEliminated = null;
    uc.winner = null;

    const roomId = getRoomId?.();
    cleanupSubs();
    if (roomId) {
      clearPartyNode(roomId, 'undercoverVotes');
      unsubVotes = subscribePartyNode(roomId, `undercoverVotes/${uc.roundId}`, (data) => {
        uc.votes = data || {};
        if (activeMode === 'undercover' && uc.phase === 'voting') render();
      });
    }

    SFX.go();
    pushPartyToCloud();
    render();
    showToast('🕵️ 已秘密發詞到所有人的手機！請大家打開手機「🍻 續攤」查看。');
  }

  function openUndercoverVoting() {
    uc.votes = {};
    uc.roundId = Date.now(); // fresh vote bucket per elimination round
    uc.phase = 'voting';
    const roomId = getRoomId?.();
    cleanupSubs();
    if (roomId) {
      unsubVotes = subscribePartyNode(roomId, `undercoverVotes/${uc.roundId}`, (data) => {
        uc.votes = data || {};
        if (activeMode === 'undercover' && uc.phase === 'voting') render();
      });
    }
    SFX.click();
    pushPartyToCloud();
    render();
  }

  function tallyUndercoverVotes(forcedTargetId = null) {
    let targetId = forcedTargetId;
    const tally = {};
    uc.aliveIds.forEach(id => { tally[id] = 0; });
    Object.entries(uc.votes || {}).forEach(([voterId, v]) => {
      if (!uc.aliveIds.includes(voterId)) return;
      if (v?.targetId && tally[v.targetId] !== undefined) tally[v.targetId] += 1;
    });

    if (!targetId) {
      const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
      if (!sorted.length || sorted[0][1] === 0) {
        showToast('目前還沒有人投票！也可以直接點頭像手動淘汰。');
        return;
      }
      if (sorted.length > 1 && sorted[0][1] === sorted[1][1]) {
        const tiedNames = sorted.filter(x => x[1] === sorted[0][1]).map(x => playerById(x[0]).name).join('、');
        showToast(`平票（${tiedNames}）！請 PK 發言後重投，或直接點頭像裁定淘汰。`);
        return;
      }
      targetId = sorted[0][0];
    }

    const info = uc.assignments[targetId] || { role: 'civilian', word: '' };
    uc.aliveIds = uc.aliveIds.filter(id => id !== targetId);
    const elimRecord = { id: targetId, role: info.role, word: info.word, votes: tally[targetId] || 0 };
    uc.eliminated.push(elimRecord);
    uc.lastEliminated = elimRecord;

    const aliveSpies = uc.aliveIds.filter(id => uc.assignments[id]?.role !== 'civilian').length;
    const aliveCivs = uc.aliveIds.filter(id => uc.assignments[id]?.role === 'civilian').length;

    if (aliveSpies === 0) {
      uc.winner = 'civilian';
      uc.phase = 'result';
      SFX.victory();
    } else if (aliveSpies >= aliveCivs || uc.aliveIds.length <= 2) {
      uc.winner = 'spy';
      uc.phase = 'result';
      SFX.wrong();
    } else {
      uc.phase = 'eliminated';
      SFX.bindLock();
    }

    pushPartyToCloud();
    render();
  }

  // ==================== DIGITAL NUNCHI (數位眼色 GAME) LOGIC ====================
  function resetNunchiReady() {
    cleanupSubs();
    const players = getActivePlayers();
    nc.roundId = Date.now();
    nc.phase = 'ready';
    nc.playerIds = players.map(p => p.id);
    nc.presses = {};
    nc.ordered = [];
    nc.clashPair = null;
    nc.lastOneId = null;
    pushPartyToCloud();
    render();
  }

  function startNunchiLive() {
    const players = getActivePlayers();
    nc.roundId = Date.now();
    nc.phase = 'live';
    nc.playerIds = players.map(p => p.id);
    nc.presses = {};
    nc.ordered = [];
    nc.clashPair = null;
    nc.lastOneId = null;

    const roomId = getRoomId?.();
    cleanupSubs();
    if (roomId) {
      clearPartyNode(roomId, 'nunchiPresses');
      unsubPresses = subscribePartyNode(roomId, `nunchiPresses/${nc.roundId}`, (data) => {
        if (activeMode !== 'nunchi' || nc.phase !== 'live') return;
        nc.presses = data || {};
        evaluateNunchiPresses();
      });
    }
    SFX.go();
    pushPartyToCloud();
    render();
  }

  function evaluateNunchiPresses() {
    const list = Object.entries(nc.presses)
      .filter(([pid, v]) => nc.playerIds.includes(pid) && typeof v?.pressedAt === 'number')
      .map(([id, v]) => ({ id, pressedAt: v.pressedAt }))
      .sort((a, b) => a.pressedAt - b.pressedAt || a.id.localeCompare(b.id));

    nc.ordered = list.map((item, idx) => ({ ...item, seq: idx + 1 }));

    // Check clash between any adjacent presses within clashWindowMs
    for (let i = 1; i < nc.ordered.length; i++) {
      const diff = nc.ordered[i].pressedAt - nc.ordered[i - 1].pressedAt;
      if (diff <= nc.clashWindowMs) {
        nc.phase = 'clash';
        nc.clashPair = {
          a: nc.ordered[i - 1].id,
          b: nc.ordered[i].id,
          diffMs: Math.max(0, Math.round(diff))
        };
        SFX.wrong();
        pushPartyToCloud();
        render();
        return;
      }
    }

    // If N - 1 players pressed cleanly, the last remaining player loses!
    if (nc.playerIds.length >= 2 && nc.ordered.length === nc.playerIds.length - 1) {
      const pressedSet = new Set(nc.ordered.map(o => o.id));
      nc.lastOneId = nc.playerIds.find(id => !pressedSet.has(id)) || null;
      nc.phase = 'lastone';
      SFX.timeUp();
      pushPartyToCloud();
      render();
      return;
    }

    if (nc.ordered.length >= nc.playerIds.length && nc.playerIds.length > 0) {
      nc.phase = 'allclear';
      SFX.victory();
      pushPartyToCloud();
      render();
      return;
    }

    if (nc.ordered.length > 0) SFX.tick();
    pushPartyToCloud();
    render();
  }

  // ==================== RENDERING ====================
  function renderHub() {
    return `
      <div class="pg-hub">
        <div class="pg-head">
          <div>
            <div class="stage-kicker display-num">AFTER PARTY · LIVE ARCADE</div>
            <h1 class="display-title ap-hero-title page-title">🍻 續攤加碼小遊戲</h1>
            <p class="page-sub">六大主線之外的 12 人手機即時連線派對遊戲，不影響主線總分，微醺隨時開局！</p>
          </div>
          <button type="button" class="ap-btn ap-btn-primary" data-pg="qr">📱 顯示連線 QR</button>
        </div>

        <div class="pg-cards">
          <article class="pg-card pg-card-uc" data-pg="open-uc">
            <div class="pg-card-badge">🕵️ 手機秘密發詞 · 匿名投票</div>
            <h2 class="display-title">誰是臥底</h2>
            <p>系統自動將平民詞與臥底詞秘密派發到 12 支手機，免紙卡不怕被偷瞄，輪流描述後直接手機投票揪出臥底！</p>
            <div class="pg-card-meta"><span>內建 48 組爆笑詞庫</span><span>支援白板模式</span></div>
            <span class="pg-card-cta">進入誰是臥底 →</span>
          </article>

          <article class="pg-card pg-card-nc" data-pg="open-nc">
            <div class="pg-card-badge">⚡ 毫秒判定 · 全場尖叫</div>
            <h2 class="display-title">數位眼色 Game</h2>
            <p>12 支手機同時待命，不照順序依序按下 1 → 12！只要兩人在 0.45 秒內同時搶按就立刻響警報「強碰罰喝」，最後一位未出手也算輸！</p>
            <div class="pg-card-meta"><span>雲端毫秒同步</span><span>零規則門檻</span></div>
            <span class="pg-card-cta">進入數位眼色 Game →</span>
          </article>
        </div>
      </div>
    `;
  }

  function renderUndercover() {
    const roleLabel = r => r === 'spy' ? '🕵️ 臥底' : (r === 'blank' ? '🃏 白板' : '🧑 平民');
    let bodyHtml = '';

    if (uc.phase === 'setup') {
      const players = getActivePlayers();
      bodyHtml = `
        <div class="pg-panel">
          <div class="pg-kicker">UNDERCOVER · 遊戲設定</div>
          <h2>準備發牌（共 ${players.length} 位玩家）</h2>
          <p>系統會隨機抽出詞組，並把每個人的秘密詞彙直接推送到手機「🍻 續攤」分頁，大螢幕完全不會外洩題目。</p>

          <div class="pg-config-grid">
            <label class="pg-config-item">
              <span>🕵️ 臥底人數</span>
              <div class="pg-seg">
                ${[1, 2, 3].map(n => `<button type="button" data-pg="uc-spy-${n}" class="${uc.spyCount === n ? 'is-on' : ''}">${n} 人</button>`).join('')}
              </div>
            </label>
            <label class="pg-config-item">
              <span>🃏 白板（無詞）</span>
              <div class="pg-seg">
                ${[0, 1].map(n => `<button type="button" data-pg="uc-blank-${n}" class="${uc.blankCount === n ? 'is-on' : ''}">${n ? '加入 1 位白板' : '不加白板'}</button>`).join('')}
              </div>
            </label>
          </div>

          <div class="pg-custom-words">
            <input id="ucCustomCiv" class="field-input" type="text" placeholder="（選填）自訂平民詞，留空則隨機出題" maxlength="20" />
            <input id="ucCustomSpy" class="field-input" type="text" placeholder="（選填）自訂臥底詞" maxlength="20" />
          </div>

          <div class="pg-actions">
            <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="uc-start">🃏 開始隨機發詞到所有手機</button>
          </div>
        </div>
      `;
    } else if (uc.phase === 'speaking' || uc.phase === 'voting') {
      const isVoting = uc.phase === 'voting';
      const voteCounts = {};
      uc.aliveIds.forEach(id => { voteCounts[id] = 0; });
      let votedTotal = 0;
      Object.entries(uc.votes || {}).forEach(([voterId, v]) => {
        if (!uc.aliveIds.includes(voterId)) return;
        votedTotal++;
        if (v?.targetId && voteCounts[v.targetId] !== undefined) voteCounts[v.targetId] += 1;
      });

      bodyHtml = `
        <div class="pg-panel">
          <div class="pg-kicker">${isVoting ? 'VOTING · 匿名投票淘汰' : 'SPEAKING · 輪流描述詞彙'}</div>
          <h2>${isVoting ? `手機投票中（已投 ${votedTotal} / ${uc.aliveIds.length} 人）` : '請大家看手機詞彙，輪流用一句話描述！'}</h2>
          <p>${isVoting ? '每位存活玩家請在手機「🍻 續攤」投出最像臥底的人；主持人也可直接點擊下方頭像手動淘汰。' : '不能直接說出詞彙裡的字！描述完畢後點擊下方按鈕開啟全場手機匿名投票。'}</p>

          <div class="pg-roster-grid">
            ${uc.playerIds.map(pid => {
              const alive = uc.aliveIds.includes(pid);
              const elim = uc.eliminated.find(e => e.id === pid);
              const votes = voteCounts[pid] || 0;
              return `
                <button type="button" class="pg-player-tile ${alive ? '' : 'is-out'}" data-pg="${alive && isVoting ? `uc-kick-${pid}` : ''}" ${!alive || !isVoting ? 'disabled' : ''}>
                  ${avatarHtml(pid, 52)}
                  <strong>${esc(playerById(pid).name)}</strong>
                  ${alive
                    ? (isVoting ? `<span class="pg-vote-pill ${votes > 0 ? 'has-votes' : ''}">${votes} 票</span>` : '<span class="pg-alive-tag">存活中</span>')
                    : `<span class="pg-out-tag">出局 · ${roleLabel(elim?.role)}</span>`}
                </button>
              `;
            }).join('')}
          </div>

          <div class="pg-actions">
            ${isVoting
              ? `<button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="uc-tally">⚖️ 結算票數・淘汰最高票</button>
                 <button type="button" class="ap-btn" data-pg="uc-back-speak">返回發言階段</button>`
              : `<button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="uc-vote">🗳 開啟手機匿名投票</button>`}
            <button type="button" class="ap-btn" data-pg="uc-reset">↺ 重新開局換新詞</button>
          </div>
        </div>
      `;
    } else if (uc.phase === 'eliminated') {
      const e = uc.lastEliminated;
      bodyHtml = `
        <div class="pg-panel pg-center">
          <div class="pg-kicker">ELIMINATED · 本輪出局</div>
          <div style="margin:12px auto;">${avatarHtml(e.id, 92)}</div>
          <h2>${esc(playerById(e.id).name)} 出局！</h2>
          <div class="pg-role-reveal ${e.role === 'spy' ? 'is-spy' : ''}">真實身分：${roleLabel(e.role)}</div>
          <p>臥底還沒全數出局（或人數尚未達勝負條件），遊戲繼續進行下一輪描述！</p>
          <div class="pg-actions">
            <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="uc-continue">▶ 繼續下一輪發言</button>
          </div>
        </div>
      `;
    } else if (uc.phase === 'result') {
      const spyWon = uc.winner === 'spy';
      const spies = uc.playerIds.filter(id => uc.assignments[id]?.role === 'spy');
      const blanks = uc.playerIds.filter(id => uc.assignments[id]?.role === 'blank');
      bodyHtml = `
        <div class="pg-panel pg-center ${spyWon ? 'is-spy-win' : 'is-civ-win'}">
          <div class="pg-kicker">GAME OVER · 真相大白</div>
          <h2>${spyWon ? '🕵️ 臥底陣營獲勝！平民全體罰喝！' : '🎉 平民陣營大獲全勝！臥底罰喝！'}</h2>
          <div class="pg-word-reveal-row">
            <div class="pg-word-box"><span>平民詞</span><strong>${esc(uc.civilianWord)}</strong></div>
            <div class="pg-word-box is-spy"><span>臥底詞</span><strong>${esc(uc.spyWord)}</strong></div>
          </div>
          <div class="pg-spy-list">
            <div style="font-size:13px;color:var(--ap-muted);margin-bottom:8px;">本局臥底名單</div>
            <div class="pg-spy-chips">
              ${spies.map(id => `<span class="pg-spy-chip">${avatarHtml(id, 34)} ${esc(playerById(id).name)}</span>`).join('')}
              ${blanks.map(id => `<span class="pg-spy-chip is-blank">${avatarHtml(id, 34)} ${esc(playerById(id).name)}（白板）</span>`).join('')}
            </div>
          </div>
          <div class="pg-actions">
            <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="uc-start">🔄 再玩一局（自動換新詞）</button>
            <button type="button" class="ap-btn" data-pg="uc-reset">調整人數設定</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="pg-wrap">
        <div class="pg-topbar">
          <button type="button" class="back-pill" data-pg="back-hub">← 返回續攤大廳</button>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="nav-pill">🕵️ 誰是臥底</span>
            <button type="button" class="ap-btn" data-pg="qr">📱 連線 QR</button>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;
  }

  function renderNunchi() {
    const count = nc.ordered.length;
    const total = nc.playerIds.length || getActivePlayers().length;

    let heroHtml = '';
    if (nc.phase === 'ready') {
      heroHtml = `
        <div class="pg-kicker">DIGITAL NUNCHI · 數位眼色 GAME</div>
        <h2>準備好了嗎？全場盯緊彼此眼神！</h2>
        <p>共 <strong>${total}</strong> 人。點擊開始後，大家不照順序在手機依序按下 1 → ${total}；若兩人在 <strong>${nc.clashWindowMs}ms</strong> 內同時搶按就立刻強碰罰喝，最後一位沒按的人也要喝！</p>
        <div class="pg-seg" style="max-width:360px;margin:12px auto;">
          ${[[300, '困難 0.3s'], [450, '標準 0.45s'], [650, '刺激 0.65s']].map(([ms, lbl]) =>
            `<button type="button" data-pg="nc-win-${ms}" class="${nc.clashWindowMs === ms ? 'is-on' : ''}">${lbl}</button>`
          ).join('')}
        </div>
        <div class="pg-actions">
          <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="nc-start">⚡ 開始本回合搶按！</button>
        </div>
      `;
    } else if (nc.phase === 'live') {
      heroHtml = `
        <div class="pg-kicker">LIVE · 搶按進行中</div>
        <div class="pg-nc-counter">${count} <small>/ ${total}</small></div>
        <p>目前尚餘 <strong>${Math.max(0, total - count)}</strong> 人未出手… 誰敢當下一個？</p>
        <div class="pg-nc-track">
          ${nc.ordered.map(o => `<span class="pg-nc-chip"><b>#${o.seq}</b>${avatarHtml(o.id, 30)} ${esc(playerById(o.id).name)}</span>`).join('') || '<span style="color:var(--ap-muted);">等待第一位勇士出手…</span>'}
        </div>
        <div class="pg-actions">
          <button type="button" class="ap-btn" data-pg="nc-ready">↺ 取消本局重來</button>
        </div>
      `;
    } else if (nc.phase === 'clash' && nc.clashPair) {
      const { a, b, diffMs } = nc.clashPair;
      heroHtml = `
        <div class="pg-kicker" style="color:#ff6b6b;">💥 CLASH DETECTED · 強碰警報！</div>
        <h2 style="color:#ff8080;">抓到了！兩人幾乎同時出手！</h2>
        <div class="pg-clash-vs">
          <div class="pg-clash-person">${avatarHtml(a, 84)}<strong>${esc(playerById(a).name)}</strong></div>
          <div class="pg-clash-bolt">⚡<small>相差 ${diffMs}ms</small></div>
          <div class="pg-clash-person">${avatarHtml(b, 84)}<strong>${esc(playerById(b).name)}</strong></div>
        </div>
        <p>兩位強碰玩家各罰喝一杯！準備好就馬上開下一局！</p>
        <div class="pg-actions">
          <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="nc-start">⚡ 馬上再來一局！</button>
          <button type="button" class="ap-btn" data-pg="nc-ready">調整靈敏度</button>
        </div>
      `;
    } else if (nc.phase === 'lastone' && nc.lastOneId) {
      heroHtml = `
        <div class="pg-kicker" style="color:var(--ap-gold);">🐢 LAST ONE STANDING · 慢半拍！</div>
        <h2>全場 ${total - 1} 人完美避開強碰！</h2>
        <div style="margin:14px auto;">${avatarHtml(nc.lastOneId, 96)}</div>
        <h3 style="margin:6px 0;font-size:28px;color:var(--ap-gold);">${esc(playerById(nc.lastOneId).name)} 是最後一位未出手！</h3>
        <p>慢半拍罰喝一杯！</p>
        <div class="pg-actions">
          <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="nc-start">⚡ 馬上再來一局！</button>
          <button type="button" class="ap-btn" data-pg="nc-ready">調整靈敏度</button>
        </div>
      `;
    } else {
      heroHtml = `
        <div class="pg-kicker" style="color:#6ee7b7;">🎉 PERFECT SYNC</div>
        <h2>全員默契滿分，完美通關！</h2>
        <div class="pg-actions">
          <button type="button" class="ap-btn ap-btn-primary pg-big-btn" data-pg="nc-start">⚡ 再挑戰一局！</button>
        </div>
      `;
    }

    return `
      <div class="pg-wrap">
        <div class="pg-topbar">
          <button type="button" class="back-pill" data-pg="back-hub">← 返回續攤大廳</button>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="nav-pill">⚡ 數位眼色 Game</span>
            <button type="button" class="ap-btn" data-pg="qr">📱 連線 QR</button>
          </div>
        </div>
        <div class="pg-panel pg-center ${nc.phase === 'clash' ? 'is-clash-bg' : ''}">
          ${heroHtml}
        </div>
      </div>
    `;
  }

  function render() {
    if (!mountEl) return;
    if (activeMode === 'hub') mountEl.innerHTML = renderHub();
    else if (activeMode === 'undercover') mountEl.innerHTML = renderUndercover();
    else if (activeMode === 'nunchi') mountEl.innerHTML = renderNunchi();
  }

  mountEl?.addEventListener('click', (e) => {
    const el = e.target.closest('[data-pg]');
    if (!el || el.disabled) return;
    const act = el.dataset.pg;
    if (!act) return;

    if (act === 'qr') { openLiveQrModal?.(); return; }
    if (act === 'back-hub') {
      cleanupSubs();
      activeMode = 'hub';
      pushPartyToCloud();
      render();
      return;
    }
    if (act === 'open-uc') {
      activeMode = 'undercover';
      uc.phase = 'setup';
      pushPartyToCloud();
      render();
      return;
    }
    if (act === 'open-nc') {
      activeMode = 'nunchi';
      resetNunchiReady();
      return;
    }

    // Undercover actions
    if (act.startsWith('uc-spy-')) {
      uc.spyCount = Number(act.slice(7));
      render();
      return;
    }
    if (act.startsWith('uc-blank-')) {
      uc.blankCount = Number(act.slice(9));
      render();
      return;
    }
    if (act === 'uc-start') {
      const civ = document.getElementById('ucCustomCiv')?.value || '';
      const spy = document.getElementById('ucCustomSpy')?.value || '';
      startUndercoverRound(civ, spy);
      return;
    }
    if (act === 'uc-vote') { openUndercoverVoting(); return; }
    if (act === 'uc-back-speak') {
      uc.phase = 'speaking';
      pushPartyToCloud();
      render();
      return;
    }
    if (act === 'uc-tally') { tallyUndercoverVotes(null); return; }
    if (act.startsWith('uc-kick-')) {
      const pid = act.slice(8);
      if (confirm(`確定手動淘汰 ${playerById(pid).name}？`)) tallyUndercoverVotes(pid);
      return;
    }
    if (act === 'uc-continue') {
      uc.phase = 'speaking';
      pushPartyToCloud();
      render();
      return;
    }
    if (act === 'uc-reset') {
      cleanupSubs();
      uc.phase = 'setup';
      pushPartyToCloud();
      render();
      return;
    }

    // Nunchi actions
    if (act.startsWith('nc-win-')) {
      nc.clashWindowMs = Number(act.slice(7));
      render();
      return;
    }
    if (act === 'nc-ready') { resetNunchiReady(); return; }
    if (act === 'nc-start') { startNunchiLive(); return; }
  });

  return {
    open() {
      render();
    },
    close() {
      cleanupSubs();
    }
  };
}
