// Local storage: IndexedDB with a localStorage mirror as a fallback.
import { buildInitialState } from './seed.js';
import { applyBlock, extendBlock, endCricket, homeCardio, SWITCH_DATE } from './block2.js';
import * as U from './util.js';

const DB_NAME = 'jt-training';
const STORE = 'kv';
const KEY = 'state';
const LS_KEY = 'jt-training-state';

let db = null;
export let state = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGet() {
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(KEY);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function idbPut(value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadState() {
  let loaded = null;
  try {
    db = await openDb();
    loaded = await idbGet();
  } catch (e) {
    console.warn('IndexedDB unavailable, using localStorage', e);
  }
  if (!loaded) {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) loaded = JSON.parse(raw);
    } catch (e) { /* ignore */ }
  }
  state = loaded ? migrate(loaded) : buildInitialState();
  const saved = saveState(); // also stores anything migrate() changed
  if (!loaded) await saved;
  try { navigator.storage?.persist?.(); } catch (e) { /* ignore */ }
  return state;
}

// Keep older backups loadable as the data model grows.
function migrate(s) {
  const fresh = buildInitialState();
  for (const k of Object.keys(fresh)) if (s[k] === undefined) s[k] = fresh[k];
  for (const k of Object.keys(fresh.settings)) if (s.settings[k] === undefined && !['startWeightPending', 'firstDay'].includes(k)) s.settings[k] = fresh.settings[k];
  for (const k of Object.keys(fresh.program)) if (s.program[k] === undefined) s.program[k] = fresh.program[k];
  // v5: block 2. Phones on block 1 keep it until the switch date (or until the user switches early);
  // anything older goes straight to the new block.
  const v = s.seedVersion || 1;
  if (v < 5) {
    s.program.exerciseImages = { ...fresh.program.exerciseImages, ...s.program.exerciseImages };
    if (v === 4) s.pendingBlock = true;
    else applyBlock(s);
  }
  if (s.pendingBlock && U.today() >= SWITCH_DATE) applyBlock(s);
  if (v === 5) extendBlock(s);
  if (v === 5 || v === 6) endCricket(s);
  if (v >= 5 && v < 8) homeCardio(s);
  s.seedVersion = Math.max(s.seedVersion || 1, fresh.seedVersion);
  return s;
}

let saveTimer = null;
export function saveState() {
  clearTimeout(saveTimer);
  return new Promise((resolve) => {
    saveTimer = setTimeout(async () => {
      const plain = JSON.parse(JSON.stringify(state));
      try { if (db) await idbPut(plain); } catch (e) { console.warn('IDB save failed', e); }
      try { localStorage.setItem(LS_KEY, JSON.stringify(plain)); } catch (e) { /* quota */ }
      resolve();
    }, 120);
  });
}

export function replaceState(next) {
  state = migrate(next);
  return saveState();
}

// Move to the new block now, or on the switch date if the app was left open overnight.
export function switchBlock(force = false) {
  if (!state.pendingBlock || (!force && U.today() < SWITCH_DATE)) return false;
  applyBlock(state);
  saveState();
  return true;
}

export function resetState() {
  state = buildInitialState();
  return saveState();
}

// ---- day records --------------------------------------------------------------
export function day(iso) {
  if (!state.days[iso]) state.days[iso] = { weight: null, mobility: false, n: {}, kcal: null, proteinG: null };
  return state.days[iso];
}
export function peekDay(iso) {
  return state.days[iso] || null;
}
