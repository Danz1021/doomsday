import { flipPortrait, renderSceneToCanvas } from './three-stage.js';
import { cards } from './case-cards.js';
import { SFX } from './sfx-voice.js';
import { getAvatarSrc } from './players-ui.js';

const range = (start, count) => Array.from({length:count}, (_,i) => start+i);
const path = ['gather','intro', ...range(0,22), 'first','twist','friends',
  ...range(22,13), 'second','secret', ...range(35,3), 'final','penalty'];
const titles = ['李岳鴻身價鑑定大會','關係人物調查','最後三張'];
const labels = ['胖子身價','朋友積分','特殊人物'];
const part = i => i < 22 ? 0 : i < 35 ? 1 : 2;
const pad = n => String(n).padStart(2,'0');
const signed = n => n > 0 ? '+' + n : String(n);
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const photo = i => `./assets/case01/${i+1}.jpg`;
const btn = (action, text, disabled=false, cls='') =>
  `<button type="button" data-case="${action}" class="${cls}" ${disabled?'disabled':''}>${text}</button>`;
const intro = {
  gather: ['SEARCH COMPLETE','全員集合','請立即停手，帶著所有薑餅人回到集合點。','全員集合完畢'],
  intro: ['APPRAISAL  /  01','李岳鴻身價鑑定大會','先挑出胖子，按照片分成同款。其他薑餅人先留在自己手上。身價事先訂好，概不議價。','開始鑑定'],
  twist: ['NEW EVIDENCE','還記得第二條規則嗎？','「盡可能蒐集所有薑餅人。」我從頭到尾有說過……只能拿胖子嗎？','揭開隱藏規則'],
  friends: ['RELATIONS  /  02','自戀無罪，亂愛有罪！','請拿出所有不是胖子的薑餅人。自己或同隊 +2，敵隊 −2。阿姍 +13，玉林、熱狗各 +1。胖子不重複計分。','調查關係人物'],
  secret: ['CLASSIFIED  /  03','還有三位，身價另計。','每位只有一張。沒人找到，兩隊都不加不扣。','開啟機密檔案']
};

export function beginCase(s) {
  s.investigation = { pos:0, last:0, records:[], penalty:null };
  s.teams.forEach(t => { t.rawScore = 0; });
}

// No running increments. A correction always replaces the original award.
function award(s, i, owner) {
  const card = cards[i];
  if (card.points !== null) return { value:card.points, reason:'身價' };
  const id = card.player;
  const member = s.roles[id] === 'parasite' ? s.parasiteHosts[id] : id;
  const team = s.teams.findIndex(t => t.memberIds.includes(member));
  if (owner === -1) return {value:0,reason:'未找到'};
  if (team < 0) return {value:0,reason:'不在本場陣容'};
  return team === owner ? {value:2,reason:'自戀無罪！同隊'} : {value:-2,reason:'認賊作父！敵隊'};
}

export function tally(s, limit=38) {
  const rows = [[0,0],[0,0],[0,0]];
  s.investigation.records.slice(0,limit).forEach((r,i) => {
    if (r?.shown && (r.owner === 0 || r.owner === 1))
      rows[part(i)][r.owner] += award(s,i,r.owner).value;
  });
  return { rows, totals:[0,1].map(team => rows.reduce((n,row)=>n+row[team],0)) };
}

export function caseReady(s) {
  const c = s.investigation;
  return !!c && path[c.pos] === 'penalty' && ['done','skip'].includes(c.penalty)
    && cards.every((_,i) => c.records[i]?.shown && [-1,0,1].includes(c.records[i].owner));
}

function refresh(s) {
  const {totals} = tally(s);
  s.teams.forEach((t,i) => { t.rawScore = totals[i]; });
}

function punished(s,players) {
  const {totals} = tally(s);
  const losing = s.teams.filter((_,i)=>totals[i]===Math.min(...totals)).flatMap(t=>t.memberIds);
  return players.filter(p => s.roles[p.id] === 'play' ? losing.includes(p.id)
    : s.roles[p.id]==='parasite' && losing.includes(s.parasiteHosts[p.id]));
}

export function penaltyRecord(s,players) {
  const ids = punished(s,players).map(p=>p.id);
  return { status:s.investigation.penalty, ids, completed:s.investigation.penalty==='done'?ids:[] };
}

const badge = text => `<div class="ci-code">${text}</div>`;
const canvas = id => `<canvas id="geHero3dCanvas" data-stage-three-id="${id}" aria-hidden="true"></canvas>`;
const replay = btn('replay','↻ 重播')+btn('stop','停止旁白');
function scoreStrip(s,values) {
  return `<div class="ci-score">${s.teams.map((t,j)=>`<div><span>${esc(t.name)}</span><b>${values[j]}</b></div>`).join('')}</div>`;
}

