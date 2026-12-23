import {idbGet,idbSet} from './storage.js';

const KEY='arena-questions-06-v1';
const groups={
  '華語藝人': '周杰倫/周董/Jay Chou|蔡依林/Jolin|林俊傑/JJ Lin|王力宏|張惠妹/阿妹/A-Mei|劉德華/華仔|王菲|張學友|謝霆鋒|五月天阿信/陳信宏/阿信|孫燕姿|鄧紫棋/GEM|陶喆|楊丞琳|羅志祥/小豬|徐佳瑩|蕭敬騰/雨神|田馥甄/Hebe|伍佰/吳俊霖|林志玲',
  '國際明星': 'Taylor Swift/泰勒絲|G-DRAGON/GD/權志龍|Michael Jackson/麥可傑克森|Adele/愛黛兒|Lady Gaga/女神卡卡|Beyoncé/碧昂絲|Bruno Mars/火星人布魯諾|Justin Bieber/小賈斯汀|IU/李知恩|木村拓哉|安室奈美惠|Ed Sheeran/紅髮艾德|Rihanna/蕾哈娜|Madonna/瑪丹娜|Elvis Presley/貓王',
  '運動明星': '大谷翔平/Shohei Ohtani|林書豪/Jeremy Lin|王建民|戴資穎/小戴|王齊麟|李洋|陳金鋒|梅西/Messi/Lionel Messi|C羅/Cristiano Ronaldo|麥可喬丹/Michael Jordan|詹姆斯/LeBron James/小皇帝|柯瑞/Stephen Curry|Kobe Bryant/柯比布萊恩|費德勒/Roger Federer|Usain Bolt/波特',
  '政治人物': '蔡英文/小英|賴清德|馬英九|陳水扁/阿扁|李登輝|川普/特朗普/Donald Trump|歐巴馬/Obama|拜登/Joe Biden|林肯/Abraham Lincoln|曼德拉/Nelson Mandela',
  '電影角色': '福爾摩斯/夏洛克福爾摩斯/Sherlock Holmes|華生醫生/華生/Dr Watson|花木蘭/木蘭|羅密歐|茱麗葉|德古拉/Dracula|羅賓漢|佐羅/Zorro|亞瑟王|唐吉訶德',
  '動漫與童話': '孫悟空/齊天大聖/美猴王|豬八戒/天蓬元帥|唐三藏/唐僧|沙悟淨/沙僧|哪吒/三太子|白雪公主|灰姑娘/仙杜瑞拉|小紅帽|皮諾丘/小木偶|桃太郎',
  '歷史人物': '秦始皇/嬴政|孔子/孔丘|諸葛亮/孔明|劉備/劉玄德|曹操/曹孟德|關羽/關雲長|武則天|楊貴妃/楊玉環|拿破崙|埃及豔后/克麗奧佩脫拉',
  '藝術與科學': '愛因斯坦/Albert Einstein|牛頓/Isaac Newton|愛迪生/Thomas Edison|居禮夫人/Marie Curie|達文西/Leonardo da Vinci|梵谷/梵高|畢卡索/Picasso|莫札特/莫扎特|貝多芬/Beethoven|莎士比亞/Shakespeare'
};
const levels=['入門','一般','挑戰'];
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
export const keys=c=>[c.name,...c.aliases].map(normalize);
export function defaults(players){
  const list=[];
  for(const [category,line] of Object.entries(groups)){
    const cards=line.split('|');
    cards.forEach((v,i)=>{
      const [name,...aliases]=v.split('/');
      list.push({name,aliases,category,level:levels[Math.floor(i*3/cards.length)]});
    });
  }
  for(const p of players){
    if(!list.some(c=>keys(c).includes(normalize(p.name))))list.push({name:p.name,category:'共同好友',level:'入門',aliases:[]});
  }
  return list;
}
function validate(list){
  if(!Array.isArray(list)||list.length>2000)throw Error('題庫格式錯誤或超過 2000 題');
  const seen=new Set();
  return list.map(({name,aliases,category,level})=>{
    if(!Array.isArray(aliases)||aliases.length>20||!levels.includes(level)||
      ![name,...aliases,category].every(t=>typeof t==='string'&&normalize(t)&&t.length<=48))throw Error('請檢查姓名、別名、分類與難度，每項 1–48 字。');
    for(const v of [name,...aliases]){
      const k=normalize(v);
      if(seen.has(k))throw Error('姓名或別名重複：'+v);
      seen.add(k);
    }
    return {name,aliases,category,level};
  });
}
export async function readBank(players){
  return validate((await idbGet(KEY))??defaults(players));
}
export const options=values=>values.map(v=>`<option>${esc(v)}</option>`).join('');
export const categories=list=>[...new Set(list.map(c=>c.category))];
export function matchCard(name,list){
  return list.find(c=>keys(c).includes(normalize(name)))||{name,aliases:[],category:'現場出題',level:'一般'};
}
export function available(c,used){
  return keys(c).every(k=>!used.has(k));
}
export function filters(list){
  return `<select aria-label="題目分類" name="category"><option value="">全部分類</option>${options(categories(list))}</select>
    <select aria-label="題目難度" name="level"><option value="">全部難度</option>${options(levels)}</select>`;
}
export function filtered(root,list){
  const cat=root.querySelector('[name=category]').value,level=root.querySelector('[name=level]').value;
  return list.filter(c=>(!cat||c.category===cat)&&(!level||c.level===level));
}

