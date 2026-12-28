import { snowFigure } from './three-stage.js';

export const esc = t => String(t ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const num = i => String(i + 1).padStart(2, '0');

// 2026 正式題庫（對應 5.一個眼神就把你電暈.pptx 編號 01–15；12 位出席＋3 位隱藏人物）
export const OFFICIAL_CARDS = [
  { num: '01', id: '11', name: '酥酥',   label: '酥酥',           title: '01 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/01.jpg', video: './assets/game05/videos/01.mp4' },
  { num: '02', id: '',   name: '老何',   label: '老何',           title: '隱藏人物 · 人沒到，眼睛到！', story: '今晚沒到現場，但他的眼睛就藏在 02 號雪人裡！',             cardImg: './assets/game05/cards/02.jpg', video: './assets/game05/videos/02.mp4' },
  { num: '03', id: '10', name: '學弟',   label: '學弟（歐買尬）', title: '03 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/03.jpg', video: './assets/game05/videos/03.mp4' },
  { num: '04', id: '09', name: '普拿哥', label: '普拿哥（小疼）', title: '04 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/04.jpg', video: './assets/game05/videos/04.mp4' },
  { num: '05', id: '04', name: '老鄭',   label: '老鄭（鄭玄）',   title: '05 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/05.jpg', video: './assets/game05/videos/05.mp4' },
  { num: '06', id: '',   name: '玉琳',   label: '玉琳',           title: '隱藏人物 · 人沒到，眼睛到！', story: '今晚沒到現場，但她的眼睛就藏在 06 號雪人裡！',             cardImg: './assets/game05/cards/06.jpg', video: './assets/game05/videos/06.mp4' },
  { num: '07', id: '06', name: '師傅',   label: '師傅',           title: '07 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/07.jpg', video: './assets/game05/videos/07.mp4' },
  { num: '08', id: '',   name: '熱狗',   label: '熱狗',           title: '隱藏人物 · 人沒到，眼睛到！', story: '今晚沒到現場，但他的眼睛就藏在 08 號雪人裡！',             cardImg: './assets/game05/cards/08.jpg', video: './assets/game05/videos/08.mp4' },
  { num: '09', id: '05', name: '桑尼',   label: '桑尼（Sunny）',  title: '09 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/09.jpg', video: './assets/game05/videos/09.mp4' },
  { num: '10', id: '12', name: '胖子',   label: '胖子（小鴻）',   title: '10 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/10.jpg', video: './assets/game05/videos/10.mp4' },
  { num: '11', id: '01', name: '阿姍',   label: '阿姍（Amy）',    title: '11 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/11.jpg', video: './assets/game05/videos/11.mp4' },
  { num: '12', id: '13', name: '克雷兒', label: '克雷兒（Claire）', title: '12 號雪人',               story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/12.jpg', video: './assets/game05/videos/12.mp4' },
  { num: '13', id: '08', name: '老馮',   label: '老馮',           title: '13 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/13.jpg', video: './assets/game05/videos/13.mp4' },
  { num: '14', id: '02', name: '阿謙',   label: '阿謙（老劉）',   title: '14 號雪人',                 story: '答對加 1 分，答錯或沒寫扣 1 分。',                       cardImg: './assets/game05/cards/14.jpg', video: './assets/game05/videos/14.mp4' },
  { num: '15', id: '03', name: '米塔',   label: '米塔（Mita）',   title: '15 號雪人',                 story: '猜對了嗎？答對加 1 分，答錯或沒寫扣 1 分。',             cardImg: './assets/game05/cards/15.jpg', video: './assets/game05/videos/15.mp4' }
];

export function voiceKey() {
  return null;
}

export async function loadDeck() {
  return {
    cards: OFFICIAL_CARDS.map((c, role) => ({ ...c, role, src: c.cardImg })),
    version: 'official-2026-v2',
    locked: true
  };
}

export async function cropEye(c) {
  return c.cardImg;
}

export function mysteryFigure() {
  return `<div class="f5-figure"><img src="${snowFigure()}" alt="神秘雪人"><i class="f5-lens"></i><b>?</b></div>`;
}

export function figure(cardOrImg, i) {
  const src = typeof cardOrImg === 'string' ? cardOrImg : cardOrImg.cardImg;
  return `<div class="f5-figure f5-photo-card"><img class="f5-card-img" src="${esc(src)}" alt="${num(i)} 號雪人" loading="eager"></div>`;
}

export async function lockSnow(deck) {
  deck.locked = true;
}

async function printDeck(deck, paper) {
  const content = paper
    ? `<section class="sheet"><h1>一個眼神就把你電暈</h1>姓名 _________________　每題限填一位人物（限時 5 分鐘）
       ${deck.cards.map((_, i) => `<p>${num(i)}　__________________________________</p>`).join('')}</section>`
    : deck.cards.map((c, i) => `<section><img src="${esc(c.cardImg)}" alt="${num(i)}"></section>`).join('');
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;height:1px;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.head.innerHTML = '<style>@page{size:A4;margin:8mm}body{margin:0;font:18px sans-serif}section{display:inline-block;width:62mm;height:90mm;break-inside:avoid;border:1px dashed #ccc;text-align:center;vertical-align:top;padding:2mm;box-sizing:border-box}section img{width:100%;height:100%;object-fit:contain}.sheet{width:100%;height:auto;border:none;text-align:left}.sheet p{margin:6mm}</style>';
  doc.body.innerHTML = content;
  frame.contentWindow.onafterprint = () => frame.remove();
  try {
    await Promise.all([...doc.images].map(im => im.decode()));
    frame.contentWindow.print();
  } catch (e) {
    frame.remove();
    throw e;
  }
}

export async function manageSnow() {
  if (!confirm('題庫預覽會顯示所有答案與影片，請確認已暫停投影大螢幕。')) return;
  const deck = await loadDeck();
  const dlg = document.createElement('dialog');
  dlg.className = 'f5 f5-editor';
  dlg.innerHTML = `
    <header>
      <strong>⛄ 正式雪人題庫（15 題靜態圖＋動態揭曉影片）</strong>
      <button type="button" data-act="close">關閉</button>
    </header>
    <div class="f5-deck-preview">
      ${deck.cards.map(c => `
        <div class="f5-deck-item ${c.id ? '' : 'is-guest'}">
          <img src="${esc(c.cardImg)}" alt="${esc(c.num)}" loading="lazy" />
          <div><strong>${esc(c.num)} · ${esc(c.label)}</strong><small>${c.id ? '出席成員' : '隱藏人物'}</small></div>
        </div>
      `).join('')}
    </div>
    <footer>
      <button type="button" data-act="print">列印 15 張雪人</button>
      <button type="button" data-act="paper">列印紙本考卷</button>
      <button type="button" data-act="close">關閉</button>
    </footer>
  `;
  dlg.onclick = async (e) => {
    const act = e.target.closest('button[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'close') { dlg.close(); dlg.remove(); return; }
    if (act === 'print' || act === 'paper') await printDeck(deck, act === 'paper');
  };
  document.body.append(dlg);
  dlg.showModal();
}
