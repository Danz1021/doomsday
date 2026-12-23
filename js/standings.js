import { GAMES } from './games-data.js';
import { getAvatarSrc } from './players-ui.js';
import { SFX } from './sfx-voice.js';

const key = 'doomsday_standings_v1';
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const pad = n => String(n).padStart(2,'0');
const titles = ['', '年度總冠軍', '亞軍', '季軍'];

function punished(game, result, id, rank) {
  switch (game) {
    case '01': return result.caseReport?.penalty?.completed?.includes(id);
    case '02': return result.clownReport?.penalty === 'done' && result.clownReport.loserPlayerIds?.includes(id);
    case '03': return result.puzzleReport?.penalty === 'done' && rank >= 4;
    case '04': return result.memoryReport?.penalty === 'done' && (rank === 2 || result.memoryReport.winner === -1);
    case '05': return result.snowReport?.penalty === 'done' && result.snowReport.pairs?.some(p => p.id === id || p.followers?.includes(id));
    case '06': return result.arenaReport?.penalty === 'done' && result.arenaReport.pairs?.some(pair => pair[1] === id);
  }
}

// Only count the most recent committed result for each game. A replacement
// roster or a re-played round must not inherit an old tie decision.
export function standings(players, results) {
  const rows = players.map(player => {
    const games = GAMES.map(({id}) => {
      const result = results[id];
      const r = result?.playerResults?.[player.id];
      if (!r || r.role === 'rest') return { points:0, role:'rest' };
      if (!Number.isFinite(r.points)) throw Error('積分資料缺漏');
      return {...r, punished:punished(id,result,player.id,r.rank)};
    });
    return {player, games, total:games.reduce((n,g)=>n+g.points,0),
      wins:games.filter(g=>g.rank === 1).length};
  });
  const ranked = rows.filter(r=>r.games.some(g=>g.role !== 'rest'))
    .sort((a,b)=>b.total-a.total || b.wins-a.wins);
  const groups = [];
  for (const row of ranked) {
    const last = groups.at(-1);
    if (last && last[0].total === row.total && last[0].wins === row.wins) last.push(row);
    else groups.push([row]);
  }
  const signature = JSON.stringify([GAMES.map(g=>results[g.id]?.committedAt),
    rows.map(r=>[r.player.id,r.games.map(g=>[g.role,g.points,g.rank])])]);
  return {groups,signature,rest:rows.filter(r=>r.games.every(g=>g.role === 'rest'))};
}

function portrait(p) {
  const src = getAvatarSrc(p);
  return src ? `<img class="lb-face" alt="" src="${esc(src)}">` :
    `<span class="lb-face">${esc(p.name.slice(0,1))}</span>`;
}

const crown = '<svg class="lb-crown" viewBox="0 0 60 40" aria-hidden="true"><path fill="currentColor" d="M6 10l14 9L30 4l10 15 14-9-5 21H11zm6 24h36v3H12z"/><g fill="currentColor"><circle cx="5" cy="8" r="3"/><circle cx="30" cy="4" r="3"/><circle cx="55" cy="8" r="3"/></g></svg>';