export async function manageBank(players){
  if(!confirm('題庫會顯示所有答案。請先暫停投影或讓參賽者離開螢幕。'))return;
  let list=await readBank(players),index=-1,dirty=false;
  const dlg=document.createElement('dialog');
  dlg.className='a6 a6-manager';
  document.body.append(dlg);
  dlg.innerHTML=`<header><h2>人物題庫</h2><button data-bank="close">關閉</button></header>
    <p>只保存在這個瀏覽器。編輯後先加入清單，再儲存題庫。</p>
    <div class="a6-bank-grid"><div><input id="a6-search" placeholder="搜尋姓名、別名或分類" maxlength="48">
    <select id="a6-list" aria-label="選擇人物" size="8"></select><div class="a6-row"><button data-bank="new">新增</button><button data-bank="remove">刪除</button></div></div>
    <div><label>姓名<input name="name" maxlength="48"></label>
    <label>別名（用逗號隔開）<input name="aliases" maxlength="480"></label>
    <label>分類<input name="category" list="a6-cats" maxlength="48"><datalist id="a6-cats"></datalist></label>
    <label>難度<select name="level">${options(levels)}</select></label>
    <button data-bank="apply">加入清單</button></div></div>
    <output></output><footer><button data-bank="save" class="a6-main">儲存題庫</button>
    <button data-bank="export">匯出</button><button data-bank="import">匯入</button>
    <button data-bank="reset">還原預設</button><input id="a6-file" type="file" hidden accept=".json"></footer>`;
  const find=s=>dlg.querySelector(s),say=t=>find('output').textContent=t;
  const field=k=>find('[name='+k+']');
  function paint(){
    const query=find('#a6-search').value.toLowerCase();
    find('#a6-list').innerHTML=list.map((c,i)=>[c.name,...c.aliases,c.category].join(' ').toLowerCase().includes(query)?
      `<option value="${i}" ${i===index?'selected':''}>${esc(c.category)} · ${esc(c.name)}</option>`:'').join('');
    find('#a6-cats').innerHTML=options(categories(list));
    say('共 '+list.length+' 題'+(dirty?' · 尚未儲存':''));
  }
  function select(i){
    index=i;const c=list[i]||{name:'',aliases:[],category:'自訂',level:'一般'};
    for(const k of ['name','aliases','category','level'])field(k).value=k==='aliases'?c[k].join('、'):c[k];
    find('[data-bank=apply]').textContent=i<0?'加入清單':'更新清單';
    find('[data-bank=remove]').disabled=i<0;
    find('#a6-list').value=String(i);
  }
  find('#a6-search').oninput=()=>{select(-1);paint()};
  find('#a6-list').onchange=e=>select(+e.target.value);
  function replace(next){
    list=validate(next);dirty=true;find('#a6-search').value='';paint();select(-1);
  }
  find('#a6-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    try{
      if(file.size>2500000)throw Error('檔案過大');
      const next=validate(JSON.parse(await file.text()));
      if(confirm('用匯入題庫替換清單？儲存後才會生效。'))replace(next);
    }catch(err){say('匯入失敗 · '+err.message)}
  };
  function close(){if(!dirty||confirm('放棄尚未儲存的清單？')){dlg.close();dlg.remove()}}
  dlg.oncancel=e=>{e.preventDefault();close()};
  dlg.onclick=async e=>{
    const a=e.target.dataset.bank;
    try{
      if(a==='close')close();
      if(a==='new')select(-1);
      if(a==='apply'){
        const next=list.slice();
        next[index<0?list.length:index]={name:field('name').value.trim(),aliases:field('aliases').value.split(/[,，、]/).map(s=>s.trim()).filter(Boolean),category:field('category').value.trim(),level:field('level').value};
        replace(next);
      }
      if(a==='remove'&&index>=0&&confirm('從清單移除這個人物？'))replace(list.filter((_,i)=>i!==index));
      if(a==='reset'&&confirm('還原內建題目及現有成員？'))replace(defaults(players));
      if(a==='import')find('#a6-file').click();
      if(a==='save'){
        dlg.inert=true;
        try{await idbSet(KEY,list);dirty=false;say('已儲存 '+list.length+' 題')}finally{dlg.inert=false}
      }
      if(a==='export'){
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify(list)],{type:'application/json'}));
        link.download='arena-questions.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
        say('已匯出目前清單，含人物姓名，請妥善保管。');
      }
    }catch(err){say(err.message)}
  };
  paint();select(-1);dlg.showModal();
}
