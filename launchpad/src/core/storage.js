// src/core/storage.js — Centralized storage with IndexedDB for favicon cache
'use strict';

const DB_NAME = 'launchpad';
const DB_VERSION = 1;
const FAV_STORE = 'favicons';

let db = null;

// ── IndexedDB for favicon cache ──────────────────────────
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FAV_STORE)) {
        db.createObjectStore(FAV_STORE, { keyPath: 'hostname' });
      }
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

export async function initStorage() {
  try { await openDB(); } catch { /* fallback to chrome.storage.local */ }
}

// ── Favicon cache via IndexedDB ──────────────────────────
export async function getFavCache(hostname) {
  if (!db) return null;
  return new Promise(resolve => {
    const tx = db.transaction(FAV_STORE, 'readonly');
    const store = tx.objectStore(FAV_STORE);
    const req = store.get(hostname);
    req.onsuccess = () => {
      const entry = req.result;
      if (!entry) return resolve(null);
      if (Date.now() - entry.ts > 7 * 24 * 60 * 60 * 1000) {
        removeFavCache(hostname);
        return resolve(null);
      }
      resolve(entry.url);
    };
    req.onerror = () => resolve(null);
  });
}

export async function setFavCache(hostname, url) {
  if (!db || !hostname || !url) return;
  return new Promise(resolve => {
    const tx = db.transaction(FAV_STORE, 'readwrite');
    const store = tx.objectStore(FAV_STORE);
    store.put({ hostname, url, ts: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function removeFavCache(hostname) {
  if (!db) return;
  const tx = db.transaction(FAV_STORE, 'readwrite');
  tx.objectStore(FAV_STORE).delete(hostname);
}

export async function getAllFavCache() {
  if (!db) return {};
  return new Promise(resolve => {
    const tx = db.transaction(FAV_STORE, 'readonly');
    const req = tx.objectStore(FAV_STORE).getAll();
    req.onsuccess = () => {
      const map = {};
      for (const entry of req.result) {
        if (Date.now() - entry.ts <= 7 * 24 * 60 * 60 * 1000) {
          map[entry.hostname] = entry.url;
        }
      }
      resolve(map);
    };
    req.onerror = () => resolve({});
  });
}

export async function clearStaleFavCache() {
  if (!db) return;
  const tx = db.transaction(FAV_STORE, 'readwrite');
  const store = tx.objectStore(FAV_STORE);
  const req = store.openCursor();
  req.onsuccess = () => {
    const cursor = req.result;
    if (!cursor) return;
    if (Date.now() - cursor.value.ts > 7 * 24 * 60 * 60 * 1000) {
      cursor.delete();
    }
    cursor.continue();
  };
}

// ── Chrome storage wrappers ──────────────────────────────
export function getSync(keys) {
  return new Promise(resolve => {
    chrome.storage.sync.get(keys, resolve);
  });
}

export function setSync(data) {
  return new Promise(resolve => {
    chrome.storage.sync.set(data, resolve);
  });
}

export function getLocal(keys) {
  return new Promise(resolve => {
    chrome.storage.local.get(keys, resolve);
  });
}

export function setLocal(data) {
  return new Promise(resolve => {
    chrome.storage.local.set(data, resolve);
  });
}

export function removeLocal(keys) {
  return new Promise(resolve => {
    chrome.storage.local.remove(keys, resolve);
  });
}

// ── Settings defaults ────────────────────────────────────
export function defaultSettings() {
  return {
    theme: 'dark',
    cols: 4,
    rows: 4,
    iconSize: 36,
    gridHeight: 'fixed',
    behaviour: 'smart',
    compactMode: false,
    viewMode: 'grid',
  };
}

// ── Seed shortcuts ───────────────────────────────────────
export function seedShortcuts() {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return [
    { id: uid(), name: 'Google',    url: 'https://google.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'YouTube',   url: 'https://youtube.com',     behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'GitHub',    url: 'https://github.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Gmail',     url: 'https://mail.google.com', behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Reddit',    url: 'https://reddit.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Wikipedia', url: 'https://wikipedia.org',   behaviour: 'inherit', folderId: null, iconUrl: null },
  ];
}

// ── Storage change listener helper ───────────────────────
export function onStorageChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    const updates = {};
    if (area === 'sync') {
      if (changes.shortcuts) updates.shortcuts = changes.shortcuts.newValue;
      if (changes.folders)   updates.folders   = changes.folders.newValue;
      if (changes.settings)  updates.settings  = changes.settings.newValue;
    }
    if (area === 'local') {
      if (changes.customIcons) updates.customIcons = changes.customIcons.newValue;
    }
    if (Object.keys(updates).length) callback(updates, area);
  });
}
