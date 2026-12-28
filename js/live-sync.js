// Firebase Realtime Database 即時同步模組（支援大廳即時分數推播、GAME 05 手機交卷與防斷線降級）
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getDatabase,
  ref,
  set,
  update,
  onValue,
  get,
  remove,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
import { GAMES } from './games-data.js';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyD2rK1Z1hR6J2ziJwqp0UrC2iVLOOHw50s',
  authDomain: 'doomsday-nye.firebaseapp.com',
  databaseURL: 'https://doomsday-nye-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'doomsday-nye',
  storageBucket: 'doomsday-nye.firebasestorage.app',
  messagingSenderId: '1056577815624',
  appId: '1:1056577815624:web:8012358e5c39c4f554c47d'
};

const KEY_ROOM_ID = 'doomsday_live_room_v1';

let dbInstance = null;
function getDb() {
  if (dbInstance) return dbInstance;
  const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  dbInstance = getDatabase(app);
  return dbInstance;
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'NYE';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function getSavedRoomId() {
  try {
    const saved = localStorage.getItem(KEY_ROOM_ID);
    if (saved && /^[A-Z0-9_-]{3,20}$/i.test(saved)) return saved.toUpperCase();
  } catch {}
  const fresh = generateRoomCode();
  saveRoomId(fresh);
  return fresh;
}

export function saveRoomId(code) {
  const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!clean) return getSavedRoomId();
  try { localStorage.setItem(KEY_ROOM_ID, clean); } catch {}
  return clean;
}

export function buildPlayerJoinUrl(roomId) {
  const base = new URL('./play.html', window.location.href);
  base.searchParams.set('room', roomId);
  return base.toString();
}

// 計算 12 位玩家即時總分與第一名次數（與總排行榜一致，避免重複計算寄生分）
export function buildLiveBoardPayload(players, gameState) {
  const completedIds = Array.isArray(gameState?.completedIds) ? gameState.completedIds : [];
  const results = gameState?.results || {};

  const roster = players.map(p => {
    let totalPoints = 0;
    let wins = 0;
    const perGame = {};

    GAMES.forEach(g => {
      const r = results[g.id]?.playerResults?.[p.id];
      if (!r || r.role === 'rest') {
        perGame[g.id] = { role: 'rest', points: 0, rank: null };
      } else {
        const pts = Number(r.points) || 0;
        totalPoints += pts;
        if (r.rank === 1) wins += 1;
        perGame[g.id] = {
          role: r.role || 'play',
          points: pts,
          rank: r.rank ?? null,
          teamName: r.teamName || ''
        };
      }
    });

    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar || '',
      status: p.status || 'active',
      totalPoints,
      wins,
      perGame
    };
  });

  return {
    meta: {
      updatedAt: Date.now(),
      completedIds,
      completedCount: completedIds.length,
      totalGames: GAMES.length
    },
    players: roster
  };
}

export async function publishLiveBoard(roomId, players, gameState) {
  try {
    const db = getDb();
    const payload = buildLiveBoardPayload(players, gameState);
    await update(ref(db, `rooms/${roomId}`), {
      meta: payload.meta,
      players: payload.players
    });
    return true;
  } catch (err) {
    console.warn('[live-sync] publishLiveBoard failed:', err?.message || err);
    return false;
  }
}

export async function resetLiveRoom(roomId, players, gameState) {
  try {
    const db = getDb();
    const payload = buildLiveBoardPayload(players, gameState);
    await set(ref(db, `rooms/${roomId}`), {
      meta: payload.meta,
      players: payload.players,
      game05: { status: 'idle', updatedAt: Date.now() },
      submissions05: null
    });
    return true;
  } catch (err) {
    console.warn('[live-sync] resetLiveRoom failed:', err?.message || err);
    return false;
  }
}

// ==================== GAME 05 手機作答同步 ====================
export async function publishGame05State(roomId, { status, until = null, choices = [], version = '' }) {
  try {
    const db = getDb();
    await set(ref(db, `rooms/${roomId}/game05`), {
      status, // 'idle' | 'open' | 'locked'
      until,
      choices, // shuffled 15 candidate names (ZERO answer-key spoilers!)
      version,
      updatedAt: Date.now()
    });
    return true;
  } catch (err) {
    console.warn('[live-sync] publishGame05State failed:', err?.message || err);
    return false;
  }
}

export async function clearGame05Submissions(roomId) {
  try {
    const db = getDb();
    await remove(ref(db, `rooms/${roomId}/submissions05`));
    return true;
  } catch {
    return false;
  }
}

