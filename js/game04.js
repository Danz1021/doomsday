import { codes, bonusCodes, demo, original, escapeHTML as esc, photo, loadAlbum, manage, ordered } from './album04.js';
import { SFX } from './sfx-voice.js';
import { renderSceneToCanvas } from './three-stage.js';
import { getAvatarSrc } from './players-ui.js';
import {
  publishGame04State,
  clearGame04Submissions,
  subscribeGame04Submissions
} from './live-sync.js';

const MAIN_COUNT = codes.length; // 15
const OT_SECONDS = 30;
const OT_WINS_NEEDED = 2;

let timer, otTimer, cancelGo, speaking, active, unsub04;
const two = n => String(n).padStart(2, '0');
const clock = sec => two(Math.floor(sec / 60)) + ':' + two(sec % 60);
const btn = (a, text, disabled = false, style = '') =>
  `<button type="button" data-m4="${a}" class="${style}" ${disabled ? 'disabled' : ''}>${text}</button>`;
const gold = (a, label, disabled = false) => btn(a, label, disabled, 'm4-gold');
const tag = t => `<div class="m4-tag">${t}</div>`;
const valid = row => Array.isArray(row) && row.length === MAIN_COUNT && new Set(row).size === MAIN_COUNT && row.every(id => codes.includes(id));
const remaining = m => m.until ? Math.max(0, Math.ceil((m.until - Date.now()) / 1000)) : m.seconds;
const otRemaining = ot => ot.timerUntil ? Math.max(0, Math.ceil((ot.timerUntil - Date.now()) / 1000)) : ot.timerSec;

