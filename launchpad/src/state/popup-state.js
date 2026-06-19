// src/state/popup-state.js — Popup-specific state management
'use strict';

import { Store } from './store.js';

/**
 * WHY POPUP STATE IS SEPARATE:
 *
 * Popup has UI-only state (currentFolder, viewMode, qaSheetOpen)
 * that settings page doesn't need. Mixing them causes:
 * - Unnecessary re-renders when irrelevant state changes
 * - Harder to reason about what affects what
 * - Settings page accidentally reading popup-only state
 *
 * Data state (shortcuts, folders, settings) is shared via chrome.storage.
 * UI state (currentFolder, viewMode) is popup-only.
 */

// Default settings
function defSettings() {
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

// Seed shortcuts for first-time users
function seedShortcuts() {
  return [
    { id: uid(), name: 'Google',    url: 'https://google.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'YouTube',   url: 'https://youtube.com',     behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'GitHub',    url: 'https://github.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Gmail',     url: 'https://mail.google.com', behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Reddit',    url: 'https://reddit.com',      behaviour: 'inherit', folderId: null, iconUrl: null },
    { id: uid(), name: 'Wikipedia', url: 'https://wikipedia.org',   behaviour: 'inherit', folderId: null, iconUrl: null },
  ];
}

// Create the popup store with initial state
export const store = new Store({
  // Data state (persisted to chrome.storage)
  shortcuts:    [],
  folders:      [],
  settings:     defSettings(),
  customIcons:  {},
  favIconCache: {},

  // UI state (ephemeral — lost on popup close)
  currentFolder: null,
  viewMode:      'grid',
  qaSheetOpen:   false,
  searchQuery:   '',
});

// ── Storage sync helpers ─────────────────────────────────

/** Save data state to chrome.storage.sync */
export function saveToSync() {
  const s = store.getState();
  chrome.storage.sync.set({
    shortcuts: s.shortcuts,
    folders:   s.folders,
    settings:  s.settings,
  });
}

/** Save local-only data to chrome.storage.local */
export function saveToLocal() {
  const s = store.getState();
  chrome.storage.local.set({
    customIcons:  s.customIcons,
    favIconCache: s.favIconCache,
  });
}

/** Load all data from chrome.storage into the store */
export async function loadFromStorage() {
  const [sync, local] = await Promise.all([
    chrome.storage.sync.get(['shortcuts', 'folders', 'settings']),
    chrome.storage.local.get(['customIcons', 'favIconCache', 'pendingAdd']),
  ]);

  const shortcuts = sync.shortcuts || seedShortcuts();
  const folders   = sync.folders   || [];
  const settings  = { ...defSettings(), ...(sync.settings || {}) };

  // Persist seeds if first run
  if (!sync.shortcuts) chrome.storage.sync.set({ shortcuts });
  if (!sync.folders)   chrome.storage.sync.set({ folders });
  if (!sync.settings)  chrome.storage.sync.set({ settings });

  store.setState({
    shortcuts,
    folders,
    settings,
    customIcons:  local.customIcons  || {},
    favIconCache: local.favIconCache || {},
    viewMode:     settings.viewMode  || 'grid',
  });

  return local.pendingAdd || null;
}

/** Listen for storage changes from other contexts (settings page) */
export function onExternalStorageChange(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    const updates = {};
    if (area === 'sync') {
      if (changes.shortcuts) updates.shortcuts = changes.shortcuts.newValue;
      if (changes.folders)   updates.folders   = changes.folders.newValue;
      if (changes.settings)  updates.settings  = { ...defSettings(), ...changes.settings.newValue };
    }
    if (area === 'local') {
      if (changes.customIcons)  updates.customIcons  = changes.customIcons.newValue;
      if (changes.favIconCache) updates.favIconCache = changes.favIconCache.newValue;
    }
    if (Object.keys(updates).length) {
      store.setState(updates);
      callback(updates);
    }
  });
}

// ── Shortcut operations (immutable) ─────────────────────

export function addShortcut(sc) {
  const shortcuts = [...store.get('shortcuts'), sc];
  store.setState({ shortcuts });
  saveToSync();
  return sc;
}

export function removeShortcut(id) {
  const shortcuts = store.get('shortcuts').filter(s => s.id !== id);
  store.setState({ shortcuts });
  saveToSync();
}

export function updateShortcut(id, patch) {
  const shortcuts = store.get('shortcuts').map(s => s.id === id ? { ...s, ...patch } : s);
  store.setState({ shortcuts });
  saveToSync();
}

export function moveShortcutToFolder(scId, folderId) {
  const shortcuts = store.get('shortcuts').map(s => s.id === scId ? { ...s, folderId } : s);
  store.setState({ shortcuts });
  saveToSync();
}

export function reorderShortcuts(fromIdx, toIdx) {
  const arr = [...store.get('shortcuts')];
  const [moved] = arr.splice(fromIdx, 1);
  if (!moved) return;
  arr.splice(toIdx, 0, moved);
  store.setState({ shortcuts: arr });
  saveToSync();
}

// ── Folder operations (immutable) ───────────────────────

export function addFolder(folder) {
  const folders = [...store.get('folders'), folder];
  store.setState({ folders });
  saveToSync();
}

export function removeFolder(folderId) {
  const { folders, shortcuts } = store.getState();
  const subIds = folders.filter(f => f.parentId === folderId).map(f => f.id);
  const allIds = [folderId, ...subIds];

  store.setState({
    folders:   folders.filter(f => !allIds.includes(f.id)),
    shortcuts: shortcuts.map(s => allIds.includes(s.folderId) ? { ...s, folderId: null } : s),
  });
  saveToSync();
}

export function updateFolder(id, patch) {
  const folders = store.get('folders').map(f => f.id === id ? { ...f, ...patch } : f);
  store.setState({ folders });
  saveToSync();
}

export function toggleFolderPin(folderId) {
  const folders = store.get('folders').map(f =>
    f.id === folderId ? { ...f, pinned: !f.pinned } : f
  );
  store.setState({ folders });
  saveToSync();
}

// ── Settings operations ─────────────────────────────────

export function updateSettings(patch) {
  const settings = { ...store.get('settings'), ...patch };
  store.setState({ settings });
  saveToSync();
}

// ── Navigation ──────────────────────────────────────────

export function navigateToFolder(folderId) {
  store.setState({ currentFolder: folderId, searchQuery: '' });
}

export function navigateUp() {
  const { folders, currentFolder } = store.getState();
  if (!currentFolder) return;
  const current = folders.find(f => f.id === currentFolder);
  store.setState({ currentFolder: current?.parentId || null });
}

// ── Utilities ───────────────────────────────────────────

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export { uid };