export function searchBoard(s) {
  return `<div class="ci-search">${badge('CASE 01　 /　 搜查行動')}${canvas('01')}
    <h2>全員出動，尋找失蹤的胖子！</h2>${scoreStrip(s,[0,0])}
    ${btn('finish',s.timeUpReached?'通知集合':'提前結束並集合',false,'ci-gold')}</div>`;
}

function cardView(s,i) {
  const c=s.investigation, r=c.records[i] || {}, card=cards[i], n=part(i);
  if (n===2 && !r.open) {
    return `<div class="ci-scene">${badge('FINAL THREE　/　最高機密')}<h2>最後三張</h2>
      <div class="ci-seals">${[35,36,37].map(k=>btn(k===i?'flip':'sealed', k<i ? `<img src="${photo(k)}" alt="">${cards[k].name}` :
        `<small>NO. 0${k-34}</small><b>?</b>${k===i?'翻開人物':'尚未解封'}`, k!==i)).join('')}</div></div>`;
  }
  const result = r.shown ? award(s,i,r.owner) : null;
  const found = r.owner !== -1;
  const index=i-[0,22,35][n]+1;
  const amount = result ? signed(result.value) : '？';
  return `<div class="ci-layout">
    <article class="ci-file">
      <div class="ci-print"><img src="${photo(i)}" alt="${card.name}薑餅人"></div>
      <div class="ci-copy">
        ${badge(titles[n]+'　'+pad(index)+' / '+pad([22,13,3][n]))}
        <h2>${card.name}</h2><strong>${card.title}</strong>
        <p>${n===0&&!r.shown?'身價尚未公開。請兩隊確認持有者。':card.bio}</p>
        <div class="ci-stamp ${result?.value<0?'ci-loss':''}" aria-live="polite">
          ${result ? (result.reason+' '+amount+' 分'+(!found?' · 兩隊不計分':'')) : '尚未揭曉'}
        </div>
      </div>
    </article>
    <aside>${badge('LIVE　/　即時戰況')}${scoreStrip(s,tally(s,i+1).totals)}
      <h3>誰帶回了這張薑餅人？</h3>
      <div class="ci-choice">${[0,1,-1].map(k=>btn('pick'+k,k<0?'未找到':esc(s.teams[k].name),!!r.shown,r.owner===k?'chosen':'')).join('')}</div>
      ${r.shown?btn('edit','修正持有隊伍'):btn('reveal',n===1?'揭曉敵我及積分':'揭曉身價',r.owner==null,'ci-gold')}
    </aside></div>`;
}

function report(s,key) {
  const n = key==='first'?1:key==='second'?2:3;
  const {rows,totals}=tally(s,[22,35,38][n-1]);
  const leader=totals[0]===totals[1]?'雙方平手':esc(s.teams[totals[0]>totals[1]?0:1].name)+(n===3?'獲勝！':'暫時領先');
  return `<div class="ci-scene ci-report">${badge(['第一階段結算','第二階段結算','CASE CLOSED　/　今晚，誰救回了胖子？'][n-1])}
    <h2>${n===3?'<span class="ci-cup">🏆</span> ':''}${leader}</h2>
    <table><thead><tr><th>鑑定項目</th>${s.teams.map(t=>`<th>${esc(t.name)}</th>`).join('')}</tr></thead><tbody>
    ${rows.slice(0,n).map((row,j)=>`<tr><td>${labels[j]}</td><td>${row[0]}</td><td>${row[1]}</td></tr>`).join('')}
    <tr><td>${n===3?'最終總分':'目前總分'}</td><td>${totals[0]}</td><td>${totals[1]}</td></tr></tbody></table>
    <p>${['各位是不是以為，今天的勝負已經揭曉了？','等一下……還有誰手上的薑餅人沒算到？',''][n-1]}</p></div>`;
}

