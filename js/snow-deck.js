import {idbGet,idbSet} from './storage.js';
import {getAvatarSrc} from './players-ui.js';
import {snowFigure} from './three-stage.js';

const KEY='snow-deck-05-v1';
const ids='01 02 03 04 05 06 08 09 10 11 12 13'.split(' ');
const guests=['小霧','阿拓','大熊'];
const parts=["眨眼密探｜只要一眨眼，就能把一半線索藏起來。","鏡片分析師｜鏡片反光的瞬間，已經看穿整場布局。","側寫高手｜正面留給相機，線索全藏在側面。","午夜巡查員｜別人準備倒數，他已經開始查案。","微笑解碼師｜笑得越甜，越容易讓偵探選錯答案。","雪地教官｜教會了全隊躲藏，結果自己第一個被發現。","瀏海守門員｜只要風不吹，身分就絕對安全。","冷面神探｜只看一眼就知道，剛剛有人偷看答案。","光影魔術師｜燈光一換，就像換了一本護照。","毛帽特派員｜頭頂藏著秘密，眼裡藏著宵夜。","斜角觀察家｜把世界轉個角度，所有人都變得很可疑。","雪國追蹤者｜追著雪地的腳印，最後找到自己的家。","小霧，霧中來客｜沒收到邀請函，卻出現在每張合照的背後。","阿拓，極光研究員｜今晚的極光沒出現，倒是他先出現了。","大熊，冰原嚮導｜帶路從沒迷路，除了今天走錯了派對。"];
const crops=[[55,47,42],[47,54,49],[68,44,35],[53,42,42],[50,46,43],[49,54,49],[48,46,45],[51,52,44],[48,52,39],[50,49,46],[52,54,49],[48,47,41],[53,49,48],[50,46,50],[50,43,47]];
export const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const num=i=>String(i+1).padStart(2,'0');
const url='./assets/game05/';
const img=async src=>{const im=new Image();im.src=src;await im.decode();return im};
function bitmap(w,h,draw){
  const el=document.createElement('canvas');el.width=w;el.height=h;
  const ctx=el.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,w,h);draw(ctx);
  return el.toDataURL('image/jpeg',.93);
}
function square(im,tile){
  const w=im.width/(tile==null?1:3),h=im.height,s=Math.min(w,h);
  return bitmap(640,640,ctx=>ctx.drawImage(im,(tile||0)*w+(w-s)/2,(h-s)/2,s,s,0,0,640,640));
}
export function voiceKey(c){
  return parts[c.role]?.split('｜').join('。')===c.line?'role'+c.role:null;
}
async function defaults(players){
  const sheet=await img(url+'guests.png');
  const cards=[];
  for(let role=0;role<15;role++){
    const id=ids[role],p=players.find(p=>p.id===id);
    const name=id?p?.name||'成員 '+id:guests[role-12];
    const src=id?square(await img(getAvatarSrc(p||{})||'./assets/avatars/'+id+'.png')):square(sheet,role-12);
    const [intro,story]=parts[role].split('｜');
    const title=id?intro:intro.split('，')[1];
    cards.push({id:id||'',name,role,src,title,story,line:intro+'。'+story,crop:crops[role].slice()});
  }
  return shuffle(cards);
}
function shuffle(cards){
  for(let i=cards.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]];
  }
  return cards;
}
export async function loadDeck(players){
  const saved=await idbGet(KEY);
  if(saved)return saved;
  const deck={cards:await defaults(players),version:Date.now(),locked:false};
  await idbSet(KEY,deck);
  return deck;
}
export async function cropEye(c){
  const im=await img(c.src),[x,y,w]=c.crop;
  return bitmap(512,152,ctx=>ctx.drawImage(im,(x-w/2)*im.width/100,(y-w*19/128)*im.height/100,w*im.width/100,w*19/64*im.height/100,0,0,512,152));
}
function check(cards){
  if(!Array.isArray(cards)||cards.length!==15)throw Error('需要 15 張雪人卡');
  const assigned=new Set();
  for(const c of cards){
    if(!Number.isInteger(c.role)||c.role<0||c.role>=15||typeof c.id!=='string'||(c.id&&!/^[\w-]{1,50}$/.test(c.id)))throw Error('人物資料不正確');
    if(c.id&&assigned.has(c.id))throw Error('每位成員只可對應一題');
    if(c.id)assigned.add(c.id);
    if(![c.name,c.title,c.story,c.line].every(s=>typeof s==='string'&&s.trim()&&s.length<=360))throw Error('請填妥姓名、稱號、介紹與旁白');
    if(typeof c.src!=='string'||c.src.length>2000000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(c.src))throw Error('請使用有效的相片');
    if(!Array.isArray(c.crop)||c.crop.length!==3||!c.crop.every(Number.isFinite))throw Error('眼睛位置無效');
    const [x,y,w]=c.crop;
    if(w<12||w>95||Math.min(x,100-x)<w/2||Math.min(y,100-y)<w*19/128)throw Error('裁切超出範圍');
  }
}
export function figure(eye,i){
  return `<div class="f5-figure"><img src="${snowFigure()}" alt=""><img class="f5-eyes" src="${eye}" alt="眼睛特寫"><b>${num(i)}</b></div>`;
}
async function print(deck,paper){
  const content=paper?`<section class="sheet"><h1>一個眼神就把你電暈</h1>姓名 _________________　每題限填一位人物
    ${deck.cards.map((_,i)=>`<p>${num(i)}　__________________________________</p>`).join('')}</section>`:
    (await Promise.all(deck.cards.map(async(c,i)=>'<section>'+figure(await cropEye(c),i)+'</section>'))).join('');
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;left:-9999px;top:0;width:800px;height:1px;border:0';
  document.body.append(frame);
  const doc=frame.contentDocument;
  doc.head.innerHTML='<style>@page{size:A4;margin:10mm}body{margin:0;font:18px sans-serif}section{display:inline-block;width:94mm;height:91mm;break-inside:avoid;border:1px dashed #acacac;text-align:center;vertical-align:top}.sheet{width:100%;height:auto;border:none}.sheet p{margin:6mm}.f5-figure{width:90mm;height:90mm;margin:auto;position:relative}.f5-figure img{width:100%}.f5-figure img.f5-eyes{width:54%;position:absolute;left:23%;top:32%;border-radius:25%}.f5-figure b{position:absolute;top:70%;left:0;width:100%;font:bold 36pt monospace}</style>';
  doc.body.innerHTML=content;
  frame.contentWindow.onafterprint=()=>frame.remove();
  try{await Promise.all([...doc.images].map(im=>im.decode()));frame.contentWindow.print()}catch(e){frame.remove();throw e}
}

