import { idbGet, idbSet } from './storage.js';
import { samples } from './memories04.js';

const KEY = 'memory-album-04-v2';
export const DEFAULT_VERSION = 'official-15-v1';
export const codes = samples.filter(([, , , bonus]) => !bonus).map(([id]) => id).sort();
export const bonusCodes = samples.filter(([, , , bonus]) => bonus).map(([id]) => id);
export const defaults = () => samples.map(([id, date, story, bonus]) => ({
  id,
  date,
  story,
  bonus: Boolean(bonus),
  order: 1,
  image: ''
}));

export const escapeHTML = text => String(text ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

export const ordered = cards => [...cards].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

export const original = c => !c.image && samples.some(([id, date, story]) => c.id === id && c.date === date && c.story === story);

export const demo = cards => cards.every(original) ? '正式相簿' : '自訂相簿';

export function cardImgSrc(card) {
  return card.image || `./assets/game04/cards/${card.id}.jpg`;
}

export function photo(card) {
  return `<img class="m4-photo" alt="照片 ${escapeHTML(card.id)}" src="${escapeHTML(cardImgSrc(card))}">`;
}

export function validate(cards) {
  const baseList = defaults();
  if (!Array.isArray(cards) || cards.length !== baseList.length) {
    throw Error(`需要 ${codes.length} 張正賽卡及 ${bonusCodes.length} 張延長賽卡。`);
  }
  const seen = new Set();
  const result = baseList.map(base => {
    const c = cards.find(x => x?.id === base.id);
    if (!c) throw Error('缺少或重複的代號 ' + base.id);
    const { date, order, image, story } = c;
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
      throw Error(base.id + ' 請填寫有效日期。');
    }
    if (typeof story !== 'string' || !story.trim() || story.length > 360) {
      throw Error(base.id + ' 請填寫 1 至 360 字的標題或故事。');
    }
    if (!Number.isInteger(order) || order < 1 || order > 99) {
      throw Error(base.id + ' 同日順序請填 1 至 99。');
    }
    const key = `${date}-${order}`;
    if (seen.has(key)) throw Error(`${date} 有多張照片，請設定不同的同日順序。`);
    seen.add(key);
    if (typeof image !== 'string' || (image && (!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(image) || image.length > 4000000))) {
      throw Error(base.id + ' 圖片格式錯誤，請重新上傳。');
    }
    return { ...base, date, order, image, story: story.trim() };
  });

  const mainOrdered = ordered(result.filter(c => !c.bonus));
  const earliest = mainOrdered[0];
  const latest = mainOrdered[mainOrdered.length - 1];
  for (const b of result.filter(c => c.bonus)) {
    const combined = ordered([...mainOrdered, b]);
    const slot = combined.findIndex(x => x.id === b.id);
    if (slot === 0 || slot === combined.length - 1) {
      throw Error(`延長賽 ${b.id} 的時間須介於正賽第一張（${earliest.date}）與最後一張（${latest.date}）之間。`);
    }
  }
  return result;
}

export async function loadAlbum() {
  try {
    const data = await idbGet(KEY);
    if (data) return { version: data.version, cards: validate(data.cards) };
  } catch {
    // Fall back cleanly to latest official 15+5 album
  }
  return { version: DEFAULT_VERSION, cards: defaults() };
}

