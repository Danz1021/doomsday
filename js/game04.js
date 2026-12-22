import {codes, demo, original, escapeHTML as esc, photo, loadAlbum, manage, ordered} from './album04.js';
import {SFX} from './sfx-voice.js';
import {renderSceneToCanvas} from './three-stage.js';
import {getAvatarSrc} from './players-ui.js';

let timer, cancelGo, speaking, active;
const two=n=>String(n).padStart(2,'0');
const clock=sec=>two(Math.floor(sec/60))+':'+two(sec%60);
const btn=(a,text,disabled=false,style='')=>`<button type="button" data-m4="${a}" class="${style}" ${disabled?'disabled':''}>${text}</button>`;
const gold=(a,label,disabled=false)=>btn(a,label,disabled,'m4-gold');
const tag=t=>`<div class="m4-tag">${t}</div>`;
const valid=row=>Array.isArray(row)&&row.length===10&&new Set(row).size===10&&row.every(id=>codes.includes(id));
const remaining=m=>m.until ? Math.max(0,Math.ceil((m.until-Date.now())/1000)) : m.seconds;

export function initMemory(s){
  if(s.memory)return;
  s.memory={phase:'clock',seconds:300,until:null,answers:[[],[]],team:0,swap:null,index:0,step:0,
    revealed:0,gaps:[null,null],decision:null,penalty:null,muted:false,version:null};
  s.teams.forEach(t=>t.rawScore=0);
}

export function scores(m,n=m.revealed){
  return m.answers.map(list=>list.slice(0,n).reduce((v,id,i)=>v+Number(id===m.key[i]),0));
}
function bonusResult(m){
  const [a,b]=m.gaps.map(n=>n===m.slot);
  return a===b ? m.decision : a?0:1;
}
export function winner(m){
  const [a,b]=scores(m);
  return a===b ? bonusResult(m) : a>b?0:1;
}
export function memoryReady(s){
  const m=s.memory;
  if(!m||m.phase!=='result'||m.revealed!==10||!m.answers.every(valid)||!valid(m.key)||!['skip','done'].includes(m.penalty))return false;
  const [a,b]=scores(m);
  return a!==b || (m.gaps.every(g=>Number.isInteger(g)&&g>=1&&g<=9)&&[-1,0,1].includes(bonusResult(m)));
}
export function memoryReport(s){
  const m=s.memory;
  return {version:m.version,answers:m.answers,key:m.key,totals:scores(m),winner:winner(m),penalty:m.penalty,
    bonus:scores(m)[0]===scores(m)[1]?{answers:m.gaps,slot:m.slot,decision:m.decision}:null};
}

function silence(){
  if(speaking){window.speechSynthesis?.cancel();speaking=null}
}
export function stopMemory(){
  active=null;
  clearInterval(timer);
  cancelGo?.();
  cancelGo=null;
  silence();
}
export function pauseMemory(s){
  const m=s.memory;
  if(m?.until){m.seconds=remaining(m);m.until=null}
  stopMemory();
}

function scoreboard(s,n){
  const totals=scores(s.memory,n);
  return `<div class="m4-score">${s.teams.map((t,i)=>`<div><span>${esc(t.name)}</span><b>${totals[i]}</b></div>`).join('')}</div>`;
}
function albumPanel(m,card){
  return `<figure class="m4-print">${photo(card)}<figcaption><b>${card.id}</b>　${card.id==='X'?'EXTRA FRAME':'FRAME '+two(m.index+1)}<span>✦</span></figcaption></figure>`;
}
const gapLabel=(m,n)=>m.key[n-1]+' 與 '+m.key[n];
function controls(m,hasAudio=false){
  return `<div class="m4-tools">${btn('mute',m.muted?'旁白已關閉':'♪ 旁白開啟') +
    (hasAudio&&!m.muted?btn('replay','↻ 重播')+btn('stop','停止'):'')}</div>`;
}

