import {esc,num,figure,mysteryFigure,loadDeck,lockSnow,manageSnow,cropEye,voiceKey} from './snow-deck.js';
import {ranking,targets,eligible,assign,complete} from './snow-score.js';
import {SFX} from './sfx-voice.js';
import {getAvatarSrc} from './players-ui.js';
import {
  publishGame05State,
  clearGame05Submissions,
  subscribeGame05Submissions,
  fetchGame05Submissions
} from './live-sync.js';

function shuffleNames(arr){
  const a=[...arr];
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

const button=(id,t,style='',off=false)=>`<button type="button" data-f="${id}" class="${style}" ${off?'disabled':''}>${t}</button>`;
const go=(id,t,off)=>button(id,t,'primary',off);
const bar=(...items)=>'<div class="f5-bar">'+items.join('')+'</div>';
const label=t=>'<div class="f5-label">'+t+'</div>';
const left=q=>q.until?Math.max(0,Math.ceil((q.until-Date.now())/1000)):q.seconds;
const time=n=>'0'+Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
let dispose;
export function stopSnow(){dispose?.();dispose=null}
export function pauseSnow(s){
  const q=s.snow;
  if(q?.until){q.seconds=left(q);q.until=null}
  stopSnow();
}
export function snowView(){
  return '<div class="f5 f5-stage">載入雪人中…</div><div id="f5-count" class="ge-ready-overlay"><div class="ge-ready-num"></div></div>';
}
export async function bindSnow(root,s,{players,roomId,openQr,voice,music,save,finish,toast}){
  if(s.step===1){
    const actions=root.querySelector('.stage-cta-bar');
    actions.insertAdjacentHTML('afterbegin',button('manage','⛄ 雪人管理中心','stage-ghost-btn'));
    actions.firstElementChild.onclick=async e=>{
      const b=e.currentTarget;b.disabled=true;voice.stop();
      try{await manageSnow(players)}catch{toast('無法載入雪人，請檢查照片與儲存空間')}finally{b.disabled=false}
    };
    return;
  }
  const box=root.querySelector('.f5-stage');
  let timer,cancel,utter,restore=false,exited=false;
  let subs={},unsubSubs=null;
  function quiet(){voice.stop();if(utter){utter=null;window.speechSynthesis?.cancel()}}
  function resume(){if(restore&&!music.getState().isPlaying)music.play();restore=false}
  dispose=()=>{exited=true;clearInterval(timer);cancel?.();unsubSubs?.();unsubSubs=null;quiet();resume()};
  const deck=await loadDeck(players);
  if(exited||!box.isConnected)return;
  const cards=deck.cards;
  const ids=players.filter(p=>s.roles[p.id]==='play').map(p=>p.id);
  const missing=ids.filter(id=>!cards.some(c=>c.id===id));
  const player=id=>players.find(p=>p.id===id);
  const name=id=>esc(player(id)?.name||'未指定');
  const avatar=id=>`<img src="${esc(getAvatarSrc(player(id)))}" alt="">`;
  if(missing.length){box.textContent='請返回任務簡報，在雪人管理中心為每位出戰者指定一題。缺少 '+missing.map(id=>player(id).name).join('、');return}
  if(!s.snow||s.snow.version!==deck.version){
    s.snow={ids,version:deck.version,key:cards.map(c=>c.id),phase:'clock',mode:'timer',seconds:300,until:null,
      i:0,rows:Array(15).fill(null),muted:false,chefs:[],mix:[],penalty:null};
  }
  const q=s.snow;
  if(ids.length!==q.ids.length||ids.some(id=>!q.ids.includes(id))){
    box.textContent='題庫或名單已變更，請回到名單確認後重開。';return;
  }
  const eyes=await Promise.all(cards.map(cropEye));
  if(exited||!box.isConnected)return;
  const snow=i=>figure(eyes[i],i);
  const missed=()=>ranking(q,false).filter(r=>r.missed);
  const submittedIds=()=>ids.filter(id=>subs[id]&&subs[id].answers);
  const ensureChoices=()=>{
    if(!Array.isArray(q.choices)||q.choices.length!==cards.length){
      q.choices=shuffleNames(cards.map(c=>c.label||c.name));
    }
    return q.choices;
  };
  const subPillHtml=()=>{
    if(!roomId)return '';
    const list=submittedIds();
    const names=list.length?`（${list.map(id=>name(id)).join('、')}）`:'';
    return `<div class="f5-live-pill" id="f5LivePill">📱 手機已交卷：<strong>${list.length} / ${ids.length}</strong> 人${names}</div>`;
  };
  function updateSubBadge(){
    const el=box.querySelector('#f5LivePill');
    if(el){
      const list=submittedIds();
      const names=list.length?`（${list.map(id=>name(id)).join('、')}）`:'';
      el.innerHTML=`📱 手機已交卷：<strong>${list.length} / ${ids.length}</strong> 人${names}`;
    }
    const autoBtn=box.querySelector('button[data-f="autograde"]');
    if(autoBtn){
      const list=submittedIds();
      autoBtn.textContent=`⚡ 套用手機交卷自動批改（${list.length} / ${ids.length} 份）`;
    }
  }
  if(roomId){
    unsubSubs=subscribeGame05Submissions(roomId,(data)=>{
      subs=data||{};
      if(!exited&&box.isConnected)updateSubBadge();
    });
  }
  function speak(){
    quiet();
    if(q.muted)return;
    const c=cards[q.i];
    const k=q.phase==='identity'?voiceKey(c):({collect:'intro',alarm:'alert',rule:'secret',safe:'safe',final:'final',mix:'mix'})[q.phase];
    if(k)return voice.playFile('./assets/game05/'+k+'.mp3','雪夜偵查');
    if(q.phase!=='identity')return;
    if(!window.speechSynthesis)return toast('無法朗讀，請看畫面文字');
    const u=utter=new SpeechSynthesisUtterance(c.line);u.lang='zh-TW';
    u.onerror=()=>{if(utter===u)toast('裝置無法朗讀，請看畫面文字')};
    window.speechSynthesis.speak(u);
  }
  const tools=()=>bar(button('mute',q.muted?'開啟旁白':'關閉旁白'),...(q.muted?[]:[button('replay','重播'),button('stop','跳過旁白')]));
  const clock=()=>`<output class="f5-time">${time(left(q))}</output>`;
  function race(){
    const mode=q.mode;
    const tabs=['timer','all','one'].map((v,k)=>button(v,['計時','全覽','放大'][k],mode===v?'sel':''));
    const toggle=q.until?go('pause','暫停'):go('start',q.started?'繼續':'3 · 2 · 1　GO');
    const controls=bar(toggle,button('reset','重設','',!q.started),button('finish','提前收卷','',!q.started),...(openQr?[button('qr','📱 連線 QR')]:[]));
    if(mode==='timer')return `<div class="f5-split"><div class="f5-hero">${mysteryFigure()}</div>
      <div>${label('CASE 05　 /　 雪夜偵查 · 限時 5 分鐘')}<h2>一個眼神就把你電暈</h2>
      ${clock()}<p>${!q.started?'15 隻正式雪人已就緒 · 限時 5 分鐘獨立作答':q.until?'觀察大螢幕雪人雙眼，在手機或紙本寫下對應人名':'已暫停'}</p>
      ${subPillHtml()}${controls+bar(...tabs)}</div></div>`;
    return `<div class="f5-race"><header>${clock()+bar(...tabs)}</header>
      ${mode==='all'?`<div class="f5-grid">${eyes.map((_,i)=>button('zoom'+i,snow(i))).join('')}</div>`:
      `<div class="f5-zoom">${button('prev','‹ 上一題')+snow(q.i)+button('next','下一題 ›')}</div>`}
      ${subPillHtml()}${controls}</div>`;
  }
  function grade(){
    const row=q.rows[q.i]||[],c=cards[q.i];
    return `<header>${label('登記答對者　 /　 '+num(q.i)+' · '+esc(c.label||c.name))}<strong>${row.length} / ${ids.length}</strong></header>
      ${bar(button('allright','全對'),button('none','全錯'),button('invert','反選'),button('identity','回看身分'))}
      <div class="f5-players">${ids.map((id,j)=>button('pick'+j,avatar(id)+'<span>'+name(id)+'</span><b>'+(row.includes(id)?'✓':'×')+'</b>',row.includes(id)?'good':'bad')).join('')}</div>
      ${bar(button('last','上一題','',!q.i),go('record',q.edit?'返回總表':q.i===14?'核對總表':'確認並看下一題',!q.rows[q.i]))}`;
  }
  function review(){
    return `${label('CHECKLIST　 /　 成績核對')}<h2>點題號更正 · 每題 ±1</h2>
      <div class="f5-scroll"><table><thead><tr><th>姓名</th>${cards.map((_,i)=>'<th>'+button('edit'+i,num(i))+'</th>').join('')}<th>答對</th><th>分數</th></tr></thead>
      <tbody>${ranking(q,false).map(r=>`<tr><th>${name(r.id)}</th>${q.rows.map(row=>row.includes(r.id)?'<td class="yes">✓</td>':'<td>×</td>').join('')}<th>${r.hits}</th><th>${r.base}</th></tr>`).join('')}</tbody></table></div>
      ${bar(go('basic','確認基本分數',!complete(q)))}`;
  }
  function board(final){
    const before=ranking(q,false);
    return `${label(final?'FINAL　 /　 友情偵探榜':'ROUND 01　 /　 初步排行榜')}
      <div class="f5-board" style="--n:${Math.ceil(ids.length/2)}">${ranking(q,final).map((r,i)=>{
        const old=before.findIndex(v=>v.id===r.id);
        const delta=before[old].rank-r.rank;
        return `<div style="--move:${final?old%6-i%6:0};--across:${final?Math.floor(old/6)-Math.floor(i/6):0}"><small>#${r.rank}</small>${avatar(r.id)}<span>${name(r.id)}</span>
          <em>${!final?'':delta>0?'▲'+delta:delta<0?'▼'+(-delta):'—'}</em><b>${r.score}</b></div>`;
      }).join('')}</div>${bar(button('review','核對總表'),final?go('chefs','公布調酒師'):go('alarm','繼續'))}${final?tools():''}`;
  }
  function chefs(){
    return `${label('TOP THREE　 /　 友情資優生')}<h2>確認三位調酒師</h2>
      <p>同分時由主持人指定順序，只影響配對。每人限選一次。</p>
      ${[0,1,2].map(i=>`<label>順位 0${i+1}<select data-chef="${i}"><option value="">選擇同分者</option>${eligible(q,i).map(id=>`<option value="${esc(id)}" ${q.chefs[i]===id?'selected':''}>${name(id)}</option>`).join('')}</select></label>`).join('')}
      ${bar(button('final','查看排名'),go('pair','自動配對',q.chefs.some(id=>!id)||new Set(q.chefs).size!==3))}`;
  }
  function mix(){
    const linked=id=>players.filter(p=>s.roles[p.id]==='parasite'&&s.parasiteHosts[p.id]===id).map(p=>p.id);
    return `${label('AFTER PARTY　 /　 兄弟精心特調')}<h2>調酒師 → 友情留級生</h2>
      <p>後三名含同分，寄生者跟隨宿主。可逐杯調整配對。</p>
      <div class="f5-pairs">${targets(q).map((id,i)=>`<div>${avatar(q.mix[i])}<select aria-label="第 ${i+1} 杯調酒師" data-mix="${i}">${q.chefs.map((v,j)=>`<option value="${esc(v)}" ${v===id?'disabled':''} ${v===q.mix[i]?'selected':''}>${j+1} · ${name(v)}</option>`).join('')}</select>
      → ${avatar(id)}<span>${name(id)}${linked(id).map(pid=>'<small>＋'+name(pid)+'</small>').join('')}</span></div>`).join('')}</div>
      ${bar(button('chefs','重新分配'),button('skip','跳過處罰'),go('done','完成處罰 · 核對積分'))+tools()}`;
  }
  function draw(){
    const c=cards[q.i],tag=label('SNOW FILE　 /　 '+num(q.i)+' OF 15');
    switch(q.phase){
      case 'clock':return race();
      case 'collect':{
        const subCount=submittedIds().length;
        const autoBtn=roomId?button('autograde',`⚡ 套用手機交卷自動批改（${subCount} / ${ids.length} 份）`,'f5-auto-btn'):'';
        const quickReview=complete(q)?button('review','📋 直接查看成績核對總表'):'';
        return `${label('TIME UP　 /　 00:00')}<h2>停筆，請繳交考卷</h2><p>收齊後再揭曉身分，姓名或可辨認的暱稱皆可。空白、多人或答錯均扣 1 分。</p>${subPillHtml()}${bar(autoBtn,go('clue','已收齊 · 開始揭曉'),quickReview)}${tools()}`;
      }
      case 'clue':return `<div class="f5-split">${snow(q.i)}<div>${tag}<h2>${num(q.i)} 號雪人<br>這雙眼睛屬於誰？</h2><p>人沒到，眼睛到！有些朋友今晚沒來，但他們的眼睛就藏在雪人裡。</p>${bar(button('last','上一題','',!q.i),go('identity','🎬 播放動態影片揭曉'))}</div></div>`;
      case 'identity':return `<div class="f5-split ${c.id?'':'guest'}"><div class="f5-video-wrap"><video class="f5-reveal-video" src="${esc(c.video)}" poster="${esc(c.cardImg)}" autoplay playsinline controls></video></div>
        <div>${tag}<h2>${c.id?'':'✦ 隱藏人物 · '}${esc(c.label||c.name)}</h2><strong>${esc(c.title)}</strong><p>${esc(c.story)}</p>${bar(button('clue','回看雪人'),button('replayVid','↺ 重播影片'),go('grade','登記答對者'))}</div></div>`;
      case 'grade':return grade();
      case 'review':return review();
      case 'basic':case 'final':return board(q.phase==='final');
      case 'alarm':return `${label('⚠　SIGNAL INTERRUPTED')}<h2>等等！</h2><p>你們以為這樣就結束了嗎？</p>${go('rule','解密隱藏規則')+tools()}`;
      case 'rule':return `${label('SECRET FILE　 /　 隱藏規則')}<h2>自我認知障礙獎</h2><p>沒認出自己的雙眼，額外扣 10 分！</p>${go('expose','查看調查結果')+tools()}`;
      case 'safe':return `<h2>全員逃過一劫！</h2><p>所有人都認出了自己的眼睛。</p>${go('final','查看最終排名')+tools()}`;
      case 'expose':{
        const list=missed(),r=list[q.pen];
        return `<div class="f5-split">${snow(r.own)}<div>${label('自我認知障礙獎　 /　 '+(q.pen+1)+' OF '+list.length)}
          ${avatar(r.id)}<h2>${name(r.id)}</h2><strong class="f5-minus">−10</strong><p>${r.base} 分 → ${r.base-10} 分</p>
          ${go('penNext',q.pen+1===list.length?'重排排行榜':'揭曉下一位')}</div></div>`;
      }
      case 'chefs':return chefs();
      case 'mix':return mix();
    }
  }

  function paint(){
    box.dataset.phase=q.phase;
    box.innerHTML=draw();save();
  }
  function phase(value,audio=true){
    quiet();
    if(value==='alarm'||value==='rule'){
      if(music.getState().isPlaying){restore=true;music.pause()}
    }else resume();
    q.phase=value;
    paint();window.scrollTo(0,0);
    if(value==='alarm'||value==='expose')SFX.wrong();
    if(value==='clue')SFX.drawSpin();
    if(value==='identity')SFX.bindLock();
    if(value==='safe'||value==='final')SFX.victory();
    if(audio)speak();
  }
  function end(){
    clearInterval(timer);q.until=null;q.seconds=0;q.i=0;
    if(roomId)publishGame05State(roomId,{status:'locked',until:null,choices:ensureChoices(),version:deck.version});
    SFX.timeUp();phase('collect');
  }
  function tick(){
    const n=left(q);
    if(!n)return end();
    const out=box.querySelector('output');
    if(out.textContent!==time(n)){
      if(n<=5)SFX.urgentTick();
      if(n===30)voice.playFile('./assets/audio/voice/cue-30s.mp3','倒數提醒');
      out.textContent=time(n);
    }
  }
  function run(){
    cancel=null;q.started=true;q.until=Date.now()+q.seconds*1000;
    if(roomId)publishGame05State(roomId,{status:'open',until:q.until,choices:ensureChoices(),version:deck.version});
    paint();timer=setInterval(tick,200);
  }
  let busy=false;
  box.onchange=e=>{
    const t=e.target;
    if(t.dataset.chef!==undefined)q.chefs[+t.dataset.chef]=t.value;
    if(t.dataset.mix!==undefined)q.mix[+t.dataset.mix]=t.value;
    paint();
  };
  box.onclick=async e=>{
    const b=e.target.closest('button[data-f]');
    if(!b||b.disabled||!box.contains(b)||busy||cancel||exited)return;
    const a=b.dataset.f;
    if(a==='stop')return quiet();
    if(a==='replay')return speak();
    if(a==='mute'){quiet();q.muted=!q.muted;return paint()}
    if(a==='qr'){openQr?.();return}
    if(a==='replayVid'){
      const v=box.querySelector('.f5-reveal-video');
      if(v){v.currentTime=0;v.play().catch(()=>{})}
      return;
    }
    if(a==='autograde'){
      busy=true;
      try{
        if(roomId){
          const latest=await fetchGame05Submissions(roomId);
          if(latest)subs=latest;
        }
        const list=submittedIds();
        if(!list.length){
          toast('目前尚未收到手機交卷，請確認朋友已送出或改用手動登記');
          return;
        }
        cards.forEach((c,idx)=>{
          const valid=[c.label,c.name].filter(Boolean).map(v=>String(v).trim().toLowerCase());
          q.rows[idx]=ids.filter(pid=>{
            const sheet=subs[pid]?.answers;
            if(!sheet)return false;
            const raw=sheet[idx]??sheet[String(idx)]??'';
            return valid.includes(String(raw).trim().toLowerCase());
          });
        });
        save();
        SFX.correct();
        toast(`⚡ 已自動批改 ${list.length} 份手機考卷！逐題揭曉時已預先勾選答對者，也可直接查看總表。`);
        paint();
      }finally{busy=false}
      return;
    }
    if(q.phase==='clock'){
      if(a==='start'){
        if(q.started)return run();
        busy=true;
        try{
          const current=await loadDeck(players);
          if(current.version!==q.version)return toast('題庫已變更，請返回名單重開');
          await lockSnow(deck);
          if(!exited)cancel=voice.countdown(root.querySelector('#f5-count'),run);
        }catch{toast('鎖定失敗，請檢查裝置空間')}finally{busy=false}
        return;
      }
      if(a==='finish'){if(confirm('確定提前停止並收卷？'))end();return}
      if(a==='pause'||a==='reset'){
        if(a==='reset'&&!confirm('確定重新計時？'))return;
        clearInterval(timer);voice.stop();
        q.seconds=a==='reset'?300:left(q);q.until=null;
        if(!q.seconds)return end();
        if(a==='reset'){
          q.started=false;
          q.choices=null;
          if(roomId){
            publishGame05State(roomId,{status:'idle',until:null,choices:[],version:deck.version});
            clearGame05Submissions(roomId);
          }
        }else if(roomId){
          publishGame05State(roomId,{status:'open',until:null,choices:ensureChoices(),version:deck.version});
        }
      }
      if(['timer','all','one'].includes(a))q.mode=a;
      if(a.startsWith('zoom')){q.mode='one';q.i=+a.slice(4)}
      if(a==='next'||a==='prev')q.i=(q.i+(a==='next'?1:14))%15;
      return paint();
    }
    if(a==='last'||a.startsWith('edit')){
      q.i=a==='last'?q.i-1:+a.slice(4);
      if(a!=='last')q.edit=true;
      return phase('grade');
    }
    if(a.startsWith('pick')||['allright','none','invert'].includes(a)){
      const row=q.rows[q.i]||[],chosen=ids[+a.slice(4)];
      q.rows[q.i]=ids.filter(id=>{
        if(a==='allright'||a==='none')return a==='allright';
        return a==='invert'||chosen===id?!row.includes(id):row.includes(id);
      });
      SFX.tick();return paint();
    }
    if(a==='record'){
      if(!q.rows[q.i])return;
      if(q.edit||q.i===14){q.edit=false;return phase('review')}
      q.i++;return phase('clue');
    }
    if(a==='basic'&&!complete(q))return;
    if(a==='review'){q.chefs=[];q.mix=[];q.penalty=null}
    if(a==='expose'){q.pen=0;return phase(missed().length?'expose':'safe')}
    if(a==='penNext'){
      if(q.pen+1===missed().length)return phase('final');
      q.pen++;return phase('expose');
    }
    if(a==='chefs'&&!q.chefs.length){
      q.chefs=[0,1,2].map(i=>eligible(q,i).length===1?eligible(q,i)[0]:'');
    }
    if(a==='pair'){assign(q);return phase('mix')}
    if(a==='done'||a==='skip'){
      q.penalty=a;
      for(const r of ranking(q))s.soloScores[r.id]=r.score;
      quiet();finish();return;
    }
    phase(a);
  };
  paint();
  if(q.until){timer=setInterval(tick,200);tick()}
}