export function subscribeGame05Submissions(roomId, onData) {
  try {
    const db = getDb();
    return onValue(ref(db, `rooms/${roomId}/submissions05`), (snap) => {
      onData(snap.val() || {});
    }, (err) => {
      console.warn('[live-sync] subscribeGame05Submissions error:', err?.message || err);
    });
  } catch {
    return () => {};
  }
}

export async function fetchGame05Submissions(roomId) {
  try {
    const db = getDb();
    const snap = await get(ref(db, `rooms/${roomId}/submissions05`));
    return snap.val() || {};
  } catch {
    return {};
  }
}

// ==================== 玩家手機端 API ====================
export function subscribeRoom(roomId, onUpdate, onError) {
  try {
    const db = getDb();
    return onValue(ref(db, `rooms/${roomId}`), (snap) => {
      onUpdate(snap.val() || null);
    }, (err) => {
      onError?.(err);
    });
  } catch (err) {
    onError?.(err);
    return () => {};
  }
}

export async function submitGame05Sheet(roomId, playerId, answers) {
  const db = getDb();
  await set(ref(db, `rooms/${roomId}/submissions05/${playerId}`), {
    answers, // { '0': 'Name', ..., '14': 'Name' }
    submittedAt: Date.now()
  });
  return true;
}

// ==================== 續攤小遊戲同步（誰是臥底 / 數位眼色 Game） ====================
export async function publishPartyState(roomId, partyState) {
  try {
    const db = getDb();
    await set(ref(db, `rooms/${roomId}/party/state`), {
      ...partyState,
      updatedAt: Date.now()
    });
    return true;
  } catch (err) {
    console.warn('[live-sync] publishPartyState failed:', err?.message || err);
    return false;
  }
}

export async function clearPartyNode(roomId, subPath) {
  try {
    const db = getDb();
    await remove(ref(db, `rooms/${roomId}/party/${subPath}`));
    return true;
  } catch {
    return false;
  }
}

export function subscribePartyNode(roomId, subPath, onData) {
  try {
    const db = getDb();
    return onValue(ref(db, `rooms/${roomId}/party/${subPath}`), (snap) => {
      onData(snap.val() || {});
    }, (err) => {
      console.warn('[live-sync] subscribePartyNode error:', err?.message || err);
    });
  } catch {
    return () => {};
  }
}

export async function submitUndercoverVote(roomId, roundId, voterId, targetId) {
  const db = getDb();
  await set(ref(db, `rooms/${roomId}/party/undercoverVotes/${roundId}/${voterId}`), {
    targetId,
    votedAt: serverTimestamp()
  });
  return true;
}

export async function pressNunchiButton(roomId, roundId, playerId) {
  const db = getDb();
  await set(ref(db, `rooms/${roomId}/party/nunchiPresses/${roundId}/${playerId}`), {
    pressedAt: serverTimestamp()
  });
  return true;
}

// ==================== GAME 04 隊長手機交卷（正賽 15 格＋延長賽秘密選位） ====================
export async function publishGame04State(roomId, payload) {
  try {
    const db = getDb();
    await set(ref(db, `rooms/${roomId}/game04`), {
      ...payload,
      updatedAt: Date.now()
    });
    return true;
  } catch (err) {
    console.warn('[live-sync] publishGame04State failed:', err?.message || err);
    return false;
  }
}

export async function clearGame04Submissions(roomId) {
  try {
    const db = getDb();
    await remove(ref(db, `rooms/${roomId}/submissions04`));
    return true;
  } catch {
    return false;
  }
}

export function subscribeGame04Submissions(roomId, onData) {
  try {
    const db = getDb();
    return onValue(ref(db, `rooms/${roomId}/submissions04`), (snap) => {
      onData(snap.val() || {});
    }, (err) => {
      console.warn('[live-sync] subscribeGame04Submissions error:', err?.message || err);
    });
  } catch {
    return () => {};
  }
}

export async function submitGame04Order(roomId, teamIdx, order, byName) {
  const db = getDb();
  await set(ref(db, `rooms/${roomId}/submissions04/main/team_${teamIdx}`), {
    order,
    byName: byName || '',
    submittedAt: Date.now()
  });
  return true;
}

export async function submitGame04Bonus(roomId, otIdx, teamIdx, gap, byName) {
  const db = getDb();
  await set(ref(db, `rooms/${roomId}/submissions04/bonus_${otIdx}/team_${teamIdx}`), {
    gap,
    byName: byName || '',
    submittedAt: Date.now()
  });
  return true;
}