function draw(s,players,album){
  const {cards}=album,m=s.memory,teams=s.teams;
  const title=tag('GAME 04　 /　 '+demo(cards));
  const name=i=>esc(teams[i].name);
  const get=id=>cards.find(c=>c.id===id);
  if(m.phase==='clock'){
    const sec=remaining(m);
    return `<div class="m4-clock">
      <div>${title}<h2>那些年，我們一起<br>幹過的蠢事</h2>
        <p>各隊拿一套 A–J 照片。聽到 GO 再翻開，從最早排到最近。限在自己的區域討論，不能用手機查答案。</p>
        <canvas id="geHero3dCanvas" data-stage-three-id="04" aria-hidden="true"></canvas>
      </div>
      <div class="m4-dial">${tag('SORTING TIME　 /　 10 FRAMES')}
      <output id="m4-time">${clock(sec)}</output><strong>${m.until?'排序中 · 可自由換位':!m.started?'照片扣放 · 準備開賽':'已暫停'}</strong>
      ${m.until?gold('pause','暫停計時'):gold('start',!m.started?'3 · 2 · 1　GO!':'繼續計時')}
      <div class="m4-row">${btn('reset','重新計時',!m.started)}${btn('finish','提前結束',!m.started)}</div>
      ${controls(m)}</div></div>`;
  }
  if(m.phase==='enter'){
    const row=m.answers[m.team],complete=m.answers.every(valid);
    return `${title}<h2>登記兩隊的時間線</h2>
      <p>桌面照片保持原位。由最早到最近輸入代號，點兩個已填格子可交換位置。</p>
      ${m.answers.map((list,i)=>`<div class="m4-answer ${i===m.team?'current':''}">
        ${btn('team'+i,name(i)+'　'+list.length+'/10',false,'team')}
        <div class="m4-slots">${codes.map((_,j)=>btn('slot'+i+'-'+j,`<small>${two(j+1)}</small>${list[j]||'·'}`,false,i===m.team&&m.swap===j?'chosen':'')).join('')}</div></div>`).join('')}
      <div class="m4-pad">${codes.map(id=>btn('add'+id,id,row.includes(id))).join('')}</div>
      <div class="m4-row">${btn('undo','撤回一張',!row.length)}${btn('clear','清空本隊',!row.length)}
      ${row.length===10&&!complete?gold('team'+(1-m.team),'換下一隊'):gold('lock','鎖定兩隊答案',!complete)}</div>${controls(m,true)}`;
  }
  if(m.phase==='reveal'){
    const c=get(m.key[m.index]),shown=m.step>=1,scored=m.step===2;
    const comparison=m.answers.map((row,i)=>{
      const id=row[m.index],right=c.id===id;
      return `<div class="${right?'right':'miss'}">${name(i)}　${id}　${right?'✓ +1':'× +0'}</div>`;
    }).join('');
    return `<div class="m4-strip">${m.key.map((id,j)=>btn('jump'+j,j<m.revealed||j===m.index?id:two(j+1),j>=m.revealed&&j!==m.index,j===m.index?'chosen':'')).join('')}</div>
      <div class="m4-frame">${albumPanel(m,c)}<article>${tag(demo(cards)+'　 /　 '+two(m.index+1)+' OF 10')}
      <h2>${shown?c.date.replaceAll('-',' . '):'還記得這一天嗎？'}</h2>
      <p>${shown?esc(c.story):'先聊聊照片裡的回憶，再揭曉拍攝日期。'}</p>
      ${scored?`<div class="m4-comparison">${comparison}</div>`:''}
      ${scoreboard(s,m.index+Number(scored))}
      ${gold('next',['揭曉日期與故事','公布本格得分',m.index===9?'查看正賽結果':'下一段回憶 →'][m.step])}
      <div class="m4-row">${btn('back',m.index===0&&!shown?'更正輸入':'← 上一步')+controls(m,shown)}</div></article></div>`;
  }
  if(m.phase==='bonus'||m.phase==='judge'){
    const c=get('X'),shown=m.phase==='judge',result=bonusResult(m);
    const picks=teams.map((t,i)=>`<div class="m4-bonusrow"><strong>${name(i)}</strong>
      <div class="m4-gaps">${m.key.slice(0,9).map((id,k)=>btn('gap'+i+'-'+(k+1),id+'｜'+m.key[k+1],shown,m.gaps[i]===k+1?'chosen':'')).join('')}</div></div>`).join('');
    return `<div class="m4-frame extra ${shown?'judged':'picking'}">${albumPanel(m,c)}
      <article>${tag('EXTRA FRAME　 /　 正賽同分')}
      <h2>${shown?'插在 '+gapLabel(m,m.slot)+' 之間':'這張照片該放在哪裡？'}</h2>
      <p>${shown?c.date+'　'+esc(c.story):'請先收齊兩隊答案，再分別選擇 X 前後的兩張照片。'}</p>
      ${shown?teams.map((t,i)=>`<p>${name(i)}　${gapLabel(m,m.gaps[i])}　${m.gaps[i]===m.slot?'答對':'答錯'}</p>`).join(''):picks}
      ${!shown?gold('showX','揭曉加賽答案',m.gaps.includes(null)):
        (result===null?`<p>兩隊同樣答${m.gaps[0]===m.slot?'對':'錯'}，請主持人裁決。</p><div class="m4-row">${gold('win0',name(0)+'勝')+gold('win1',name(1)+'勝')+btn('tie','平手')}</div>`:
        gold('result',name(result)+'勝 · 查看結算'))}
      <div class="m4-row">${btn('back',shown?'更正加賽答案':'回看正賽')+controls(m,true)}</div></article></div>`;
  }
  const win=winner(m),tie=win===-1;
  const losers=players.filter(p=>teams.some((team,i)=>i!==win&&team.memberIds.includes(s.roles[p.id]==='parasite'?s.parasiteHosts[p.id]:p.id)));
  return `<div class="m4-end">${tag('ALBUM COMPLETE　 /　 '+demo(cards))}
    <h2>${tie?'雙方平手':name(win)+(m.gaps[0]?' 加賽獲勝':' 獲勝')}</h2>
    ${scoreboard(s,10)}
    <p>正賽滿分 10 格 · ${tie?'雙方各得 6 分':'勝隊 +10，敗隊 +3'}。加賽不更動正賽格數。</p>
    <h3>受罰名單 · 現場決定內容</h3><div class="m4-people">${losers.map(p=>`<div><img src="${esc(getAvatarSrc(p))}" alt="">${esc(p.name)}</div>`).join('')}</div>
    <div class="m4-row">${btn('back','返回核對')+btn('skip','跳過處罰')+gold('done','已完成處罰 · 查看積分')}</div>${controls(m,true)}</div>`;
}