export function openStandings({players,gameState}, toast) {
  if (GAMES.some(g=>!gameState.results?.[g.id]?.playerResults))
    return toast('缺少正式結算資料，請先核對六關成績');
  let board;
  try { board = standings(players, gameState.results); }
  catch { return toast('結算資料不完整，請先核對個人積分'); }
  const {groups,signature,rest} = board;
  if (!groups.length) return toast('沒有可排名的參賽紀錄');
  const ties = groups.filter(g=>g.length>1);
  let step = 0, orders = [], draft, detail, muted = false, warning = '';
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.signature === signature && ties.every((group,i)=>{
      const ids = saved.orders[i];
      return Array.isArray(ids) && ids.length === group.length && group.every(r=>ids.includes(r.player.id));
    })) {
      orders = saved.orders || [];
      step = Number.isInteger(saved.step) ? Math.max(0,Math.min(saved.step,3)) : 0;
    }
  } catch { /* Standalone projection still works without local storage. */ }
  const count = groups.flat().length;
  const top = Math.min(3,count);
  step = Math.min(step, top);
  function save() {
    try { localStorage.setItem(key,JSON.stringify({signature,orders,step})); }
    catch { warning = '無法保存揭曉進度，請勿關閉'; }
  }
  function startTie() {
    draft = ties.map(()=>[]);
  }
  if (ties.length && !orders.length) startTie();
  const dialog = document.createElement('dialog');
  dialog.className = 'lb';
  dialog.setAttribute('aria-label','最終個人總排行榜');
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.addEventListener('cancel',e=>{
    if (detail || (draft && orders.length)) { e.preventDefault(); detail = draft = null; render(); }
  });
  dialog.addEventListener('error', e=>{
    if (e.target.tagName === 'IMG') {
      const fallback = document.createElement('span');
      fallback.className = 'lb-face';
      fallback.textContent = '✦';
      e.target.replaceWith(fallback);
    }
  },true);
  const btn = (action,text,style='',disabled=false) =>
    `<button type="button" data-lb="${action}" class="${style}" ${disabled?'disabled':''}>${text}</button>`;
  function tieScreen() {
    return `<div class="lb-ties"><p>總分與第一名次數皆相同。請在現場加賽，再依名次從第一位開始點選。加賽不改積分。</p>
      ${ties.map((group,i)=>`<section><strong>加賽 ${pad(i+1)}　·　已選 ${draft[i].length} / ${group.length}</strong>
        <div>${group.map(({player:p},j)=>{
          const pos = draft[i].indexOf(p.id);
          return btn('pick-'+i+'-'+j, portrait(p)+esc(p.name)+(pos<0?'':'　#'+(pos+1)),pos<0?'':'lb-chosen');
        }).join('')}</div>${btn('undo-'+i,'撤回上一步','',!draft[i].length)}</section>`).join('')}</div>`;
  }
  function personal({player,games,total,wins,rank}) {
    const parasites = games.filter(g=>g.role==='parasite');
    const success = parasites.filter(g=>g.rank===1).length;
    return `<article class="lb-detail">
      <div>${portrait(player)}<h2>${esc(player.name)}</h2><b>#${rank}　${total} 分</b></div>
      <p>親自參賽 ${games.filter(g=>g.role==='play').length} 次　·　第一名 ${wins} 次　·　受罰 ${games.filter(g=>g.punished).length} 次</p>
      ${games.map((g,i)=>`<section><span><small>${GAMES[i].id}　</small>${GAMES[i].name}</span>
        <span>${g.role==='rest'?'休息':g.role==='parasite'?'寄生 '+esc(players.find(p=>p.id===g.hostId)?.name || '未綁定'):'親自參賽'}${g.punished?' · 受罰':''}</span>
        <span>${g.rank?'第 '+g.rank+' 名':'—'}</span><b>${g.points} 分</b></section>`).join('')}
      ${parasites.length?`<p>寄生成功 ${success} 次 · 失敗 ${parasites.length-success} 次（以宿主取得第一名計）</p>`:''}
    </article>`;
  }
  function ranking(rows) {
    const podium = [2,1,3].filter(n=>n<=top).map(n=>{
      const {player,total} = rows[n-1];
      const hidden = n <= top-step;
      return btn('row-'+n,`
        <span class="lb-medal">${n===1?crown:''}${hidden?'<span class="lb-face">?</span>':portrait(player)}</span>
        <span class="lb-ribbon">${titles[n]}</span>
        <strong>${hidden?'待揭曉':esc(player.name)}</strong>
        <b>${hidden?'—':total}<small> 分</small></b>`,
        'lb-place lb-p'+n+(hidden?' lb-secret':n===top-step+1?' lb-new':''),step<top);
    }).join('');
    return `<div class="lb-podium">${podium}</div>
      <div class="lb-list">${rows.slice(3).map(({player:p,rank,total,wins})=>btn('row-'+rank,
        `<i>${pad(rank)}</i>${portrait(p)}<strong>${esc(p.name)}</strong><small>第一名 × ${wins}</small><b>${total}<small> 分</small></b>`,'lb-row',step<top)).join('')}</div>
      ${rest.length?`<p>未參賽　${rest.map(r=>esc(r.player.name)).join('、')}</p>`:''}`;
  }
  function sorted() {
    return groups.flatMap(group=>group.length===1?group:
      orders[ties.indexOf(group)].map(id=>group.find(r=>r.player.id===id)))
      .map((r,i)=>({...r,rank:i+1}));
  }
  function render() {
    const title = draft?'加賽裁決':detail?'個人戰績':'總排行榜';
    let actions, hint = '總分優先 · 同分比第一名次數 · 再同分加賽';
    if (draft) actions = (orders.length?btn('cancel','取消'):'')+
      btn('confirm','確認加賽順序','lb-go',ties.some((g,i)=>draft[i].length!==g.length));
    else if (detail) actions = btn('back','返回總排行榜','lb-go');
    else {
      actions = (ties.length?btn('edit','重排加賽'):'')+
        (step?btn('prev','上一步'):'')+
        (step<top?btn('next','揭曉'+titles[top-step]+'　→','lb-go'):btn('reset','重新揭曉'));
      if (step===top) hint = '點選任一成員，查看六關積分明細';
    }
    dialog.innerHTML = `<div class="lb-shell">
      <header>${btn('exit','‹　大廳')}<div><small>2026　/　FINAL STANDINGS</small><h1>${title}</h1></div>
      ${btn('mute',muted?'音效關':'音效開')}</header>
      <main>${draft?tieScreen():detail?personal(detail):ranking(sorted())}</main>
      <footer><span aria-live="polite">${warning||hint}</span><div>${actions}</div></footer></div>`;
    dialog.scrollTop=0;
  }
  let last = -Infinity;
  dialog.onclick = e=>{
    const action = e.target.closest('button')?.dataset.lb;
    if (!action) return;
    const [cmd,i,j] = action.split('-');
    const now = performance.now();
    if (cmd==='next' && now-last<420) return;
    if (cmd==='next') {
      last = now;
      step++;
      if (!muted) SFX.victory();
      save();
    }
    if (cmd==='exit') return dialog.close();
    if (cmd==='mute') muted = !muted;
    if (cmd==='pick') {
      const id = ties[i][j].player.id;
      if (!draft[i].includes(id)) draft[i].push(id);
    }
    if (cmd==='undo') draft[i].pop();
    if (cmd==='confirm') { orders=draft; draft=null; step=0; save(); }
    if (cmd==='edit') startTie();
    if (cmd==='cancel') draft=null;
    if (cmd==='row') detail=sorted()[i-1];
    if (cmd==='back') detail=null;
    if (cmd==='prev') { step--; save(); }
    if (cmd==='reset') { step=0; save(); }
    const scroll = dialog.scrollTop;
    render();
    if (['pick','undo','mute'].includes(cmd)) dialog.scrollTop = scroll;
  };
  render();
  dialog.showModal();
}
