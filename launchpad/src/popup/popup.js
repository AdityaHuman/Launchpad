// popup.js — Thin orchestrator
// Imports state, rendering, and events from focused modules.
'use strict';

import {
  shortcuts, folders, settings, viewMode, customIcons, favIconCache,
  setShortcuts, setFolders, setSettings, setCurrentFolder, setViewMode,
  setCustomIcons, setFavIconCache,
  openFavDB, clearExpiredFavCache, defSettings, seedShortcuts, uid,
  unpackShortcuts, saveSyncState
} from './popup.state.js';

import { renderView } from './popup.render.js';

import { wire, applyTheme, applyGridCols, applyGridRows, applyCompactMode, applyIconSize, applyShowLabels, applyGridHeight } from './popup.events.js';

// ── Boot ────────────────────────────────────────────────
(async function boot() {
  try { chrome.runtime.connect({ name: 'lp-popup' }); } catch {}
  try { chrome.runtime.sendMessage({ type: 'PING' }).catch(() => {}); } catch {}

  await openFavDB();

  const [sync, local, session] = await Promise.all([
    chrome.storage.sync.get(['shortcuts', 'folders', 'settings']),
    chrome.storage.local.get(['customIcons', 'favIconCache', 'pendingAdd']),
    chrome.storage.session?.get(['lpFolder', 'lpSearch']).catch(() => ({})) ?? Promise.resolve({}),
  ]);

  // Unpack compressed shortcuts (backwards-compatible with legacy format)
  const rawSc = sync.shortcuts;
  const loadedShortcuts = (!rawSc || rawSc.length === 0) ? seedShortcuts() : unpackShortcuts(rawSc);
  const loadedFolders   = sync.folders   || [];
  const loadedSettings  = { ...defSettings(), ...(sync.settings || {}) };

  // First-run: save compressed seed data
  if (!sync.shortcuts) saveSyncState();
  if (!sync.folders)   chrome.storage.sync.set({ folders: loadedFolders });
  if (!sync.settings)  chrome.storage.sync.set({ settings: loadedSettings });

  setShortcuts(loadedShortcuts);
  setFolders(loadedFolders);
  setSettings(loadedSettings);
  setCustomIcons(local.customIcons || {});
  setFavIconCache(local.favIconCache || {});

  // Restore session state (folder position + search query)
  if (session?.lpFolder) setCurrentFolder(session.lpFolder);

  const grid = document.getElementById('grid');
  applyTheme(loadedSettings.theme);
  applyGridCols(loadedSettings.cols);
  applyGridRows(loadedSettings.rows);
  applyIconSize(loadedSettings.iconSize);
  applyCompactMode(loadedSettings.compactMode);
  applyShowLabels(loadedSettings.showLabels);
  applyGridHeight(loadedSettings.gridHeight);
  grid.classList.toggle('list-view', (loadedSettings.viewMode || 'grid') === 'list');

  const restoredSearch = session?.lpSearch || '';
  const searchIn = document.getElementById('search-input');
  if (restoredSearch && searchIn) {
    searchIn.value = restoredSearch;
    // Show search bar if restoring a query
    const searchWrap = document.getElementById('search-wrap');
    if (searchWrap) searchWrap.classList.remove('hidden');
  }

  renderView(restoredSearch);
  wire();

  clearExpiredFavCache();

  if (local.pendingAdd) {
    chrome.storage.local.remove('pendingAdd');
    window.__lp_openQuickAdd?.(local.pendingAdd);
  }
})();