export function memoryView(){
  return '<div class="m4">正在載入相簿…</div><div id="m4Ready" class="ge-ready-overlay"><div class="ge-ready-num"></div></div>';
}
export async function bindMemory(root,s,{players,voice,save,finish,toast}){
  if(s.step===1){
    const bar=root.querySelector('.stage-cta-bar');
    bar.insertAdjacentHTML('afterbegin',btn('manage','▣ 回憶管理',false,'stage-ghost-btn'));
    bar.firstElementChild.onclick=()=>manage(voice,toast).catch(()=>toast('無法開啟相簿'));
    return;
  }
  const box=root.querySelector('.m4'),m=s.memory;
  active=box;
  const live=()=>active===box&&box.isConnected;
  let album;
  try{album=await loadAlbum()}catch{box.textContent='無法載入相簿，請返回第一步檢查。';return}
  if(!live())return;
  if(m.version&&m.version!==album.version){
    box.textContent='相簿已變更，請回到分隊頁重新開始。';return;
  }
  const ids=ordered(album.cards).map(c=>c.id);
  m.version=album.version;
  m.key=ids.filter(id=>id!=='X');
  m.slot=ids.indexOf('X');
  function stop(){silence();voice.stop()}
  function play(){
    stop();
    if(m.muted)return;
    const id={enter:'intro',bonus:'bonus',judge:'X',result:'end',reveal:m.key[m.index]}[m.phase];
    const card=album.cards.find(c=>c.id===id);
    if(!card||original(card))return voice.playFile('./assets/game04/'+id+'.mp3','回憶旁白');
    if(!window.speechSynthesis)return toast('裝置不支援朗讀，請看畫面文字');
    const u=new SpeechSynthesisUtterance(card.date.replace('-','年').replace('-','月')+'日。'+card.story);
    speaking=u;u.lang='zh-TW';
    u.onerror=()=>{if(speaking===u)toast('無法朗讀，請看畫面文字')};
    window.speechSynthesis.speak(u);
  }
  function refresh(){
    scores(m).forEach((v,i)=>s.teams[i].rawScore=v);
    save();
    box.innerHTML=draw(s,players,album);
    const canvas=box.querySelector('canvas');
    if(canvas)requestAnimationFrame(()=>{if(canvas.isConnected)renderSceneToCanvas('04',canvas,false,.5)});
  }
  function phase(value,audio=true){
    stop();m.phase=value;
    refresh();if(audio)play();
    window.scrollTo(0,0);
  }
  function expire(){
    clearInterval(timer);m.until=null;m.seconds=0;
    SFX.timeUp();phase('enter');
  }
  function tick(){
    if(!live())return clearInterval(timer);
    const n=remaining(m);
    if(!n)return expire();
    const out=box.querySelector('output');
    if(out.textContent!==clock(n)&&n<=5)SFX.urgentTick();
    out.textContent=clock(n);
  }
  function run(){
    cancelGo=null;
    m.started=true;m.until=Date.now()+1000*m.seconds;
    refresh();timer=setInterval(tick,200);
  }
  refresh();
  if(m.until){timer=setInterval(tick,200);tick()}
  box.onclick=e=>{
    const b=e.target.closest('[data-m4]');
    if(!live()||!b||!box.contains(b)||b.disabled||cancelGo)return;
    const a=b.dataset.m4,row=m.answers[m.team];
    if(a==='mute'){m.muted=!m.muted;stop();return refresh()}
    if(a==='stop')return stop();
    if(a==='replay')return play();
    if(m.phase==='clock'){
      if(a==='start'){
        if(!m.started)cancelGo=voice.countdown(root.querySelector('#m4Ready'),run);
        else run();
        return;
      }
      if(a==='finish'){if(confirm('確定停止排序，登記兩隊答案？'))expire();return}
      if(a==='reset'&&!confirm('回到五分鐘重新計時？'))return;
      clearInterval(timer);
      if(a==='reset')m.started=false;
      m.seconds=a==='reset'?300:remaining(m);m.until=null;
      if(!m.seconds)return expire();
    }else if(m.phase==='enter'){
      if(a==='lock'){
        if(!m.answers.every(valid)||!confirm('確認兩隊順序無誤？即將揭曉照片。'))return;
        m.swap=null;return phase('reveal',false);
      }
      if(a.startsWith('slot')){
        const [i,j]=a.slice(4).split('-').map(Number);
        if(m.team!==i)m.swap=null;
        m.team=i;
        const r=m.answers[i];
        if(!r[j])m.swap=null;
        else if(m.swap===null)m.swap=j;
        else{[r[m.swap],r[j]]=[r[j],r[m.swap]];m.swap=null}
      }else{
        m.swap=null;
        if(a.startsWith('team'))m.team=Number(a.slice(-1));
        if(a.startsWith('add')&&!row.includes(a[3]))row.push(a[3]);
        if(a==='undo')row.pop();
        if(a==='clear'&&confirm('清空本隊順序？'))row.length=0;
      }
    }else if(m.phase==='reveal'){
      stop();
      if(a.startsWith('jump')){m.index=Number(a.slice(4));m.step=m.index<m.revealed?2:0}
      if(a==='back'){
        if(m.step)m.step--;
        else if(m.index){m.index--;m.step=2}
        else if(confirm('更正輸入會清除已揭曉的成績，確定返回？')){
          m.revealed=0;m.gaps=[null,null];m.decision=null;return phase('enter',false);
        }
      }
      if(a==='next'){
        if(!m.step){m.step=1;play()}
        else if(m.step===1){
          m.step=2;m.revealed=Math.max(m.revealed,m.index+1);
          if(m.answers.some(row=>row[m.index]===m.key[m.index]))SFX.correct();else SFX.wrong();
        }else if(m.index<9){m.index++;m.step=0;SFX.click()}
        else{
          const [x,y]=scores(m);
          return phase(x===y?'bonus':'result');
        }
      }
    }else if(m.phase==='bonus'){
      if(a==='back')return phase('reveal',false);
      if(a==='showX'&&!m.gaps.includes(null))return phase('judge');
      if(a.startsWith('gap'))m.gaps[+a[3]]=Number(a.slice(5));
    }else if(m.phase==='judge'){
      if(a==='back')return phase('bonus',false);
      if(bonusResult(m)===null)m.decision=a==='tie'?-1:Number(a.slice(-1));
      return phase('result');
    }else if(m.phase==='result'){
      if(a==='back'){m.decision=null;return phase(m.gaps[0]?'judge':'reveal',false)}
      m.penalty=a;stop();finish();return;
    }
    refresh();
  };
}
