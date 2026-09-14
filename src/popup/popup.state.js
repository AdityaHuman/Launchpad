// popup.state.js — State management, storage, favicon cache
'use strict';
import { uid } from '../utils/uid.js';
import { normaliseUrl } from '../utils/url.js';
export { uid, normaliseUrl };

// ── State ───────────────────────────────────────────────
export let shortcuts     = [];
export let folders       = [];
export let settings      = {};
export let customIcons   = {};
export let favIconCache  = {}; // { [hostname]: { url, ts } }

const FAV_TTL = 7 * 24 * 60 * 60 * 1000;

function favCacheUrl(hostname) {
  const e = favIconCache[hostname];
  if (!e) return null;
  // Handle legacy bare-string entries
  if (typeof e === 'string') return e;
  if (Date.now() - e.ts > FAV_TTL) return null;
  return e.url || null;
}
export let tabFavMap     = {};
export let currentFolder = null;
export let viewMode      = 'grid';

// ── Favicon cache (IndexedDB) ───────────────────────────
const DB_NAME = 'launchpad';
const DB_VERSION = 1;
const FAV_STORE = 'favicons';
let favDB = null;
const memFavCache = new Map();
const brokenFavs = new Set();
const pendingFavs = new Map();

export function setShortcuts(v) { shortcuts = v; }
export function setFolders(v) { folders = v; }
export function setSettings(v) { settings = v; }
export function setCurrentFolder(v) { currentFolder = v; }
export function setViewMode(v) { viewMode = v; }
export function setCustomIcons(v) { customIcons = v; }
export function setFavIconCache(v) { favIconCache = v; }
export function getMemFavCache() { return memFavCache; }
export function getBrokenFavs() { return brokenFavs; }

// ── IndexedDB ───────────────────────────────────────────
export function openFavDB() {
  return new Promise(resolve => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FAV_STORE)) {
        req.result.createObjectStore(FAV_STORE, { keyPath: 'hostname' });
      }
    };
    req.onsuccess = () => { favDB = req.result; resolve(favDB); };
    req.onerror = () => resolve(null);
  });
}

export async function getFavFromDB(hostname) {
  if (!favDB) return null;
  return new Promise(resolve => {
    const tx = favDB.transaction(FAV_STORE, 'readonly');
    const req = tx.objectStore(FAV_STORE).get(hostname);
    req.onsuccess = () => {
      const e = req.result;
      if (!e) return resolve(null);
      if (Date.now() - e.ts > FAV_TTL) { delFavFromDB(hostname); return resolve(null); }
      resolve(e.url);
    };
    req.onerror = () => resolve(null);
  });
}

export async function setFavInDB(hostname, url) {
  if (!favDB || !hostname || !url || url.startsWith('data:')) return;
  const tx = favDB.transaction(FAV_STORE, 'readwrite');
  tx.objectStore(FAV_STORE).put({ hostname, url, ts: Date.now() });
}

async function delFavFromDB(hostname) {
  if (!favDB) return;
  favDB.transaction(FAV_STORE, 'readwrite').objectStore(FAV_STORE).delete(hostname);
}

export async function clearExpiredFavCache() {
  if (!favDB) return;
  const tx = favDB.transaction(FAV_STORE, 'readwrite');
  const req = tx.objectStore(FAV_STORE).openCursor();
  req.onsuccess = () => {
    const c = req.result;
    if (!c) return;
    if (Date.now() - c.value.ts > 7 * 24 * 60 * 60 * 1000) c.delete();
    c.continue();
  };
}

// ── Favicon resolution ──────────────────────────────────
function getFavSources(url) {
  let origin, hostname;
  try { const u = new URL(url); origin = u.origin; hostname = u.hostname; } catch { return []; }
  return [
    tabFavMap[hostname] || null,
    memFavCache.get(hostname) || null,
    favCacheUrl(hostname),
    `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(origin)}&size=32`,
    `https://icons.duckduckgo.com/ip3/${hostname}.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(origin)}&sz=32`,
  ].filter(s => s && !brokenFavs.has(s));
}

function dedupe(arr) { return [...new Set(arr)]; }