export function renderCase(s, players) {
  const c=s.investigation, k=path[c.pos], r=c.records[k];
  const isCard=Number.isInteger(k);
  let body, controls='', narration=true;
  if (intro[k]) {
    const [tag,title,copy,cta]=intro[k];
    body=`<div class="ci-scene">${badge(tag)}${canvas('01')}<h2>${title}</h2><p>${copy}</p></div>`;
    controls=btn('next',cta,false,'ci-gold');
  } else if (isCard) {
    body=cardView(s,k);
    narration=k<22?r?.shown:k<35||r?.open;
    if (r?.shown) controls=btn('next',[21,34,37].includes(k)?'查看結算':'下一張 →',false,'ci-gold');
  } else if (k==='penalty') {
    const list=punished(s,players);
    body=`<div class="ci-scene">${badge('CASE 01　/　現場決定處罰內容')}<h2>受罰者名單</h2>
      <div class="ci-people">${list.map(p=>`<div><img src="${esc(getAvatarSrc(p)||'')}" alt="">${esc(p.name)}</div>`).join('')}</div></div>`;
    controls=btn('skip','跳過處罰')+btn('done','已完成處罰',false,'ci-gold');
  } else {
    body=report(s,k);
    controls=btn('next',k==='final'?'公布受罰者':'繼續揭曉',false,'ci-gold');
  }
  const review = c.last>1 ? `<select aria-label="回看已公開的紀錄" id="ciHistory"><option value="">回看紀錄</option>${path.slice(0,c.last+1).map((v,j)=>
    Number.isInteger(v) && c.records[v]?.shown ? `<option value="${j}">${pad(v+1)}　${cards[v].name}</option>`:'').join('')}</select>`:'';
  return `<section class="ci">${body}</section><div class="ci-tools stage-cta-bar">
    ${c.pos?btn('back','← 上一步'):''}${review}${narration?replay:''}
    ${c.pos<c.last && (!isCard || r?.shown)?btn('resume','回最新進度'):''}${controls}</div>`;
}


export function bindCase(root,s,{ players, voice, save, render, finish, toast }) {
  const canvas=root.querySelector('#geHero3dCanvas');
  if(canvas) requestAnimationFrame(()=>{ if(canvas.isConnected) renderSceneToCanvas('01',canvas,false,.5); });
  function speak() {
    const c=s.investigation, key=path[c.pos];
    if (Number.isInteger(key) && (key<22 && !c.records[key]?.shown || key>=35 && !c.records[key]?.open)) return;
    voice.playFile(`./assets/case01/${Number.isInteger(key)?key+1:key}.mp3`, '案件旁白');
  }
  function update(audio=false) {
    refresh(s);
    save();
    render();
    if (audio) speak();
  }
  function visit(pos) {
    const c=s.investigation;
    if (pos<0 || pos>=path.length || pos>c.last+1) return;
    const pending=c.records.findIndex(r=>r && !r.shown);
    if (pending>=0 && pos>path.indexOf(pending)) return toast('請先完成修正與揭曉');
    voice.stop();
    c.pos=pos;
    c.last=Math.max(c.last,pos);
    const key=path[pos];
    if (key==='final') SFX.victory();
    if (['first','second','twist','secret'].includes(key)) SFX.bindLock();
    update(true);
    window.scrollTo(0,0);
  }
  root.querySelector('#ciHistory')?.addEventListener('change', e=>{
    if(e.target.value!=='') visit(Number(e.target.value));
  });
  root.querySelectorAll('[data-case]').forEach(button=>button.addEventListener('click',()=>{
    if (!button.isConnected || button.disabled) return;
    const a=button.dataset.case;
    if (a==='finish') return finish();
    const c=s.investigation, k=path[c.pos];
    if (a==='replay') return speak();
    if (a==='stop') return voice.stop();
    if (a==='back') return visit(c.pos-1);
    if (a==='resume') return visit(c.last);
    if (a==='next') {
      if (Number.isInteger(k) && !c.records[k]?.shown) return;
      return visit(c.pos+1);
    }
    if (k==='penalty' && (a==='done'||a==='skip')) {
      c.penalty=a;
      if (!caseReady(s)) return toast('尚有未完成的鑑定');
      refresh(s);
      return finish();
    }
    if (!Number.isInteger(k)) return;
    const r=c.records[k] ??= {};
    if (a==='flip' && !r.open) {
      r.open=true;
      SFX.bindLock();
      update(true);
      flipPortrait(root.querySelector('.ci-print'));
    } else if (a==='edit' && r.shown) {
      if (!confirm('要重新指定持有隊伍嗎？此張分數會先撤回，重新揭曉後更新後續成績。')) return;
      r.shown=false;
      c.penalty=null;
      voice.stop();
      update();
    } else if (a.startsWith('pick') && !r.shown) {
      r.owner=Number(a.slice(4));
      SFX.click();
      update();
    } else if (a==='reveal' && !r.shown && r.owner!=null) {
      r.shown=true;
      const score=award(s,k,r.owner).value;
      if (r.owner===-1 || !score) SFX.tick();
      else if (score>0) SFX.correct();
      else SFX.wrong();
      update(k<22);
    }
  }));
}
