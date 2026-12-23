import {SFX} from './sfx-voice.js';
import {getAvatarSrc} from './players-ui.js';
import {renderSceneToCanvas} from './three-stage.js';
import {readBank,manageBank,esc,filters,filtered,available,keys,normalize,matchCard} from './arena-bank.js';
import {limit,seconds,shuffle,makeRound,drawOrder,result,totals} from './arena-score.js';

const two=n=>String(n).padStart(2,'0');
const clock=n=>two(Math.floor(n/6000))+':'+two(Math.floor(n/100)%60)+'.'+two(n%100);
const badge=t=>`<div class="a6-badge">${t}</div>`;
const btn=(id,label,off=false,style='')=>`<button type="button" class="${style}" data-a6="${id}" ${off?'disabled':''}>${label}</button>`;
const main=(id,t,off)=>btn(id,t,off,'a6-main');
const row=(...items)=>'<div class="a6-row">'+items.join('')+'</div>';
const scoreText=leg=>!leg?'—':leg.hit?seconds(leg.cs)+' 秒':'超時';
const elapsed=q=>q.ms+(q.start===null?0:Math.max(0,Date.now()-q.start));
const roundName=i=>i<6?'ROUND '+two(i+1)+' / 06':'SUDDEN DEATH · '+two(i-5);
let release;
export function stopArena(){release?.();release=null}
export function pauseArena(s){
  const q=s.arena;
  if(q?.phase==='live'){q.ms=elapsed(q);q.start=null}
  stopArena();
}
export function arenaView(){
  return '<div class="a6 a6-stage">準備競技場…</div><div id="a6-count" class="ge-ready-overlay a6-countdown"><div class="ge-ready-num"></div></div>';
}
export async function bindArena(root,s,{players,voice,save,finish,toast}){
  if(s.step===1){
    const actions=root.querySelector('.stage-cta-bar');
    actions.insertAdjacentHTML('afterbegin',btn('bank','📋 人物題庫',false,'stage-ghost-btn'));
    actions.firstElementChild.onclick=async e=>{
      const b=e.currentTarget;b.disabled=true;voice.stop();
      try{await manageBank(players)}catch{toast('無法開啟題庫，請檢查儲存空間')}finally{b.disabled=false}
    };
    return;
  }
  const box=root.querySelector('.a6-stage'),teams=s.teams;
  let cancel,frame,animation,dialog,heart,closed=false,visible=false,candidate=null,last='',lastTick=-1,near=false,selected=null;
  function halt(){
    cancelAnimationFrame(frame);cancelAnimationFrame(animation);voice.stop();cancel?.();cancel=null;
  }
  release=()=>{closed=true;halt();heart?.close();dialog?.remove();document.removeEventListener('visibilitychange',cover)};
  const bank=await readBank(players);
  if(closed||!box.isConnected)return;
  if(!s.arena){
    s.arena={phase:'rps',rps:null,first:null,index:0,rounds:[],muted:false,pairs:[],penalty:null,ms:0,start:null};
    teams.forEach(t=>t.rawScore=0);
  }
  const q=s.arena;
  const current=()=>q.rounds[q.index];
  const turn=()=>current().legs[current().first]?1-current().first:current().first;
  const sideName=t=>esc(teams[t].name);
  const team=t=>`<span class="side${t}">${t?'藍':'紅'}方 · ${sideName(t)}</span>`;
  const person=id=>players.find(p=>p.id===id);
  const name=id=>esc(person(id)?.name||'未指定');
  const face=id=>`<img class="a6-face" src="${esc(getAvatarSrc(person(id)))}" alt="">`;
  const player=id=>face(id)+'<span>'+name(id)+'</span>';
  const used=()=>new Set(q.rounds.flatMap(r=>r.legs.flatMap(l=>l?keys(l.card):[])));
  function speak(key){
    voice.stop();last=key;
    if(key&&!q.muted)voice.playFile('./assets/game06/'+key+'.mp3','問題人物播報');
  }
  function tools(){
    return `<div class="a6-tools">${btn('mute',q.muted?'開啟播報':'靜音')+btn('replay','重播',q.muted||!last)+btn('stop','跳過語音',q.muted)}</div>`;
  }
  function header(preview=false){
    const {points}=totals(q);
    if(preview&&q.index<6)result(current()).forEach((v,t)=>points[t]-=v);
    return `<header><b class="side0">${sideName(0)}　${points[0]}</b>${badge(roundName(q.index))}<b class="side1">${points[1]}　${sideName(1)}</b></header>`;
  }
  function lineup(){
    return `<h2>六回合對戰表</h2><p>點同隊兩位選手交換順序。已出戰者鎖定。</p>
      <div class="a6-order">${q.rounds.slice(0,6).map((r,i)=>{
        const cell=t=>btn('swap'+t+i,player(r.players[t])+(t===r.first?'<small>先攻</small>':''),!!r.legs[t],'side'+t+(selected===t+':'+i?' chosen':''));
        return cell(0)+'<b>'+two(i+1)+'</b>'+cell(1);
      }).join('')}</div>
      ${row(btn('redraw','重抽未出戰'),q.index===0&&!current().legs.some(Boolean)?btn('rps','重選先攻'):'',main('enter','選手登場 →'))}`;
  }
  function entrance(){
    const r=current();
    return `<div class="a6-vs">${[0,1].map(t=>`<article class="side${t}">${badge(r.first===t?'先攻':'後攻')}${face(r.players[t])}<h2>${name(r.players[t])}</h2>${sideName(t)}</article>`).join('<i>VS</i>')}</div>
      ${row(btn(q.index<6?'order':'death',q.index<6?'調整出場順序':'重選代表'),main('prompt','請'+sideName(1-turn())+'出題'))}`;
  }
  function promptPanel(){
    const t=turn(),leg=current().legs[1-t];
    return `<div class="a6-prompt">${badge((leg?'後攻':'先攻')+'　 /　 '+sideName(t))}
      <h2>${name(current().players[t])}，請背對螢幕</h2>
      <p>${team(1-t)} 負責出題與計時。${leg?'先攻成績 '+scoreText(leg):''}</p>
      ${!q.safe?row(!leg?btn('enter','返回登場'):'',main('safe','已背對螢幕 · 開始出題')):
      `<div class="a6-input">
        <div>${filters(bank)}${btn('random','隨機抽題')}</div>
        <div><input id="a6-name" maxlength="48" placeholder="輸入人物姓名、別名或實體卡號" autocomplete="off">
        ${btn('manual','手動出題')+btn('paper','實體卡')}</div>
        <small>實體卡只填卡號時，系統僅能檢查卡號。空白可自動編號。</small>
        <div class="a6-candidate">${candidate?`<h3>${esc(candidate.name)}</h3><small>${esc(candidate.aliases.join('、')||candidate.category)}</small>`:'尚未選題'}</div>
        ${row(btn('hide','取消並隱藏'),main('seal','確認並封印',!candidate))}
      </div>`}</div>`;
  }
  function mask(){
    return `<div class="a6-mask">${visible?'<strong>'+esc(q.card.name)+(q.card.aliases.length?'<small>　'+esc(q.card.aliases.join('、'))+'</small>':'')+'</strong>':'<span>◆　題目已隱藏</span>'}
      ${btn('show',visible?'隱藏題目':'顯示題目')}</div>`;
  }
  function heartbeat(){
    if(!heart||heart.state!=='running')return;
    for(const delay of [0,.17]){
      const t=heart.currentTime+delay,osc=heart.createOscillator(),gain=heart.createGain();
      osc.frequency.setValueAtTime(125,t);osc.frequency.exponentialRampToValueAtTime(46,t+.13);
      gain.gain.setValueAtTime(.18,t);gain.gain.exponentialRampToValueAtTime(.001,t+.15);
      osc.connect(gain);gain.connect(heart.destination);osc.start(t);osc.stop(t+.16);
    }
  }
  function challenge(){
    const r=current(),t=turn(),id=r.players[t],other=r.legs[1-t],cap=limit(q.index);
    const ready=q.phase==='sealed',playing=q.start!==null;
    const cs=Math.min(cap,Math.floor(elapsed(q)/10));
    return `<div class="a6-live side${t}">
      <aside><div class="a6-star">${face(id)}<div>${badge((other?'後攻':'先攻')+' · 猜題者')}<h2>${name(id)}</h2></div></div>
      <div class="a6-mates">${teams[t].memberIds.filter(v=>v!==id).map(v=>'<div>'+player(v)+'</div>').join('')}</div>
      <p>僅限是非或二選一。可答不確定、兩者皆是、兩者皆非。</p></aside>
      <section>${mask()}
        <output id="a6-clock">${clock(cap-cs)}</output>
        <div class="a6-meter"><i></i>${other?.hit?`<b style="left:${100*other.cs/cap}%"></b>`:''}</div>
        <div id="a6-pace"></div>
        ${ready?row(btn('change','重新出題'),main('start','3 · 2 · 1　GO！')):
          `${btn('hit','答對！立即停錶',!playing,'a6-hit')}${row(btn('pause',playing?'暫停':'繼續計時'),btn('restart','重新挑戰'))}`}
      </section></div>`;
  }
  function stopped(){
    const t=turn();
    return `${badge(name(current().players[t])+' · '+sideName(t))}<h2>${q.hit?'答對！':'時間到'}</h2>
      <strong class="a6-number">${seconds(q.cs)} 秒</strong>${mask()}
      <p>請先核對時間。誤觸復原會計入停錶後經過的時間。</p>
      ${row(q.hit&&q.stoppedAt?btn('undo','誤觸復原'):'',btn('restart','重新挑戰'),btn('adjust','更正成績'),main('record',current().legs[1-t]?'確認 · 對決揭曉':'確認 · 攻守交換'))}`;
  }
  function history(){
    return `<div class="a6-table"><div><b>回合</b><span>紅方</span><span>藍方</span><span>得分</span></div>
    ${q.rounds.map((r,i)=>{
      const add=result(r);
      return `<div><b>${i<6?'R'+(i+1):'加'+(i-5)}</b>${r.legs.map((v,t)=>btn('fix'+t+'-'+i,scoreText(v),!v,'side'+t)).join('')}
      <span>${!add?'—':i<6?add.join(' : '):add[0]===add[1]?'續戰':add[0]?'紅勝':'藍勝'}</span></div>`;
    }).join('')}</div>`;
  }
  function reveal(){
    const r=current(),add=result(r),[a,b]=r.legs;
    const winner=add.indexOf(1);
    const gap=a.hit&&b.hit?' · 秒差 '+seconds(Math.abs(a.cs-b.cs)):'';
    return `<div class="a6-duel">${r.legs.map((v,t)=>`<article class="side${t}">${face(r.players[t])}<b>${name(r.players[t])}</b>
      <strong>${esc(v.card.name)}</strong><output>${scoreText(v)}</output><div class="a6-meter"><i></i></div>
      ${btn('retry'+t,'重賽此棒')}</article>`).join('')}</div>
      <div class="a6-outcome">${winner===-1?(a.hit?(q.index<6?'各得 0.5 分':'同秒，繼續加賽'):'雙方超時'):
        team(winner)+(q.index<6?' ＋1 分':' 加賽獲勝')}${gap}</div>
      ${row(btn('skip','跳過動畫'),btn('history','戰績與更正'),main('advance',q.index<5?'下一回合 →':'查看總結'))}`;
  }
  function summary(){
    const {points,times,winner,reason}=totals(q);
    return `<h2>${winner===null?'同分同秒 · 進入驟死賽':reason+'決勝'}</h2>
      <p>正賽 ${points.join(' : ')}　｜　累積 ${times.map(seconds).join(' / ')} 秒</p>
      ${history()}<small>點秒數更正。加賽不計入總分或累積時間。</small>
      ${row(main(winner===null?'extra':'champ',winner===null?'終極驟死對決':'公布冠軍'))}`;
  }
  function death(){
    return `<h2>SUDDEN DEATH</h2><p>各派一人，限時 90 秒。平手則交替先攻再戰。</p>
      <div class="a6-reps">${teams.map((t,i)=>`<label>${team(i)}<select data-rep="${i}"><option value="">指定代表</option>
      ${t.memberIds.map(v=>`<option value="${esc(v)}" ${current().players[i]===v?'selected':''}>${name(v)}</option>`).join('')}</select></label>`).join('')}</div>
      ${main('enter','代表登場',!current().players.every(Boolean))}`;
  }
  function victory(){
    const {winner,reason,points}=totals(q);
    return `<div class="a6-celebrate">${Array.from({length:34},(_,i)=>`<i style="left:${i*3}%;animation-delay:${i%8*.1}s"></i>`).join('')}
      ${badge('CHAMPIONS　 /　 '+reason)}<h2>${sideName(winner)} 奪冠</h2>
      <div class="a6-champs">${teams[winner].memberIds.map(v=>'<div>'+player(v)+'</div>').join('')}</div>
      <p>正賽比分 ${points.join(' : ')}　·　勝隊每人 +10，敗隊每人 +3</p>
      ${row(btn('summary','核對總結'),main('mix','特調儀式 →'))}</div>`;
  }
  function mix(){
    const w=totals(q).winner;
    return `${badge('AFTER HOURS　 /　 特調儀式')}<h2>${sideName(w)} → ${sideName(1-w)}</h2>
      <p>點兩位受罰者交換配對。</p>
      <div class="a6-pairs">${teams[w].memberIds.map((id,i)=>`<div>${player(id)} → ${btn('pair'+i,player(q.pairs[i]),false,selected===i?'chosen':'')}</div>`).join('')}</div>
      ${row(btn('champ','返回'),btn('remix','重新配對'),btn('skipMix','跳過處罰'),main('done','已完成 · 查看積分'))}`;
  }

  function draw(){
    switch(q.phase){
      case 'rps':return `<div class="a6-rps"><canvas id="geHero3dCanvas" data-stage-three-id="06"></canvas><div>
        ${badge('GAME 06　 /　 QUESTION ARENA')}<h2>誰先上場？</h2><p>猜拳勝方選先後攻，後續每回合交替。</p>
        ${row(...[0,1].map(t=>btn('win'+t,team(t)+' 勝',false,q.rps===t?'chosen':'')))}
        ${q.rps===null?'':row(main('first','選擇先攻'),main('second','選擇後攻'))}</div></div>`;
      case 'order':return lineup();
      case 'entry':return entrance();
      case 'prompt':return promptPanel();
      case 'sealed':case 'live':return challenge();
      case 'stopped':return stopped();
      case 'result':return reveal();
      case 'history':return '<h2>點秒數更正成績</h2>'+history()+row(main('backResult','返回對決'));
      case 'summary':return summary();
      case 'death':return death();
      case 'champ':return victory();
      case 'mix':return mix();
    }
  }
  function paint(){
    box.dataset.phase=q.phase;
    box.classList.toggle('sudden',q.index>=6&&q.phase!=='mix');
    box.innerHTML=(q.phase==='rps'?'':header(q.phase==='result'))+draw()+tools();
    const cv=box.querySelector('canvas');
    if(cv)requestAnimationFrame(()=>{if(cv.isConnected)renderSceneToCanvas('06',cv,true,.3)});
    if(['live','sealed'].includes(q.phase))updateClock();
    if(q.phase==='result')race();
    save();
  }
  function enter(phase,cue=''){
    halt();box.classList.remove('racing');visible=false;selected=null;candidate=null;
    q.phase=phase;q.safe=false;
    if(phase==='prompt'){q.card=null;q.ms=0;q.start=null}
    if(phase==='champ')SFX.victory();
    if(phase==='order'||phase==='entry'||phase==='mix')SFX.drawSpin();
    if(phase==='death')SFX.bindLock();
    if(phase!=='result')speak(cue);
    paint();window.scrollTo(0,0);
  }
  function cover(){
    if(document.hidden&&q.phase==='prompt'&&q.safe){q.safe=false;candidate=null;paint()}
    if(document.hidden&&visible){visible=false;refreshMask()}
    if(!document.hidden&&q.phase==='live'&&q.start!==null)tick();
  }
  document.addEventListener('visibilitychange',cover);
  function refreshMask(){const el=box.querySelector('.a6-mask');if(el)el.outerHTML=mask()}
  function updateClock(){
    const cap=limit(q.index),cs=Math.min(cap,Math.floor(elapsed(q)/10)),remaining=cap-cs;
    const rival=current().legs[1-turn()],out=box.querySelector('#a6-clock');
    out.textContent=clock(remaining);
    out.classList.toggle('urgent',remaining<=1000);
    box.querySelector('.a6-meter i').style.transform='scaleX('+cs/cap+')';
    const pace=box.querySelector('#a6-pace');
    pace.textContent='耗時 '+seconds(cs)+' 秒'+(!rival?' · 先攻':!rival.hit?' · 對手超時':
      ' · 對手 '+seconds(rival.cs)+' 秒 · '+(cs<rival.cs?'還有 ':'超出 ')+seconds(Math.abs(rival.cs-cs))+' 秒');
    if(q.start===null)return;
    const n=Math.ceil(remaining/100);
    if(n!==lastTick){
      if(lastTick>30&&n<=30&&n>10){speak('warn');syncTools()}
      if(n<=10&&n>0){if(heart?.state==='running')heartbeat();else SFX.urgentTick()}
      lastTick=n;
    }
    if(!near&&rival?.hit&&cs<rival.cs&&rival.cs-cs<=500){near=true;SFX.bindLock()}
  }
  function tick(){
    cancelAnimationFrame(frame);
    if(closed||q.phase!=='live'||q.start===null)return;
    if(elapsed(q)>=limit(q.index)*10)return stop(false);
    updateClock();frame=requestAnimationFrame(tick);
  }
  function run(){
    cancel=null;
    document.querySelector('.a6-countdown.is-open')?.classList.add('launched');
    q.phase='live';q.start=Date.now();
    lastTick=Math.ceil((limit(q.index)*10-q.ms)/1000);
    near=false;last='';paint();tick();
  }
  function quietResume(){
    voice.stop();
    q.ms+=Math.max(0,Date.now()-q.stoppedAt);
    visible=false;run();
  }
  function countdown(){
    voice.stop();
    if(window.AudioContext){
      try{heart??=new AudioContext();heart.resume().catch(()=>{})}catch{}
    }
    const overlay=root.querySelector('#a6-count');
    if(!q.muted){cancel=voice.countdown(overlay,run);return}
    let step=3,job;
    const panel=overlay.cloneNode(true);panel.removeAttribute('id');document.body.append(panel);panel.classList.add('is-open');
    cancel=()=>{clearTimeout(job);panel.remove()};
    function beat(){
      panel.firstChild.textContent=step||'GO!';
      if(!step){SFX.go();run();setTimeout(()=>panel.remove(),550);return}
      SFX.tick();step--;job=setTimeout(beat,1000);
    }
    beat();
  }
  function stop(hit){
    const ms=elapsed(q),cap=limit(q.index);
    q.hit=hit&&ms<cap*10;
    q.cs=q.hit?Math.floor(ms/10):cap;
    q.ms=ms;q.stoppedAt=Date.now();q.start=null;
    if(q.hit)SFX.correct();else SFX.timeUp();
    enter('stopped',q.hit?'hit':'miss');
  }
  function race(){
    const r=current(),[a,b]=r.legs,won=result(r).indexOf(1);
    const cue=q.index>=6?(won<0?'again':'champ'):!a.hit&&!b.hit?'both':a.hit!==b.hit?'one':won===-1?'tie':
      Math.abs(a.cs-b.cs)<100?'close':won===0?'red':'blue';
    const end=performance.now()+1400;
    const bars=box.querySelectorAll('.a6-meter i'),labels=box.querySelectorAll('output');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||document.body.classList.contains('mode-eco');
    box.classList.add('racing');last='';SFX.drawSpin();
    function animate(stamp){
      const f=Math.min(1,Math.max(0,1-(end-stamp)/1400));
      r.legs.forEach((v,t)=>{
        const progress=Math.min(1,f*Math.max(a.cs,b.cs,1)/Math.max(v.cs,1));
        labels[t].textContent=progress===1?scoreText(v):seconds(Math.floor(progress*v.cs))+' 秒';
        bars[t].style.transform='scaleX('+progress+')';
      });
      if(f<1){animation=requestAnimationFrame(animate);return}
      box.classList.remove('racing');
      box.querySelector('header').outerHTML=header();
      if(won!==-1)box.querySelectorAll('.a6-duel article')[won].classList.add('won');
      box.querySelector('[data-a6=skip]').disabled=true;
      if(won===-1)SFX.tick();else SFX.correct();
      speak(cue);syncTools();
    }
    box.querySelector('[data-a6=skip]').onclick=()=>{cancelAnimationFrame(animation);animate(end)};
    animate(reduced?end:performance.now());
  }
  function syncTools(){box.querySelector('.a6-tools').outerHTML=tools()}
  function correct(i,t,leg){
    dialog=document.createElement('dialog');dialog.className='a6 a6-correct';
    dialog.innerHTML=`<h2>更正成績</h2><p>${roundName(i)} · ${team(t)}</p>
      <label>耗時（秒）<input name="seconds" type="number" inputmode="decimal" min="0" step=".01" value="${seconds(leg.cs)}"></label>
      <p>答對耗時須小於 ${limit(i)/100} 秒。超時請按「判超時」。</p>
      <output></output>${row(btn('cancel','取消'),btn('timeout','判超時'),main('apply','確認答對'))}`;
    document.body.append(dialog);dialog.showModal();
    const modal=dialog;modal.onclose=()=>modal.remove();
    dialog.onclick=e=>{
      const a=e.target.dataset.a6;
      if(!a)return;
      if(a==='cancel')return dialog.close();
      const input=dialog.querySelector('input').value,hit=a==='apply';
      const cs=hit?Math.round(Number(input)*100):limit(i);
      if(hit&&(!/^\d+(\.\d{1,2})?$/.test(input)||cs>=limit(i))){
        dialog.querySelector('output').textContent='請輸入有效秒數，最多兩位小數。';return;
      }
      const revise=q.phase!=='stopped',discard=revise&&q.rounds.length>Math.max(6,i+1);
      if(discard&&!confirm('更正這筆成績會清除後續加賽，正賽其他紀錄保留。確定？'))return;
      if(revise){
        Object.assign(leg,{cs,hit});
        if(discard){q.rounds.length=Math.max(6,i+1);q.index=q.rounds.length-1}
        q.pairs=[];q.penalty=null;
      }else{q.cs=cs;q.hit=hit;q.stoppedAt=null}
      dialog.close();paint();
    };
  }
  function setup(){
    const r=current();
    enter('entry',q.index>=6?'sprint':r.legs.some(Boolean)?'second':q.index===0?'first':q.index===5?'last':'enter');
  }
  function showPrompt(){
    const leg=current().legs[1-turn()];
    enter('prompt',leg?(leg.hit?'second':'secondFail'):'topic');
  }
  function record(){
    const r=current(),t=turn();
    r.legs[t]={card:q.card,hit:q.hit,cs:q.cs};
    q.card=null;
    if(!result(r))return showPrompt();
    enter('result');
  }
  function next(){
    if(q.index<5){q.index++;setup();return}
    enter('summary',q.index<6&&totals(q).points[0]===totals(q).points[1]?'seconds':'summary');
  }
  function selectCard(a){
    const seen=used();
    if(a==='random'){
      const possible=filtered(box,bank).filter(c=>available(c,seen));
      if(!possible.length)return toast('這個分類已無可用題目，請改選分類或手動出題');
      const pool=possible.length>1?possible.filter(c=>c!==candidate):possible;
      candidate=pool[Math.floor(Math.random()*pool.length)];
      box.querySelector('#a6-name').value='';
    }else{
      const value=box.querySelector('#a6-name').value.trim();
      if(!normalize(value)&&a==='manual')return toast('請輸入人物姓名');
      const card=matchCard(normalize(value)?value:'實體卡 '+(q.index*2+(current().legs.some(Boolean)?2:1)),bank);
      if(!available(card,seen))return toast('此人物或別名已使用，請換題');
      candidate=card;
    }
    box.querySelector('.a6-candidate').innerHTML='<h3>'+esc(candidate.name)+'</h3><small>'+esc(candidate.aliases.join('、')||candidate.category)+'</small>';
    box.querySelector('[data-a6=seal]').disabled=false;
    SFX.drawSpin();
  }
  box.oninput=e=>{
    if(e.target.id==='a6-name'){
      candidate=null;box.querySelector('.a6-candidate').textContent='請確認出題方式';
      box.querySelector('[data-a6=seal]').disabled=true;
    }
  };
  box.onchange=e=>{
    if(q.phase==='prompt'){
      candidate=null;box.querySelector('.a6-candidate').textContent='請重新抽題';
      box.querySelector('[data-a6=seal]').disabled=true;
    }
    const t=e.target.dataset.rep;
    if(t!==undefined){current().players[+t]=e.target.value||null;paint()}
  };
  // Register the press, not the later release. Keep click for keyboard users.
  let suppressRelease=false;
  box.onpointerdown=e=>{
    suppressRelease=false;
    if(e.isPrimary&&e.button===0&&e.target.closest('[data-a6=hit]')&&q.start!==null&&q.phase==='live'){
      // A touch release can generate a click on the new confirmation button.
      suppressRelease=true;e.preventDefault();stop(true);
    }
  };
  box.onclick=e=>{
    if(suppressRelease&&e.detail>0){suppressRelease=false;return}
    const b=e.target.closest('[data-a6]');
    if(!b||b.disabled||!box.contains(b)||cancel||closed)return;
    const a=b.dataset.a6,r=current();
    if(a==='stop')return voice.stop();
    if(a==='mute'){q.muted=!q.muted;voice.stop();syncTools();save();return}
    if(a==='replay')return speak(last);
    if(a==='win0'||a==='win1'){q.rps=+a.at(-1);paint();return}
    if(a==='first'||a==='second'){
      q.first=a==='first'?q.rps:1-q.rps;
      q.rounds=Array.from({length:6},(_,i)=>makeRound(q.first,i));
      drawOrder(q,teams);return enter('order','draw');
    }
    if(a==='rps')return enter('rps','intro');
    if(a==='redraw'){if(confirm('只重抽尚未出戰的選手？')){drawOrder(q,teams);enter('order','draw')}return}
    if(a.startsWith('swap')){
      const t=+a[4],i=+a[5];
      if(selected?.startsWith(t+':')){
        const from=q.rounds[+selected.slice(2)].players,to=q.rounds[i].players;
        [from[t],to[t]]=[to[t],from[t]];selected=null;
      }else selected=t+':'+i;
      paint();return;
    }
    if(a==='order'||a==='death')return enter(a);
    if(a==='enter')return setup();
    if(a==='prompt'||a==='change'||a==='hide')return showPrompt();
    if(a==='safe'){q.safe=true;paint();return}
    if(['random','manual','paper'].includes(a))return selectCard(a);
    if(a==='seal'&&candidate){
      q.card=candidate;SFX.bindLock();return enter('sealed','lock');
    }
    if(a==='show'){
      if(!visible&&!confirm('請確認猜題者已背對螢幕，現在顯示題目？'))return;
      visible=!visible;refreshMask();return;
    }
    if(a==='start')return countdown();
    if(a==='hit'&&q.phase==='live'&&q.start!==null)return stop(true);
    if(a==='pause'){
      if(q.start===null){run();speak('resume');return}
      if(elapsed(q)>=limit(q.index)*10)return stop(false);
      q.ms=elapsed(q);q.start=null;halt();visible=false;speak('pause');paint();return;
    }
    if(a==='restart'){
      if(confirm('清除此棒耗時，回到開賽前準備？')){
        q.ms=0;q.start=null;enter('sealed','lock');
      }return;
    }
    if(a==='undo'&&q.stoppedAt){quietResume();return}
    if(a==='adjust')return correct(q.index,turn(),q);
    if(a==='record')return record();
    if(a==='history')return enter('history','review');
    if(a==='backResult')return enter('result');
    if(a.startsWith('fix')){
      const [t,i]=a.slice(3).split('-').map(Number);return correct(i,t,q.rounds[i].legs[t]);
    }
    if(a.startsWith('retry')){
      if(!confirm('清除這一棒的成績並重新出題？另一隊成績保留。'))return;
      r.legs[+a.at(-1)]=null;return showPrompt();
    }
    if(a==='advance')return next();
    if(a==='extra'){
      q.rounds.push(makeRound(q.first,++q.index));
      return enter('death',q.index===6?'death':'again');
    }
    if(a==='champ'||a==='summary')return enter(a,a);
    if(['mix','remix'].includes(a)){
      if(!q.pairs.length||a==='remix')q.pairs=shuffle(teams[1-totals(q).winner].memberIds);
      return enter('mix',a==='mix'?'mix':'shuffle');
    }
    if(a.startsWith('pair')){
      const i=+a.at(-1);
      if(selected===null)selected=i;
      else{[q.pairs[selected],q.pairs[i]]=[q.pairs[i],q.pairs[selected]];selected=null}
      return paint();
    }
    if(a==='done'||a==='skipMix'){
      q.penalty=a==='done'?'done':'skip';
      totals(q).points.forEach((n,i)=>teams[i].rawScore=n);
      finish();
    }
  };
  q.safe=false;
  if(q.phase==='rps')speak('intro');
  paint();
  if(q.phase==='live'&&q.start!==null)tick();
}