export async function resolveFav(url) {
  let hostname;
  try { hostname = new URL(url).hostname; } catch { return null; }
  if (memFavCache.has(hostname)) return memFavCache.get(hostname);
  if (pendingFavs.has(hostname)) return pendingFavs.get(hostname);

  const promise = (async () => {
    const dbCached = await getFavFromDB(hostname);
    if (dbCached && !brokenFavs.has(dbCached)) { memFavCache.set(hostname, dbCached); return dbCached; }
    const cachedUrl = favCacheUrl(hostname);
    if (cachedUrl && !brokenFavs.has(cachedUrl)) {
      memFavCache.set(hostname, cachedUrl);
      return cachedUrl;
    }
    const sources = dedupe(getFavSources(url));
    for (const src of sources) {
      const ok = await testFav(src);
      if (ok) {
        memFavCache.set(hostname, src);
        setFavInDB(hostname, src);
        const existing = favCacheUrl(hostname);
        if (existing !== src) { favIconCache[hostname] = { url: src, ts: Date.now() }; chrome.storage.local.set({ favIconCache }); }
        return src;
      }
    }
    return null;
  })();

  pendingFavs.set(hostname, promise);
  const result = await promise;
  pendingFavs.delete(hostname);
  return result;
}

function testFav(url) {
  return new Promise(resolve => {
    if (!url || brokenFavs.has(url)) return resolve(false);
    const img = new Image();
    let settled = false;
    let timer = null;
    const done = ok => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(ok);
    };
    img.onload = () => done(img.naturalWidth >= 4 && img.naturalHeight >= 4);
    img.onerror = () => { brokenFavs.add(url); done(false); };
    img.src = url;
    timer = setTimeout(() => { brokenFavs.add(url); done(false); }, 4000);
  });
}

export async function refreshSingleFav(url) {
  let hostname;
  try { hostname = new URL(url).hostname; } catch { return; }
  memFavCache.delete(hostname);
  const cached = favCacheUrl(hostname);
  if (cached) brokenFavs.delete(cached);
  await resolveFav(url);
}

export async function refreshAllFavs() {
  memFavCache.clear();
  brokenFavs.clear();
  await clearExpiredFavCache();
}

// ── Settings helpers ────────────────────────────────────
export function defSettings() {
  return {
    theme: 'dark',
    cols: 4,
    rows: 4,
    iconSize: 36,
    gridHeight: 'fixed',
    behaviour: 'smart',
    compactMode: false,
    viewMode: 'grid',
    showLabels: true,
    closeOnOpen: true,
    tileRadius: 12,
    animSpeed: 'normal',
    rememberFolder: true,
  };
}

export function seedShortcuts() {
  return [
    { id: uid(), name: 'Google',    url: 'https://google.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'YouTube',   url: 'https://youtube.com',     behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'GitHub',    url: 'https://github.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Gmail',     url: 'https://mail.google.com', behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Reddit',    url: 'https://reddit.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Wikipedia', url: 'https://wikipedia.org',   behaviour: 'inherit', folderId: null, iconUrl: null },
  ];
}


export function getFolderFamilyIds(startId) {
  const ids = [startId];
  let currentIds = [startId];
  while (currentIds.length > 0) {
    const nextIds = folders.filter(f => currentIds.includes(f.parentId)).map(f => f.id);
    ids.push(...nextIds);
    currentIds = nextIds;
  }
  return ids;
}

// ── Storage compression ─────────────────────────────────
// Compact schema: { i:id, n:name, u:url, f:folderId, b:behaviour, ic:iconUrl }
function packShortcut(sc) {
  return {
    i: sc.id,
    n: sc.name,
    u: sc.url,
    f: sc.folderId || null,
    b: sc.behaviour || 'inherit',
    ...(sc.iconUrl ? { ic: sc.iconUrl } : {}),
    ...(sc.createdAt ? { t: sc.createdAt } : {}),
  };
}

function unpackShortcut(p) {
  // Already expanded (legacy) — pass through
  if (p.name !== undefined) return p;
  return {
    id: p.i, name: p.n, url: p.u,
    folderId: p.f || null,
    behaviour: p.b || 'inherit',
    iconUrl: p.ic || null,
    createdAt: p.t || null,
  };
}

export function packShortcuts(list) { return list.map(packShortcut); }
export function unpackShortcuts(list) { return list.map(unpackShortcut); }

// Central save function — always compresses before writing.
// Bulk data (shortcuts) lives in chrome.storage.local (large quota);
// small metadata (folders, settings) stays in chrome.storage.sync.
export function saveSyncState() {
  const packed = packShortcuts(shortcuts);
  const bytesEst = JSON.stringify({ shortcuts: packed, folders, settings }).length;
  if (bytesEst > 100 * 1024) {
    console.warn('[Launchpad] saveSyncState: payload ~' + Math.round(bytesEst / 1024) + 'KB — approaching Chrome Sync quota!');
  }
  chrome.storage.local.set({ shortcuts: packed }).catch(err =>
    console.warn('[Launchpad] saveSyncState (local) failed:', err)
  );
  chrome.storage.sync.set({ folders, settings }).catch(err =>
    console.warn('[Launchpad] saveSyncState (sync) failed:', err)
  );
}

// Debounce helper (also used for search)
export function debounce(fn, delay) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
}