function shuffleBonus() {
  const a = [...bonusCodes];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function otCode(ot) {
  const deck = Array.isArray(ot?.order) && ot.order.length === bonusCodes.length ? ot.order : bonusCodes;
  return deck[Math.min(ot?.idx || 0, deck.length - 1)];
}

function createOt() {
  return {
    active: false,
    mode: 'tie', // 'tie' | 'revenge'
    order: shuffleBonus(), // randomized X1..X5 order without replacement
    idx: 0, // 0..4
    wins: [0, 0],
    history: [], // [{ code, slot, gaps:[a,b], point: 0|1|null }]
    timerSec: OT_SECONDS,
    timerUntil: null,
    gaps: [null, null],
    step: 'pick', // 'pick' | 'reveal'
    decision: null // null | 0 | 1 | -1
  };
}

export function initMemory(s) {
  if (s.memory && s.memory.ot && (!s.memory.key || s.memory.key.length === MAIN_COUNT)) return;
  s.memory = {
    phase: 'clock',
    seconds: 300,
    until: null,
    answers: [[], []],
    team: 0,
    swap: null,
    index: 0,
    step: 0,
    revealed: 0,
    ot: createOt(),
    penalty: null,
    muted: false,
    version: null
  };
  s.teams.forEach(t => { t.rawScore = 0; });
}

export function scores(m, n = m.revealed) {
  if (!m?.key) return [0, 0];
  return m.answers.map(list => list.slice(0, n).reduce((v, id, i) => v + Number(id === m.key[i]), 0));
}

function otWinner(m) {
  const ot = m?.ot;
  if (!ot?.active) return null;
  if (ot.wins[0] >= OT_WINS_NEEDED) return 0;
  if (ot.wins[1] >= OT_WINS_NEEDED) return 1;
  if (ot.history.length >= bonusCodes.length) {
    if (ot.wins[0] > ot.wins[1]) return 0;
    if (ot.wins[1] > ot.wins[0]) return 1;
    return ot.decision;
  }
  return null;
}

export function winner(m) {
  if (!m) return null;
  if (m.ot?.active) return otWinner(m);
  const [a, b] = scores(m);
  return a === b ? -1 : (a > b ? 0 : 1);
}

export function memoryReady(s) {
  const m = s.memory;
  if (!m || m.phase !== 'result' || m.revealed !== MAIN_COUNT || !m.answers.every(valid) || !valid(m.key) || !['skip', 'done'].includes(m.penalty)) {
    return false;
  }
  const [a, b] = scores(m);
  if (a === b || m.ot?.active) {
    return [-1, 0, 1].includes(otWinner(m));
  }
  return true;
}

export function memoryReport(s) {
  const m = s.memory;
  return {
    version: m.version,
    answers: m.answers,
    key: m.key,
    totals: scores(m),
    winner: winner(m),
    penalty: m.penalty,
    bonus: m.ot?.active ? {
      mode: m.ot.mode,
      wins: [...m.ot.wins],
      history: structuredClone(m.ot.history),
      decision: m.ot.decision
    } : null
  };
}

function silence() {
  if (speaking) { window.speechSynthesis?.cancel(); speaking = null; }
}

export function stopMemory() {
  active = null;
  clearInterval(timer);
  clearInterval(otTimer);
  cancelGo?.();
  cancelGo = null;
  unsub04?.();
  unsub04 = null;
  silence();
}

export function pauseMemory(s) {
  const m = s.memory;
  if (m?.until) { m.seconds = remaining(m); m.until = null; }
  if (m?.ot?.timerUntil) { m.ot.timerSec = otRemaining(m.ot); m.ot.timerUntil = null; }
  stopMemory();
}

function scoreboard(s, n) {
  const totals = scores(s.memory, n);
  return `<div class="m4-score">${s.teams.map((t, i) => `<div><span>${esc(t.name)}</span><b>${totals[i]} <small>/ ${MAIN_COUNT}</small></b></div>`).join('')}</div>`;
}

function albumPanel(m, card, labelText) {
  return `<figure class="m4-print">${photo(card)}<figcaption><b>${esc(card.id)}</b>　${esc(labelText)}<span>✦</span></figcaption></figure>`;
}

const gapLabel = (m, n) => (m.key && n >= 1 && n < m.key.length) ? `${m.key[n - 1]} 與 ${m.key[n]}` : '—';

function controls(m, hasAudio = false) {
  return `<div class="m4-tools">${btn('mute', m.muted ? '旁白已關閉' : '♪ 旁白開啟') +
    (hasAudio && !m.muted ? btn('replay', '↻ 重播') + btn('stop', '停止') : '')}</div>`;
}

function bonusSlotFor(albumCards, mainKey, bonusId) {
  const mainCards = mainKey.map(id => albumCards.find(c => c.id === id)).filter(Boolean);
  const bCard = albumCards.find(c => c.id === bonusId);
  if (!bCard) return 1;
  const combined = ordered([...mainCards, bCard]);
  return combined.findIndex(c => c.id === bonusId);
}

function draw(s, players, album, liveSubs = {}, hasRoom = false) {
  const { cards } = album, m = s.memory, teams = s.teams;
  const title = tag('GAME 04　 /　 ' + demo(cards));
  const name = i => esc(teams[i]?.name || `隊伍 ${i + 1}`);
  const get = id => cards.find(c => c.id === id);

  if (m.phase === 'clock') {
    const sec = remaining(m);
    return `<div class="m4-clock">
      <div>${title}<h2>那些年，我們一起<br>幹過的蠢事</h2>
        <p>兩隊各拿一套 <strong>15 張</strong>相同照片。聽到 GO 再翻開，由最早排到最近！可在自己區域偷聽對手，嚴禁用手機查答案。</p>
        <canvas id="geHero3dCanvas" data-stage-three-id="04" aria-hidden="true"></canvas>
      </div>
      <div class="m4-dial">${tag('SORTING TIME　 /　 15 FRAMES')}
      <output id="m4-time">${clock(sec)}</output><strong>${m.until ? '排序中 · 可自由換位' : !m.started ? '照片扣放 · 準備開賽' : '已暫停'}</strong>
      ${m.until ? gold('pause', '暫停計時') : gold('start', !m.started ? '3 · 2 · 1　GO!' : '繼續計時')}
      <div class="m4-row">${btn('reset', '重新計時', !m.started)}${btn('finish', '提前結束', !m.started)}</div>
      ${controls(m)}</div></div>`;
  }

  if (m.phase === 'enter') {
    const row = m.answers[m.team], complete = m.answers.every(valid);
    const mainSubs = liveSubs?.main || {};
    const subCount = [0, 1].filter(i => valid(mainSubs[`team_${i}`]?.order)).length;
    const liveBar = hasRoom ? `
      <div class="m4-live-bar">
        <span>📱 隊長手機交卷：${[0, 1].map(i => {
          const sub = mainSubs[`team_${i}`];
          const ok = valid(sub?.order);
          return `<b>${name(i)} ${ok ? `✅ 已交卷${sub.byName ? `（${esc(sub.byName)}）` : ''}` : '⏳ 等待中'}</b>`;
        }).join(' · ')}</span>
        <div class="m4-live-btns">
          ${btn('applySub', `⚡ 套用手機交卷（${subCount}/2 隊）`, subCount === 0, 'm4-auto-btn')}
          ${btn('qr', '📱 連線 QR')}
        </div>
      </div>
    ` : '';
    return `${title}<h2>登記兩隊的 15 張時間線</h2>
      <p>桌面照片保持原位。由兩隊隊長用手機送出 15 張排序，或由主持人依序點選代碼（點兩個已填格子可交換）。</p>
      ${liveBar}
      ${m.answers.map((list, i) => `<div class="m4-answer ${i === m.team ? 'current' : ''}">
        ${btn('team' + i, `${name(i)}　${list.length} / ${MAIN_COUNT}`, false, 'team')}
        <div class="m4-slots m4-slots-15">${codes.map((_, j) => btn('slot' + i + '-' + j, `<small>${two(j + 1)}</small>${list[j] || '·'}`, false, i === m.team && m.swap === j ? 'chosen' : '')).join('')}</div></div>`).join('')}
      <div class="m4-pad m4-pad-15">${codes.map(id => btn('add' + id, id, row.includes(id))).join('')}</div>
      <div class="m4-row">${btn('undo', '撤回一張', !row.length)}${btn('clear', '清空本隊', !row.length)}
      ${row.length === MAIN_COUNT && !complete ? gold('team' + (1 - m.team), '換下一隊') : gold('lock', '鎖定兩隊答案 → 揭曉', !complete)}</div>${controls(m, true)}`;
  }

  if (m.phase === 'reveal') {
    const c = get(m.key[m.index]), shown = m.step >= 1, scored = m.step === 2;
    const comparison = m.answers.map((row, i) => {
      const id = row[m.index], right = c.id === id;
      return `<div class="${right ? 'right' : 'miss'}">${name(i)}　${id}　${right ? '✓ +1' : '× +0'}</div>`;
    }).join('');
    return `<div class="m4-strip m4-strip-15">${m.key.map((id, j) => btn('jump' + j, j < m.revealed || j === m.index ? id : two(j + 1), j >= m.revealed && j !== m.index, j === m.index ? 'chosen' : '')).join('')}</div>
      <div class="m4-frame">${albumPanel(m, c, `FRAME ${two(m.index + 1)} / ${MAIN_COUNT}`)}<article>${tag(`${demo(cards)}　 /　 第 ${two(m.index + 1)} / ${MAIN_COUNT} 格`)}
      <h2>${shown ? c.date.replaceAll('-', ' . ') : '還記得這一天嗎？'}</h2>
      <p class="m4-story-title">${shown ? esc(c.story) : '先聊聊照片裡的回憶，再揭曉拍攝日期與名稱。'}</p>
      ${scored ? `<div class="m4-comparison">${comparison}</div>` : ''}
      ${scoreboard(s, m.index + Number(scored))}
      ${gold('next', ['揭曉日期與回憶', '公布本格得分', m.index === MAIN_COUNT - 1 ? '查看正賽結果' : '下一段回憶 →'][m.step])}
      <div class="m4-row">${btn('back', m.index === 0 && !shown ? '更正輸入' : '← 上一步') + controls(m, shown)}</div></article></div>`;
  }

  if (m.phase === 'bonus') {
    const ot = m.ot;
    const bId = otCode(ot);
    const c = get(bId);
    const slot = bonusSlotFor(cards, m.key, bId);
    const shown = ot.step === 'reveal';
    const sec = otRemaining(ot);
    const otWin = otWinner(m);
    const modeTag = ot.mode === 'revenge' ? 'REVENGE OVERTIME · 復仇三戰兩勝' : 'OVERTIME BO3 · 平手三戰兩勝';
    const lastHist = ot.history[ot.idx];

    const picks = teams.map((t, i) => `<div class="m4-bonusrow"><strong>${name(i)}（已選：${ot.gaps[i] ? gapLabel(m, ot.gaps[i]) : '未選'}）</strong>
      <div class="m4-gaps m4-gaps-14">${m.key.slice(0, MAIN_COUNT - 1).map((id, k) =>
        btn('gap' + i + '-' + (k + 1), `${id}｜${m.key[k + 1]}`, shown, ot.gaps[i] === k + 1 ? 'chosen' : '')
      ).join('')}</div></div>`).join('');

    let verdictHtml = '';
    if (shown && lastHist) {
      const pointMsg = lastHist.point === 0
        ? `🎉 ${name(0)} 獨自答對，搶下 1 勝！`
        : (lastHist.point === 1
          ? `🎉 ${name(1)} 獨自答對，搶下 1 勝！`
          : '⚖️ 兩隊同對或同錯，本題不計勝場！');
      verdictHtml = `
        <div class="m4-comparison">
          ${teams.map((t, i) => {
            const ok = ot.gaps[i] === slot;
            return `<div class="${ok ? 'right' : 'miss'}">${name(i)}　${gapLabel(m, ot.gaps[i])}　${ok ? '✓ 答對' : '× 答錯'}</div>`;
          }).join('')}
        </div>
        <p class="m4-ot-verdict">${pointMsg}</p>
      `;
    }

    let ctaHtml = '';
    if (!shown) {
      ctaHtml = gold('showX', '揭曉本題插入位置', ot.gaps.includes(null));
    } else if (otWin !== null) {
      ctaHtml = gold('toResult', otWin === -1 ? '確認平手 · 查看結算' : `🏆 ${name(otWin)} 延長賽獲勝 · 查看結算`);
    } else if (ot.idx < bonusCodes.length - 1) {
      ctaHtml = gold('nextOT', `進入延長賽第 ${ot.idx + 2} 題 →`);
    } else {
      ctaHtml = `<p>5 題延長賽皆已出完且勝場相同，請主持人裁決：</p>
        <div class="m4-row">${gold('otWin0', name(0) + ' 勝') + gold('otWin1', name(1) + ' 勝') + btn('otTie', '平手')}</div>`;
    }

    const bonusSubs = liveSubs?.[`bonus_${ot.idx}`] || {};
    const bonusSubCount = [0, 1].filter(i => Number.isInteger(bonusSubs[`team_${i}`]?.gap)).length;
    const bonusLiveBar = (hasRoom && !shown) ? `
      <div class="m4-live-bar">
        <span>📱 隊長秘密選位：${[0, 1].map(i => {
          const ok = Number.isInteger(bonusSubs[`team_${i}`]?.gap);
          return `<b>${name(i)} ${ok ? '✅ 已鎖定' : '⏳ 思考中'}</b>`;
        }).join(' · ')}</span>
        <div class="m4-live-btns">
          ${btn('applyBonusSub', `⚡ 套用手機選位（${bonusSubCount}/2 隊）`, bonusSubCount === 0, 'm4-auto-btn')}
        </div>
      </div>
    ` : '';

    return `
      <div class="m4-ot-bar">
        <span>${name(0)} <b>${ot.wins[0]}</b> 勝</span>
        <span class="m4-ot-mid">三戰兩勝（先拿 2 勝）· 第 ${ot.idx + 1} / ${bonusCodes.length} 題</span>
        <span>${name(1)} <b>${ot.wins[1]}</b> 勝</span>
      </div>
      ${bonusLiveBar}
      <div class="m4-frame extra ${shown ? 'judged' : 'picking'}">
        <div>
          ${albumPanel(m, c, `OVERTIME #${ot.idx + 1}`)}
          ${!shown ? `
            <div class="m4-ot-timer">
              <output id="m4-ot-clock">${two(sec)} 秒</output>
              <div class="m4-row">
                ${ot.timerUntil ? btn('otPause', '⏸ 暫停') : gold('otStart', sec < OT_SECONDS && sec > 0 ? '▶ 繼續' : '▶ 30 秒倒數')}
                ${btn('otReset', '↺ 30s')}
              </div>
            </div>
          ` : ''}
        </div>
        <article>
          ${tag(modeTag)}
          <h2>${shown ? `插在 ${gapLabel(m, slot)} 之間` : '這張照片該放在哪裡？'}</h2>
          <p>${shown ? `${c.date.replaceAll('-', ' . ')}　${esc(c.story)}` : '兩隊限時 30 秒討論並同時亮出相鄰兩個照片代碼。僅一隊答對得 1 勝，同對／同錯不計勝場。'}</p>
          ${shown ? verdictHtml : picks}
          ${ctaHtml}
          <div class="m4-row">${btn('otBack', shown ? '更正本題答案' : (ot.idx > 0 ? '回上一題' : '返回')) + controls(m, true)}</div>
        </article>
      </div>`;
  }

  // Phase: result
  const win = winner(m), tie = win === -1;
  const regScores = scores(m);
  const canRevenge = !m.ot?.active && regScores[0] !== regScores[1];
  const losers = players.filter(p => teams.some((team, i) => i !== win && team.memberIds.includes(s.roles[p.id] === 'parasite' ? s.parasiteHosts[p.id] : p.id)));
  const headline = tie
    ? '雙方平手'
    : (m.ot?.active
      ? `${name(win)} ${m.ot.mode === 'revenge' ? '復仇延長賽' : '延長賽'}獲勝！（${m.ot.wins[0]} : ${m.ot.wins[1]}）`
      : `${name(win)} 獲勝！`);

  return `<div class="m4-end">${tag('ALBUM COMPLETE　 /　 ' + demo(cards))}
    <h2>${headline}</h2>
    ${scoreboard(s, MAIN_COUNT)}
    <p>正賽滿分 ${MAIN_COUNT} 格 · ${tie ? '雙方各得 +6 積分' : '勝隊 +10 積分，敗隊 +3 積分'}。延長賽不更動正賽格數。</p>
    <h3>受罰名單 · 現場決定內容</h3>
    <div class="m4-people">${losers.map(p => `<div><img src="${esc(getAvatarSrc(p))}" alt="">${esc(p.name)}</div>`).join('')}</div>
    ${canRevenge ? `<div class="m4-revenge-box"><p>不服輸？落敗隊伍完成原定懲罰後，可向勝隊發起三戰兩勝復仇戰！</p>${btn('revenge', '🔥 落敗隊完成懲罰・發起復仇延長賽！')}</div>` : ''}
    <div class="m4-row">${btn('back', '返回核對') + btn('skip', '跳過處罰') + gold('done', '已完成處罰 · 查看積分')}</div>
    ${controls(m, true)}</div>`;
}

export function memoryView() {
  return '<div class="m4">正在載入相簿…</div><div id="m4Ready" class="ge-ready-overlay"><div class="ge-ready-num"></div></div>';
}

export async function bindMemory(root, s, { players, roomId, openQr, voice, save, finish, toast }) {
  if (s.step === 1) {
    const bar = root.querySelector('.stage-cta-bar');
    bar.insertAdjacentHTML('afterbegin', btn('manage', '▣ 回憶管理', false, 'stage-ghost-btn'));
    bar.firstElementChild.onclick = () => manage(voice, toast).catch(() => toast('無法開啟相簿'));
    return;
  }
  initMemory(s);
  const box = root.querySelector('.m4'), m = s.memory;
  active = box;
  let liveSubs = {};
  const live = () => active === box && box.isConnected;
  let album;
  try { album = await loadAlbum(); } catch { box.textContent = '無法載入相簿，請返回第一步檢查。'; return; }
  if (!live()) return;
  if (m.version && m.version !== album.version) {
    box.textContent = '相簿已變更，請回到分隊頁重新開始。';
    return;
  }
  const mainOrdered = ordered(album.cards.filter(c => !c.bonus)).map(c => c.id);
  m.version = album.version;
  m.key = mainOrdered;

  function syncGame04Cloud() {
    if (!roomId) return;
    const status = m.phase === 'clock'
      ? 'clock'
      : m.phase === 'enter'
        ? 'enter'
        : m.phase === 'bonus'
          ? 'bonus'
          : 'locked';
    publishGame04State(roomId, {
      status,
      teams: s.teams.map(t => ({ id: t.id, name: t.name, color: t.color, memberIds: [...t.memberIds] })),
      codes: [...codes],
      bonus: m.phase === 'bonus' ? {
        otIdx: m.ot.idx,
        code: otCode(m.ot),
        step: m.ot.step,
        key: [...m.key]
      } : null
    });
  }

  unsub04?.();
  if (roomId) {
    unsub04 = subscribeGame04Submissions(roomId, (data) => {
      liveSubs = data || {};
      if (live() && (m.phase === 'enter' || (m.phase === 'bonus' && m.ot.step === 'pick'))) {
        box.innerHTML = draw(s, players, album, liveSubs, Boolean(roomId));
      }
    });
  }

  function stop() { silence(); voice.stop(); }

  function play() {
    stop();
    if (m.muted) return;
    let id = null;
    if (m.phase === 'enter') id = 'intro';
    else if (m.phase === 'result') id = 'end';
    else if (m.phase === 'reveal') id = m.key[m.index];
    else if (m.phase === 'bonus') {
      id = m.ot.step === 'reveal' ? otCode(m.ot) : 'bonus';
    }
    if (!id) return;
    const card = album.cards.find(c => c.id === id);
    if (!card || original(card)) return voice.playFile('./assets/game04/' + id + '.mp3', '回憶旁白');
    if (!window.speechSynthesis) return toast('裝置不支援朗讀，請看畫面文字');
    const u = new SpeechSynthesisUtterance(card.date.replace('-', '年').replace('-', '月') + '日。' + card.story);
    speaking = u; u.lang = 'zh-TW';
    u.onerror = () => { if (speaking === u) toast('無法朗讀，請看畫面文字'); };
    window.speechSynthesis.speak(u);
  }

  function refresh() {
    scores(m).forEach((v, i) => { s.teams[i].rawScore = v; });
    save();
    syncGame04Cloud();
    box.innerHTML = draw(s, players, album, liveSubs, Boolean(roomId));
    const canvas = box.querySelector('canvas');
    if (canvas) requestAnimationFrame(() => { if (canvas.isConnected) renderSceneToCanvas('04', canvas, false, 0.5); });
  }

  function phase(value, audio = true) {
    stop();
    clearInterval(otTimer);
    m.phase = value;
    refresh();
    if (audio) play();
    window.scrollTo(0, 0);
  }

  function expire() {
    clearInterval(timer); m.until = null; m.seconds = 0;
    SFX.timeUp(); phase('enter');
  }

  function tick() {
    if (!live()) return clearInterval(timer);
    const n = remaining(m);
    if (!n) return expire();
    const out = box.querySelector('#m4-time');
    if (out && out.textContent !== clock(n) && n <= 5) SFX.urgentTick();
    if (out) out.textContent = clock(n);
  }

  function run() {
    cancelGo = null;
    m.started = true; m.until = Date.now() + 1000 * m.seconds;
    refresh(); timer = setInterval(tick, 200);
  }

  function tickOt() {
    if (!live() || m.phase !== 'bonus') return clearInterval(otTimer);
    const n = otRemaining(m.ot);
    const out = box.querySelector('#m4-ot-clock');
    if (n <= 0) {
      clearInterval(otTimer);
      m.ot.timerUntil = null;
      m.ot.timerSec = 0;
      SFX.timeUp();
      refresh();
      return;
    }
    if (out && out.textContent !== `${two(n)} 秒` && n <= 5) SFX.urgentTick();
    if (out) out.textContent = `${two(n)} 秒`;
  }

  refresh();
  if (m.until) { timer = setInterval(tick, 200); tick(); }
  if (m.phase === 'bonus' && m.ot.timerUntil) { otTimer = setInterval(tickOt, 200); tickOt(); }

  box.onclick = e => {
    const b = e.target.closest('[data-m4]');
    if (!live() || !b || !box.contains(b) || b.disabled || cancelGo) return;
    const a = b.dataset.m4, row = m.answers[m.team];

    if (a === 'mute') { m.muted = !m.muted; stop(); return refresh(); }
    if (a === 'stop') return stop();
    if (a === 'replay') return play();
    if (a === 'qr') { openQr?.(); return; }
    if (a === 'applySub') {
      const mainSubs = liveSubs?.main || {};
      let applied = 0;
      [0, 1].forEach(i => {
        const ord = mainSubs[`team_${i}`]?.order;
        if (valid(ord)) {
          m.answers[i] = [...ord];
          applied++;
        }
      });
      if (!applied) return toast('目前尚未收到任何隊伍的完整 15 題交卷');
      SFX.correct();
      toast(`⚡ 已套用 ${applied} 隊的手機交卷答案！`);
      return refresh();
    }
    if (a === 'applyBonusSub') {
      const bSubs = liveSubs?.[`bonus_${m.ot.idx}`] || {};
      let applied = 0;
      [0, 1].forEach(i => {
        const g = bSubs[`team_${i}`]?.gap;
        if (Number.isInteger(g) && g >= 1 && g < MAIN_COUNT) {
          m.ot.gaps[i] = g;
          applied++;
        }
      });
      if (!applied) return toast('尚未收到隊長手機選位');
      SFX.correct();
      toast(`⚡ 已秘密帶入 ${applied} 隊的延長賽選位！`);
      return refresh();
    }

    if (m.phase === 'clock') {
      if (a === 'start') {
        if (!m.started) cancelGo = voice.countdown(root.querySelector('#m4Ready'), run);
        else run();
        return;
      }
      if (a === 'finish') { if (confirm('確定停止排序，登記兩隊 15 張答案？')) expire(); return; }
      if (a === 'reset' && !confirm('回到五分鐘重新計時？')) return;
      clearInterval(timer);
      if (a === 'reset') {
        m.started = false;
        if (roomId) clearGame04Submissions(roomId);
      }
      m.seconds = a === 'reset' ? 300 : remaining(m); m.until = null;
      if (!m.seconds) return expire();
    } else if (m.phase === 'enter') {
      if (a === 'lock') {
        if (!m.answers.every(valid) || !confirm('確認兩隊 15 張順序無誤？即將開始揭曉照片。')) return;
        m.swap = null; return phase('reveal', false);
      }
      if (a.startsWith('slot')) {
        const [i, j] = a.slice(4).split('-').map(Number);
        if (m.team !== i) m.swap = null;
        m.team = i;
        const r = m.answers[i];
        if (!r[j]) m.swap = null;
        else if (m.swap === null) m.swap = j;
        else { [r[m.swap], r[j]] = [r[j], r[m.swap]]; m.swap = null; }
      } else {
        m.swap = null;
        if (a.startsWith('team')) m.team = Number(a.slice(-1));
        if (a.startsWith('add') && !row.includes(a.slice(3))) row.push(a.slice(3));
        if (a === 'undo') row.pop();
        if (a === 'clear' && confirm('清空本隊 15 張順序？')) row.length = 0;
      }
    } else if (m.phase === 'reveal') {
      stop();
      if (a.startsWith('jump')) { m.index = Number(a.slice(4)); m.step = m.index < m.revealed ? 2 : 0; }
      if (a === 'back') {
        if (m.step) m.step--;
        else if (m.index) { m.index--; m.step = 2; }
        else if (confirm('更正輸入會清除已揭曉的成績，確定返回？')) {
          m.revealed = 0; m.ot = createOt(); return phase('enter', false);
        }
      }
      if (a === 'next') {
        if (!m.step) { m.step = 1; play(); }
        else if (m.step === 1) {
          m.step = 2; m.revealed = Math.max(m.revealed, m.index + 1);
          if (m.answers.some(r => r[m.index] === m.key[m.index])) SFX.correct(); else SFX.wrong();
        } else if (m.index < MAIN_COUNT - 1) {
          m.index++; m.step = 0; SFX.click();
        } else {
          const [x, y] = scores(m);
          if (x === y) {
            m.ot = { ...createOt(), active: true, mode: 'tie' };
            return phase('bonus', true);
          }
          return phase('result', true);
        }
      }
    } else if (m.phase === 'bonus') {
      const ot = m.ot;
      if (a === 'otStart') {
        if (ot.timerSec <= 0) ot.timerSec = OT_SECONDS;
        ot.timerUntil = Date.now() + ot.timerSec * 1000;
        refresh();
        clearInterval(otTimer);
        otTimer = setInterval(tickOt, 200);
        return;
      }
      if (a === 'otPause') {
        ot.timerSec = otRemaining(ot); ot.timerUntil = null;
        clearInterval(otTimer);
      }
      if (a === 'otReset') {
        ot.timerSec = OT_SECONDS; ot.timerUntil = null;
        clearInterval(otTimer);
      }
      if (a.startsWith('gap') && ot.step === 'pick') {
        ot.gaps[Number(a[3])] = Number(a.slice(5));
        SFX.click();
      }
      if (a === 'showX' && !ot.gaps.includes(null)) {
        clearInterval(otTimer);
        ot.timerUntil = null;
        const bId = otCode(ot);
        const slot = bonusSlotFor(album.cards, m.key, bId);
        const [ok0, ok1] = ot.gaps.map(g => g === slot);
        const point = ok0 !== ok1 ? (ok0 ? 0 : 1) : null;
        ot.history[ot.idx] = { code: bId, slot, gaps: [...ot.gaps], point };
        ot.wins = [
          ot.history.filter(h => h?.point === 0).length,
          ot.history.filter(h => h?.point === 1).length
        ];
        ot.step = 'reveal';
        if (point !== null) SFX.correct(); else SFX.tick();
        refresh();
        play();
        return;
      }
      if (a === 'nextOT') {
        ot.idx = Math.min(bonusCodes.length - 1, ot.idx + 1);
        ot.gaps = [null, null];
        ot.step = 'pick';
        ot.timerSec = OT_SECONDS;
        ot.timerUntil = null;
        SFX.click();
      }
      if (a === 'otWin0' || a === 'otWin1' || a === 'otTie') {
        ot.decision = a === 'otTie' ? -1 : Number(a.slice(-1));
        return phase('result', true);
      }
      if (a === 'toResult') {
        return phase('result', true);
      }
      if (a === 'otBack') {
        clearInterval(otTimer);
        ot.timerUntil = null;
        if (ot.step === 'reveal') {
          ot.history.length = ot.idx;
          ot.wins = [
            ot.history.filter(h => h?.point === 0).length,
            ot.history.filter(h => h?.point === 1).length
          ];
          ot.step = 'pick';
        } else if (ot.idx > 0) {
          ot.idx--;
          const prev = ot.history[ot.idx];
          ot.gaps = prev ? [...prev.gaps] : [null, null];
          ot.step = 'reveal';
        } else if (ot.mode === 'revenge') {
          m.ot = createOt();
          return phase('result', false);
        } else {
          m.ot = createOt();
          return phase('reveal', false);
        }
      }
    } else if (m.phase === 'result') {
      if (a === 'revenge') {
        if (!confirm('確認落敗隊伍已完成原定懲罰，並發起三戰兩勝復仇延長賽？')) return;
        m.ot = { ...createOt(), active: true, mode: 'revenge' };
        return phase('bonus', true);
      }
      if (a === 'back') {
        if (m.ot?.active) {
          m.ot.decision = null;
          return phase('bonus', false);
        }
        return phase('reveal', false);
      }
      m.penalty = a; stop(); finish(); return;
    }
    refresh();
  };
}
