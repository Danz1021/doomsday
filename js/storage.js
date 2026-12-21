// 本機持久化儲存（IndexedDB + LocalStorage），支援離線與 GitHub Pages 匯入本機人員包

const DB_NAME = 'doomsday_2026_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

const KEY_PLAYERS = 'players_v1';
const KEY_THEME = 'doomsday_theme_v2';
const KEY_ECO = 'doomsday_eco_v1';
const KEY_GAME_STATE = 'game_state_v1';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function idbSet(key, value) {
  const db = await openDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDelete(key) {
  const db = await openDB();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function getSavedTheme() {
  try {
    return localStorage.getItem(KEY_THEME) || 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(mode) {
  try {
    localStorage.setItem(KEY_THEME, mode);
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function getSavedEcoMode() {
  try {
    return localStorage.getItem(KEY_ECO) === '1';
  } catch {
    return false;
  }
}

export function saveEcoMode(enabled) {
  try {
    localStorage.setItem(KEY_ECO, enabled ? '1' : '0');
  } catch {}
}

function normalizePlayer(raw, idx) {
  const id = String(raw.id ?? String(idx + 1).padStart(2, '0')).trim();
  return {
    id,
    name: String(raw.name || `玩家 ${id}`).trim(),
    avatar: raw.avatar || '',
    avatarDataUrl: raw.avatarDataUrl || '',
    status: ['active', 'rest', 'absent'].includes(raw.status) ? raw.status : 'active',
    roleNote: raw.roleNote || '',
    cardTheme: raw.cardTheme || '',
    title: raw.title || '',
    bio: raw.bio || '',
    scores: raw.scores && typeof raw.scores === 'object' ? raw.scores : {}
  };
}

// 完整角色介紹只在本機提供。Pages 與乾淨工作目錄使用隨站名單。
export async function fetchLocalSeedPlayers() {
  const sources = [
    ['./players.json', 'local'],
    ['./players.public.json', 'bundled'],
    ['./players.example.json', 'example']
  ];
  for (const [path, source] of sources) {
    try {
      const res = await fetch(path, { cache: 'no-store' });
      if (!res.ok) continue;
      const list = await res.json();
      if (Array.isArray(list) && list.length) {
        return { source, players: list.map(normalizePlayer) };
      }
    } catch {
      // 選用檔案缺少或格式不符時，繼續嘗試下一份名單。
    }
  }
  return { source: 'empty', players: [] };
}

export async function loadPlayers() {
  const cached = await idbGet(KEY_PLAYERS);
  if (cached && Array.isArray(cached.players) && cached.players.length > 0) {
    // 若處於本機環境，當原快取是示範檔或缺少最新角色卡欄位時，自動與 players.json 合併補齊
    const localSeed = await fetchLocalSeedPlayers();
    if (['local', 'bundled'].includes(localSeed.source)) {
      if (cached.source === 'example') {
        await savePlayers(localSeed.players, localSeed.source);
        return localSeed;
      }
      const seedMap = new Map(localSeed.players.map(p => [p.id, p]));
      let enriched = false;
      const merged = cached.players.map((raw, idx) => {
        const p = normalizePlayer(raw, idx);
        const s = seedMap.get(p.id);
        if (s && ((!p.avatar && !p.avatarDataUrl && s.avatar) || (!p.cardTheme && s.cardTheme) ||
            (!p.title && s.title) || (!p.bio && s.bio))) {
          enriched = true;
          return {
            ...p,
            avatar: p.avatar || s.avatar,
            cardTheme: p.cardTheme || s.cardTheme,
            title: p.title || s.title,
            bio: p.bio || s.bio,
            roleNote: p.roleNote || s.roleNote
          };
        }
        return p;
      });
      if (enriched) {
        await savePlayers(merged, cached.source || 'local');
        return { source: cached.source || 'local', players: merged };
      }
    }
    return {
      source: cached.source || 'cached',
      players: cached.players.map(normalizePlayer)
    };
  }

  const seed = await fetchLocalSeedPlayers();
  if (seed.players.length > 0) {
    await savePlayers(seed.players, seed.source);
  }
  return seed;
}

export async function savePlayers(players, source = 'custom') {
  const normalized = players.map(normalizePlayer);
  await idbSet(KEY_PLAYERS, {
    source,
    updatedAt: new Date().toISOString(),
    players: normalized
  });
  return normalized;
}

export async function resetPlayersToLocalSeed() {
  await idbDelete(KEY_PLAYERS);
  const seed = await fetchLocalSeedPlayers();
  if (seed.players.length > 0) {
    await savePlayers(seed.players, seed.source);
  }
  return seed;
}

export async function loadGameState() {
  const state = await idbGet(KEY_GAME_STATE);
  return {
    completedIds: Array.isArray(state?.completedIds) ? state.completedIds : [],
    inProgressId: state?.inProgressId || null,
    sessions: state?.sessions && typeof state.sessions === 'object' ? state.sessions : {},
    results: state?.results && typeof state.results === 'object' ? state.results : {}
  };
}

export async function saveGameState(state) {
  await idbSet(KEY_GAME_STATE, state);
}

// 將圖片 URL 或 File 轉成輕量高品質 DataURL（匯出可攜式人員包給 GitHub Pages 用）
export function imageUrlToDataUrl(url, maxSize = 512) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve('');
    img.src = url;
  });
}

export function fileToAvatarDataUrl(file, maxSize = 512) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = await imageUrlToDataUrl(reader.result, maxSize);
      resolve(dataUrl || reader.result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// One transaction keeps the lobby, ranking and individual records in sync.
export async function commitRound(gameState, players, source) {
  const db = await openDB();
  const normalized = players.map(normalizePlayer);
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      store.put(gameState, KEY_GAME_STATE);
      store.put({ players: normalized, source, updatedAt: new Date().toISOString() }, KEY_PLAYERS);
    });
    return normalized;
  } finally {
    db.close();
  }
}