export async function manageSnow(players){
  if(!confirm('管理中心會顯示身分與答案，請先停止投影。'))return;
  const dlg=document.createElement('dialog');
  dlg.className='f5 f5-editor';
  const deck=await loadDeck(players);
  let index=0,dirty=false,busy=false,revision=0;
  const find=q=>dlg.querySelector(q),status=t=>find('output').textContent=t;
  const button=(a,t)=>`<button data-edit="${a}">${t}</button>`;
  function preview(){
    const card=deck.cards[index],[x,y,w]=card.crop,token=++revision;
    find('.f5-crop i').style.cssText=`left:${x}%;top:${y}%;width:${w}%;height:${w*19/64}%`;
    cropEye(card).then(eye=>{if(token===revision)find('.f5-preview').innerHTML=figure(eye,index)});
  }
  function paint(){
    const {cards,locked}=deck,c=cards[index];
    dlg.innerHTML=`<header><strong>雪人管理中心 · ${locked?'已鎖定':'編輯中'}</strong>${button('close','關閉')}</header>
    <nav>${cards.map((_,i)=>`<button data-index="${i}" aria-pressed="${i===index}">${num(i)}</button>`).join('')}</nav>
    <fieldset ${locked?'disabled':''}><div>
      <div class="f5-pair"><div class="f5-crop"><img src="${c.src}" alt="原圖"><i></i></div><div class="f5-preview"></div></div>
      <small>點照片定位，拖動滑桿微調。請上傳正方形正面頭像。</small>
      ${['左右','上下','範圍'].map((t,k)=>`<label>${t}<input type="range" data-axis="${k}" min="${k===2?12:0}" max="${k===2?95:100}" step=".1" value="${c.crop[k]}"></label>`).join('')}
      <input type="file" accept="image/*" id="f5-upload">
      <label>交換編號<select id="f5-swap">${cards.map((v,i)=>`<option value="${i}" ${index===i?'selected':''}>${num(i)} · ${esc(v.name)}</option>`).join('')}</select></label>
    </div><div><label>辨識對象<select id="f5-link"><option value="">隱藏人物（可替換）</option>${players.map(p=>`<option value="${esc(p.id)}" ${p.id===c.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${[['name','姓名'],['title','稱號'],['story','趣味介紹'],['line','旁白（自訂後以裝置朗讀）']].map(([k,t])=>`<label>${t}<textarea rows="${k==='line'||k==='story'?3:1}" maxlength="${k==='name'?24:180}" name="${k}">${esc(c[k])}</textarea></label>`).join('')}
      ${button('shuffle','洗牌')+button('reset','還原示範')+button('import','匯入')}<input hidden type="file" accept=".json" id="f5-import"></div></fieldset>
      <output></output><footer>${locked?button('unlock','解除鎖定')+button('print','列印雪人')+button('paper','列印考卷'):button('save','儲存草稿')+button('lock','儲存並鎖定')}${button('export','匯出備份')}</footer>`;
    preview();status(dirty?'尚未儲存':locked?'已鎖定，列印後請勿更改編號。':'共 15 題。替換隱藏人物時，請一併更新照片、姓名和旁白。');
  }
  function change(){dirty=true;status('尚未儲存')}
  function frame(x,y,w){
    const clamp=(v,m)=>Math.max(m,Math.min(100-m,v));
    const crop=[clamp(x,w/2),clamp(y,w*19/128),w];
    deck.cards[index].crop=crop;
    crop.forEach((v,i)=>find('[data-axis="'+i+'"]').value=v);
    change();preview();
  }
  dlg.oninput=({target:t})=>{
    if(deck.locked)return;
    const c=deck.cards[index];
    if(t.dataset.axis!==undefined){c.crop[+t.dataset.axis]=+t.value;frame(...c.crop)}
    if(t.name){
      const auto=voiceKey(c)||c.line===c.title+'。'+c.story;
      c[t.name]=t.value;
      if(auto&&['name','title','story'].includes(t.name))find('[name=line]').value=c.line=c.title+'。'+c.story;
      change();
    }
  };
  async function task(fn){
    if(busy)return;
    busy=true;dlg.inert=true;
    try{await fn()}catch(e){status(e.message||'操作失敗，請檢查檔案與儲存空間。')}
    finally{busy=false;dlg.inert=false}
  }
  dlg.onchange=({target:t})=>{
    if(deck.locked)return;
    const c=deck.cards[index],cards=deck.cards;
    if(t.id==='f5-swap'){
      const j=+t.value;[cards[index],cards[j]]=[cards[j],c];index=j;change();paint();
    }
    if(t.id==='f5-link'){
      c.id=t.value;if(c.id)c.name=players.find(p=>p.id===c.id).name;
      c.line=c.title+'。'+c.story;
      change();paint();
    }
    const file=t.files?.[0];if(!file)return;t.value='';
    task(async()=>{
      if(file.size>32000000)throw Error('檔案請小於 32 MB');
      if(t.id==='f5-import'){
        const list=JSON.parse(await file.text()).cards;
        check(list);
        for(const v of list){const im=await img(v.src);if(im.width!==640||im.height!==640)throw Error('備份格式錯誤')}
        if(!confirm('匯入會替換目前草稿，確定繼續？'))return;
        deck.cards=list;index=0;
      }else{
        const link=URL.createObjectURL(file);
        try{c.src=square(await img(link));c.crop=[50,45,50]}finally{URL.revokeObjectURL(link)}
      }
      change();paint();
    });
  };
  function close(){if(!busy&&(!dirty||confirm('放棄尚未儲存的內容？'))){dlg.close();dlg.remove()}}
  dlg.oncancel=e=>{e.preventDefault();close()};
  dlg.onclick=e=>{
    if(busy)return;
    const {edit:a,index:i}=e.target.dataset;
    if(i!==undefined){index=+i;paint();return}
    if(a==='close')return close();
    if(!deck.locked&&e.target.closest('.f5-crop')){
      const r=find('.f5-crop').getBoundingClientRect();
      frame(100*(e.clientX-r.left)/r.width,100*(e.clientY-r.top)/r.height,deck.cards[index].crop[2]);
    }
    if(a==='import')return find('#f5-import').click();
    if(!a)return;
    task(async()=>{
      if(a==='unlock'&&confirm('編輯後請重新列印。確定解除鎖定？')){deck.locked=false;change();paint()}
      if(a==='shuffle'&&confirm('重新排列 15 題？')){shuffle(deck.cards);change();paint()}
      if(a==='reset'&&confirm('替換目前草稿為示範內容？')){deck.cards=await defaults(players);change();paint()}
      if(['lock','save'].includes(a)){
        check(deck.cards);
        const next={...deck,version:Date.now(),locked:a==='lock'};
        await idbSet(KEY,next);Object.assign(deck,next);dirty=false;paint();status(deck.locked?'已鎖定並儲存':'草稿已儲存');
      }
      if(a==='export'){
        if(dirty)throw Error('請先儲存，再匯出。');
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify(deck)],{type:'application/json'}));
        link.download='snow-quiz.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000);
        status('備份含個人照片與答案，請妥善保管。');
      }
      if(a==='print'||a==='paper')await print(deck,a==='paper');
    });
  };
  paint();document.body.append(dlg);dlg.showModal();
}
export async function lockSnow(deck){
  if(deck.locked)return;
  check(deck.cards);
  await idbSet(KEY,{...deck,locked:true});deck.locked=true;
}
