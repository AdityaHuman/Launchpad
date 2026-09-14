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

import { wire, applyTheme, applyGridCols, applyGridRows, applyCompactMode, applyIconSize, applyShowLabels, applyGridHeight, applyTileRadius, applyAnimSpeed } from './popup.events.js';

// ── Boot ────────────────────────────────────────────────
(async function boot() {
  try { chrome.runtime.connect({ name: 'lp-popup' }); } catch {}
  // Use callback form so chrome.runtime.lastError is explicitly read (prevents console warning)
  try { chrome.runtime.sendMessage({ type: 'PING' }, () => { void chrome.runtime.lastError; }); } catch {}

  await openFavDB();

  const [sync, local, session] = await Promise.all([
    chrome.storage.sync.get(['folders', 'settings']),
    chrome.storage.local.get(['shortcuts', 'customIcons', 'favIconCache', 'pendingAdd']),
    chrome.storage.session?.get(['lpFolder', 'lpSearch']).catch(() => ({})) ?? Promise.resolve({}),
  ]);

  // Unpack compressed shortcuts (backwards-compatible with legacy format).
  // Shortcuts live in local storage now (sync has a per-item 8KB quota).
  // Legacy installs may still have them under sync — fall back, then migrate.
  const rawSc = local.shortcuts ?? sync.shortcuts;
  const loadedShortcuts = (!rawSc || rawSc.length === 0) ? seedShortcuts() : unpackShortcuts(rawSc);
  const loadedFolders   = sync.folders   || [];
  const loadedSettings  = { ...defSettings(), ...(sync.settings || {}) };

  setShortcuts(loadedShortcuts);
  setFolders(loadedFolders);
  setSettings(loadedSettings);
  setCustomIcons(local.customIcons || {});
  setFavIconCache(local.favIconCache || {});

  // First-run: save compressed seed data
  if (!local.shortcuts) saveSyncState();

  // Restore session state (folder position + search query)
  // Only restore folder if rememberFolder setting is enabled (default: true)
  if (session?.lpFolder && loadedSettings.rememberFolder !== false) {
    setCurrentFolder(session.lpFolder);
  }

  const grid = document.getElementById('grid');
  applyTheme(loadedSettings.theme);
  applyGridCols(loadedSettings.cols);
  applyGridRows(loadedSettings.rows);
  applyIconSize(loadedSettings.iconSize);
  applyCompactMode(loadedSettings.compactMode);
  applyShowLabels(loadedSettings.showLabels);
  applyGridHeight(loadedSettings.gridHeight);
  applyTileRadius(loadedSettings.tileRadius);
  applyAnimSpeed(loadedSettings.animSpeed);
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