async function readImage(file) {
  if (!file.type.startsWith('image/') || file.size > 25000000) throw Error('請使用 25 MB 以內的圖片。');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function shuffledMain(cards) {
  const deck = cards.filter(c => !c.bonus);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// Printing uses an isolated document so hidden answers and the lobby never print.
function printDeck(cards) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;height:1px;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument;
  const card = c => `<figure>${photo(c)}<figcaption>${escapeHTML(c.id)}</figcaption></figure>`;
  doc.head.innerHTML = `<style>@page{size:A4;margin:10mm}body{margin:0}section{display:grid;grid-template-columns:repeat(2,1fr);break-before:page}section:first-child{break-before:auto}figure{margin:0;border:1px dashed #888;display:flex;align-items:center;justify-content:center;gap:4mm;height:53mm;break-inside:avoid}figcaption{font:bold 22pt monospace}.m4-photo{width:56mm;height:49.78mm;object-fit:contain;background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}</style>`;
  const bonusCards = cards.filter(c => c.bonus);
  doc.body.innerHTML = [shuffledMain(cards), shuffledMain(cards), bonusCards]
    .map(set => '<section>' + set.map(card).join('') + '</section>')
    .join('');
  frame.contentWindow.onafterprint = () => frame.remove();
  Promise.all([...doc.images].map(img => img.decode())).then(() => frame.contentWindow.print())
    .catch(() => { frame.remove(); alert('有圖片無法列印，請確認圖片已載入。'); });
}

export async function manage(voice, toast) {
  if (!confirm('回憶管理會顯示答案、日期與延長賽照片。請先暫停鏡像投影，再按確定。')) return;
  voice.stop();
  const data = await loadAlbum();
  let cards = data.cards, index = 0, dirty = false, busy = false;
  const dlg = document.createElement('dialog');
  dlg.className = 'm4-editor';
  document.body.append(dlg);
  dlg.innerHTML = `<header><h2>回憶管理（15 張正賽＋5 張延長賽）</h2><button data-edit="close">關閉</button></header>
    <p>僅儲存在這台裝置。請先儲存再匯出備份。X1–X5 為延長賽題庫，不可排在正賽頭尾之外。</p>
    <nav></nav><section></section><p role="status"></p>
    <footer><button data-edit="save" class="m4-gold">儲存相簿</button><button data-edit="print">列印兩套 15 張＋5 張延長賽</button>
    <button data-edit="export">匯出</button><button data-edit="import">匯入</button><input hidden type="file" accept=".json" id="m4-import">
    <button data-edit="reset">還原正式相簿</button></footer>`;
  const find = s => dlg.querySelector(s);
  const status = t => { find('[role=status]').textContent = t; };
  function paint() {
    const c = cards[index];
    find('nav').innerHTML = cards.map((v, i) => `<button data-index="${i}" aria-pressed="${i === index}">${v.id}</button>`).join('');
    find('section').innerHTML = `<div>${photo(c)}<label>更換照片 ${c.id}<input type="file" accept="image/*" id="m4-file"></label></div>
      <div><label>拍攝日期<input type="date" value="${c.date}" name="date"></label><label>同日順序<input type="number" min="1" max="99" value="${c.order}" name="order"></label>
      <label>回憶標題／故事<textarea rows="4" maxlength="360" name="story">${escapeHTML(c.story)}</textarea></label>
      <small>${original(c) ? '內建旁白 · 曉臻' : '自訂內容 · 瀏覽器朗讀'}</small></div>`;
  }
  function close() {
    if (!busy && (!dirty || confirm('放棄尚未儲存的變更？'))) { dlg.close(); dlg.remove(); }
  }
  dlg.oncancel = e => { e.preventDefault(); close(); };
  dlg.oninput = e => {
    const { name, value } = e.target;
    if (!name) return;
    cards[index][name] = name === 'order' ? Number(value) : value;
    dirty = true;
    status('尚未儲存');
    find('small').textContent = original(cards[index]) ? '內建旁白 · 曉臻' : '自訂內容 · 瀏覽器朗讀';
  };
  async function task(fn) {
    if (busy) return;
    busy = true;
    dlg.querySelectorAll('input,button,textarea').forEach(x => { x.disabled = true; });
    try { await fn(); } catch (e) { status(e.message || '操作失敗，請檢查檔案或儲存空間。'); }
    finally { busy = false; dlg.querySelectorAll('input,button,textarea').forEach(x => { x.disabled = false; }); }
  }
  dlg.onchange = e => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    task(async () => {
      if (e.target.id === 'm4-file') cards[index].image = await readImage(file);
      else {
        if (file.size > 46000000) throw Error('備份檔過大。');
        const next = validate(JSON.parse(await file.text()).cards);
        for (const c of next) if (c.image) { const im = new Image(); im.src = c.image; await im.decode(); }
        if (!confirm('用備份替換編輯內容？儲存後才會生效。')) return;
        cards = next; index = 0;
      }
      dirty = true; paint(); status('尚未儲存');
    });
  };
  dlg.onclick = e => {
    const { edit, index: i } = e.target.dataset;
    if (i !== undefined) { index = Number(i); paint(); return; }
    if (edit === 'close') return close();
    if (edit === 'import') return find('#m4-import').click();
    if (edit === 'reset' && confirm('還原為內建 15＋5 正式相簿？按儲存後才會生效。')) {
      cards = defaults(); dirty = true; paint(); status('尚未儲存');
    }
    if (!['save', 'print', 'export'].includes(edit)) return;
    task(async () => {
      const list = validate(cards);
      if (edit === 'save') {
        await idbSet(KEY, { version: Date.now().toString(), cards: list });
        cards = list; dirty = false; paint(); status('已儲存 · ' + demo(cards));
      } else if (dirty) status('請先儲存變更。');
      else if (edit === 'print') printDeck(list);
      else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify({ cards: list })], { type: 'application/json' }));
        link.download = 'friendship-album-15.json'; link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 3000);
        status('備份含照片與答案，請妥善保管。');
      }
    });
  };
  paint(); status(demo(cards)); dlg.showModal();
}
