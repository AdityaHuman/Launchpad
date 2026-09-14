// popup.events.js — All event wiring
'use strict';

import {
  shortcuts, folders, settings, tabFavMap,
  currentFolder,
  setShortcuts, setFolders, setSettings, setCurrentFolder,
  refreshSingleFav, refreshAllFavs, resolveFav, normaliseUrl, uid, defSettings,
  getMemFavCache, getBrokenFavs, getFolderFamilyIds,
  saveSyncState, debounce, unpackShortcuts
} from './popup.state.js';

import { renderView, updateHeader, updateBreadcrumb } from './popup.render.js';
import { icons } from '../utils/icons.js';

// ── DOM refs ────────────────────────────────────────────
const grid = document.getElementById('grid');
const searchWrap = document.getElementById('search-wrap');
const searchIn = document.getElementById('search-input');
const btnSearch = document.getElementById('btn-search');
const btnAddSite = document.getElementById('btn-add-site');
const btnSettings = document.getElementById('btn-settings');
const btnAddFirst = document.getElementById('btn-add-first');
const btnBack = document.getElementById('btn-back');
const btnRefreshFav = document.getElementById('btn-refresh-fav');

const ctxMenu = document.getElementById('ctx-menu');
let ctxTarget = null;
let ctxPos = null;

const quickAdd = document.getElementById('quick-add');
const qaFavWrap = document.getElementById('qa-fav-wrap');
const qaFavDims = document.getElementById('qa-fav-dims');
const qaName = document.getElementById('qa-name');
const qaUrl = document.getElementById('qa-url');
const qaCancel = document.getElementById('qa-cancel');
const qaSave = document.getElementById('qa-save');
const favInspUrl = document.getElementById('fav-insp-url');
const qaFavSource = document.getElementById('qa-fav-source');
const btnCopyFav = document.getElementById('btn-copy-fav');
const btnOpenFav = document.getElementById('btn-open-fav');
const folderQuickAdd = document.getElementById('folder-quick-add');
const folderNameInput = document.getElementById('folder-name-input');
const folderLocation = document.getElementById('folder-location');
const folderCancel = document.getElementById('folder-cancel');
const folderCreateBtn = document.getElementById('folder-create-btn');
let qaSheetOpen = false;
let resolvedFavUrl = null;

// ── Bridge functions (exposed to render module) ─────────
window.__lp_navigateTo = (id) => {
  setCurrentFolder(id);
  chrome.storage.session?.set({ lpFolder: id ?? null }).catch(() => {});
  renderView(searchIn.value);
};
window.__lp_openShortcut = (sc) => openShortcut(sc);
window.__lp_showContextMenu = (sc, x, y) => showContextMenu(sc, x, y);
window.__lp_showFolderCtx = (f, x, y) => showFolderCtx(f, x, y);
window.__lp_onDragStart = onDragStart;
window.__lp_onDragOver = onDragOver;
window.__lp_onDrop = onDrop;
window.__lp_onDragEnd = onDragEnd;
window.__lp_getMemFav = (h) => {
  return getMemFavCache().get(h) || null;
};
window.__lp_markFavBroken = (url) => { if (url) getBrokenFavs().add(url); };

// ── Wire all events ─────────────────────────────────────
export function wire() {
  btnSettings.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/settings/settings.html') });
    window.close();
  });

  btnSearch.addEventListener('click', toggleSearch);

  btnBack.addEventListener('click', () => {
    const current = folders.find(f => f.id === currentFolder);
    const parentId = current?.parentId || null;
    setCurrentFolder(parentId);
    chrome.storage.session?.set({ lpFolder: parentId }).catch(() => {});
    renderView(searchIn.value);
  });

  btnAddSite.addEventListener('click', openQuickAdd);
  if (btnAddFirst) btnAddFirst.addEventListener('click', openQuickAdd);
  qaCancel.addEventListener('click', closeQuickAdd);
  qaSave.addEventListener('click', saveQuickAdd);

  folderCancel.addEventListener('click', closeFolderQuickAdd);
  folderCreateBtn.addEventListener('click', submitFolderQuickAdd);
  folderNameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); submitFolderQuickAdd(); }
  });



  btnRefreshFav.addEventListener('click', async () => {
    btnRefreshFav.classList.add('spinning');
    await refreshAllFavs();
    renderView(searchIn.value);
    setTimeout(() => btnRefreshFav.classList.remove('spinning'), 600);
  });

  // Context menu — static elements are reference-only; all interactivity
  // is handled by dynamic elements created in showContextMenu / showFolderCtx.

  // Blank-area context menu (grid, empty state, no-results)
  [grid, document.getElementById('empty'), document.getElementById('no-results')].forEach(el => {
    if (!el) return;
    el.addEventListener('contextmenu', e => {
      if (e.target.closest('.tile')) return;
      e.preventDefault();
      showBlankCtx(e.clientX, e.clientY);
    });
  });

  document.addEventListener('click', e => { if (!ctxMenu.contains(e.target)) hideContextMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideContextMenu(); });

  // Copy/Open favicon
  btnCopyFav.addEventListener('click', async () => {
    if (!resolvedFavUrl) return;
    try {
      await navigator.clipboard.writeText(resolvedFavUrl);
      btnCopyFav.classList.add('copied');
      btnCopyFav.replaceChildren(icons.copied(), document.createTextNode(' Copied!'));
      setTimeout(() => {
        btnCopyFav.classList.remove('copied');
        btnCopyFav.replaceChildren(icons.copyUrl(), document.createTextNode(' Copy URL'));
      }, 1500);
    } catch { }
  });
  btnOpenFav.addEventListener('click', () => { if (resolvedFavUrl) chrome.tabs.create({ url: resolvedFavUrl, active: true }); });

  qaName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); qaUrl.focus(); } });
  qaUrl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveQuickAdd(); } });

  const debouncedSearch = debounce(q => {
    renderView(q);
    chrome.storage.session?.set({ lpSearch: q }).catch(() => {});
  }, 120);
  searchIn.addEventListener('input', () => debouncedSearch(searchIn.value));
  searchIn.addEventListener('keydown', e => {
    if (e.key === 'Escape') toggleSearch();
    if (e.key === 'ArrowDown') { e.preventDefault(); grid.querySelector('.tile')?.focus(); }
  });

  document.addEventListener('keydown', e => {
    if (!folderQuickAdd.classList.contains('hidden')) {
      if (e.key === 'Escape') { e.preventDefault(); closeFolderQuickAdd(); }
      return;
    }
    if (!quickAdd.classList.contains('hidden')) {
      if (e.key === 'Escape') { e.preventDefault(); closeQuickAdd(); }
      return;
    }
    if (e.key === '/' && document.activeElement !== searchIn) {
      e.preventDefault();
      if (searchWrap.classList.contains('hidden')) toggleSearch();
      searchIn.focus();
    }
    if (e.key === 'Escape' && !searchWrap.classList.contains('hidden')) toggleSearch();
    if (e.key === 'Backspace' && currentFolder && document.activeElement.tagName !== 'INPUT') {
      const current = folders.find(f => f.id === currentFolder);
      setCurrentFolder(current?.parentId || null);
      renderView(searchIn.value);
    }
    if (e.key === 'k' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (searchWrap.classList.contains('hidden')) toggleSearch();
      searchIn.focus();
    }
    if (e.key === 'Delete' && document.activeElement?.classList.contains('tile')) {
      const ae = document.activeElement;
      if (ae.dataset.scId) {
        setShortcuts(shortcuts.filter(s => s.id !== ae.dataset.scId));
        saveSyncState();
        renderView(searchIn.value);
      } else if (ae.dataset.folderId) {
        const familyIds = getFolderFamilyIds(ae.dataset.folderId);
        setShortcuts(shortcuts.map(s => familyIds.includes(s.folderId) ? { ...s, folderId: null } : s));
        setFolders(folders.filter(f => !familyIds.includes(f.id)));
        saveSyncState();
        renderView(searchIn.value);
      }
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) arrowNav(e);
  });

  // Storage sync — re-render only when display-relevant data changes
  chrome.storage.onChanged.addListener((changes, area) => {
    let needsRender = false;
    if (area === 'sync') {
      if (changes.folders) { setFolders(changes.folders.newValue || []); needsRender = true; }
      if (changes.settings) {
        const s = { ...defSettings(), ...(changes.settings.newValue || {}) };
        setSettings(s);
        applyTheme(s.theme);
        applyGridCols(s.cols);
        applyGridRows(s.rows);
        applyIconSize(s.iconSize);
        applyCompactMode(s.compactMode);
        applyShowLabels(s.showLabels);
        applyGridHeight(s.gridHeight);
        applyTileRadius(s.tileRadius);
        applyAnimSpeed(s.animSpeed);
        grid.classList.toggle('list-view', (s.viewMode || 'grid') === 'list');
        needsRender = true;
      }
    }
    if (area === 'local') {
      if (changes.shortcuts) {
        setShortcuts(unpackShortcuts(changes.shortcuts.newValue || []));
        needsRender = true;
      }
      if (changes.pendingAdd?.newValue) {
        chrome.storage.local.remove('pendingAdd');
        openQuickAddWith(changes.pendingAdd.newValue);
      }
    }
    if (needsRender) renderView(searchIn.value);
  });
}

// ── Helpers ─────────────────────────────────────────────
function toggleSearch() {
  const hidden = searchWrap.classList.toggle('hidden');
  if (!hidden) searchIn.focus();
  else { searchIn.value = ''; renderView(''); }
}

function arrowNav(e) {
  const tiles = [...grid.querySelectorAll('.tile')];
  const idx = tiles.indexOf(document.activeElement);
  if (idx === -1) return;
  const cols = settings.cols || 4;
  const map = { ArrowRight: idx + 1, ArrowLeft: idx - 1, ArrowDown: idx + cols, ArrowUp: idx - cols };
  const next = map[e.key];
  if (next >= 0 && next < tiles.length) { e.preventDefault(); tiles[next].focus(); }
}

// ── Context menu ────────────────────────────────────────

function positionMenu(x, y) {
  const pad = 8;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const mw = ctxMenu.offsetWidth || 180;
  const mh = ctxMenu.offsetHeight || 180;
  ctxMenu.style.left = Math.max(pad, Math.min(x, vw - mw - pad)) + 'px';
  ctxMenu.style.top  = Math.max(pad, Math.min(y, vh - mh - pad)) + 'px';
}

function showContextMenu(sc, x, y) {
  ctxTarget = sc;
  hideContextMenu();
  ctxMenu.classList.remove('hidden');
  renderMainMenu(sc);

  requestAnimationFrame(() => positionMenu(x, y));
}

function renderMainMenu(sc) {
  ctxMenu.replaceChildren();

  ctxMenu.appendChild(mkCtxLabel('Actions'));

  const openNew = mkCtxItem('Open in new tab', icons.openAll());
  openNew.addEventListener('click', () => {
    chrome.tabs.create({ url: sc.url, active: true });
    hideContextMenu();
    window.close();
  });
  ctxMenu.appendChild(openNew);

  const edit = mkCtxItem('Edit shortcut', icons.edit());
  edit.addEventListener('click', () => {
    hideContextMenu();
    chrome.tabs.create({ url: chrome.runtime.getURL('src/settings/settings.html') + '#edit=' + sc.id });
    window.close();
  });
  ctxMenu.appendChild(edit);

  const refresh = mkCtxItem('Refresh favicon', icons.refresh());
  refresh.addEventListener('click', async () => {
    await refreshSingleFav(sc.url);
    hideContextMenu();
    renderView(searchIn.value);
  });
  ctxMenu.appendChild(refresh);

  ctxMenu.appendChild(mkCtxLabel('Organize'));

  const moveItem = mkCtxItem('Move to folder', icons.folderBadge());
  moveItem.classList.add('ctx-has-sub');

  moveItem.appendChild(mkCtxArrow());

  moveItem.addEventListener('click', (e) => {
    e.stopPropagation();
    renderFolderMenu(sc);
  });

  ctxMenu.appendChild(moveItem);

  ctxMenu.appendChild(mkCtxLabel('Danger'));

  const del = mkCtxItem('Delete shortcut', icons.del(), 'ctx-danger');
  del.addEventListener('click', () => {
    setShortcuts(shortcuts.filter(s => s.id !== sc.id));
    saveSyncState();
    hideContextMenu();
    renderView(searchIn.value);
  });
  ctxMenu.appendChild(del);
}

function renderFolderMenu(sc) {
  ctxMenu.replaceChildren();

  const backItem = mkCtxItem('Back', icons.backArrow());
  backItem.addEventListener('click', (e) => {
    e.stopPropagation();
    renderMainMenu(sc);
  });
  ctxMenu.appendChild(backItem);

  ctxMenu.appendChild(mkCtxLabel('Move to'));

  const rootFolders = folders.filter(f => !f.parentId);

  if (sc.folderId) {
    const rem = mkCtxItem('Remove from folder');
    rem.addEventListener('click', () => { moveScToFolder(sc, null); hideContextMenu(); });
    ctxMenu.appendChild(rem);
  }

  if (!rootFolders.length && !sc.folderId) {
    const item = document.createElement('div');
    item.className = 'ctx-item ctx-muted';
    item.textContent = 'No folders yet';
    ctxMenu.appendChild(item);
  }

  rootFolders.forEach(f => {
    const getCheck = (isMatch) => {
      if (!isMatch) return null;
      const sp = document.createElement('span');
      sp.style.color = 'var(--md-sys-color-primary)';
      sp.textContent = '\u2713';
      return sp;
    };

    const item = mkCtxItem(f.name, getCheck(f.id === sc.folderId));
    if (f.color) item.style.color = f.color;
    item.addEventListener('click', () => { moveScToFolder(sc, f.id); hideContextMenu(); });
    ctxMenu.appendChild(item);

    folders.filter(sf => sf.parentId === f.id).forEach(sf => {
      const si = mkCtxItem(sf.name, getCheck(sf.id === sc.folderId));
      si.style.paddingLeft = '28px';
      if (sf.color) si.style.color = sf.color;
      si.addEventListener('click', () => { moveScToFolder(sc, sf.id); hideContextMenu(); });
      ctxMenu.appendChild(si);
    });
  });

  requestAnimationFrame(() => positionMenu(ctxMenu.offsetLeft, ctxMenu.offsetTop));
}

function renderFolderMoveMenu(folder) {
  ctxMenu.replaceChildren();

  const backItem = mkCtxItem('Back', icons.backArrow());
  backItem.addEventListener('click', (e) => {
    e.stopPropagation();
    if (ctxPos) showFolderCtx(folder, ctxPos.x, ctxPos.y);
    else hideContextMenu();
  });
  ctxMenu.appendChild(backItem);

  ctxMenu.appendChild(mkCtxLabel('Move to'));

  const getCheck = (isMatch) => {
    if (!isMatch) return null;
    const sp = document.createElement('span');
    sp.style.color = 'var(--md-sys-color-primary)';
    sp.textContent = '\u2713';
    return sp;
  };

  const familyIds = getFolderFamilyIds(folder.id);
  const rootFolders = folders.filter(f => !f.parentId && !familyIds.includes(f.id));

  if (!rootFolders.length) {
    const item = document.createElement('div');
    item.className = 'ctx-item ctx-muted';
    item.textContent = 'No other folders';
    ctxMenu.appendChild(item);
  }

  const addTarget = (target, isSub) => {
    const item = mkCtxItem(target.name, getCheck(target.id === folder.parentId));
    if (isSub) item.style.paddingLeft = '28px';
    if (target.color) item.style.color = target.color;
    item.addEventListener('click', () => {
      setFolders(folders.map(f => f.id === folder.id ? { ...f, parentId: target.id } : f));
      saveSyncState();
      hideContextMenu();
      renderView(searchIn.value);
    });
    ctxMenu.appendChild(item);
  };

  rootFolders.forEach(f => {
    addTarget(f, false);
    folders.filter(sf => sf.parentId === f.id && !familyIds.includes(sf.id)).forEach(sf => addTarget(sf, true));
  });

  requestAnimationFrame(() => positionMenu(ctxMenu.offsetLeft, ctxMenu.offsetTop));
}

function showFolderCtx(folder, x, y) {
  ctxTarget = { isFolder: true, folder };
  ctxPos = { x, y };
  hideContextMenu();
  ctxMenu.replaceChildren();

  ctxMenu.appendChild(mkCtxLabel('Actions'));

  const pin = mkCtxItem(folder.pinned ? 'Unpin folder' : 'Pin folder', icons.pin());
  pin.addEventListener('click', () => {
    setFolders(folders.map(f => f.id === folder.id ? { ...f, pinned: !f.pinned } : f));
    saveSyncState();
    hideContextMenu();
    renderView(searchIn.value);
  });
  ctxMenu.appendChild(pin);

  const openAll = mkCtxItem('Open all tabs', icons.openAll());
  openAll.addEventListener('click', () => {
    shortcuts.filter(s => s.folderId === folder.id).forEach(sc => chrome.tabs.create({ url: sc.url, active: false }));
    hideContextMenu();
    window.close();
  });
  ctxMenu.appendChild(openAll);

  // Nested folders only: move to another folder or back to the main screen
  if (folder.parentId) {
    ctxMenu.appendChild(mkCtxLabel('Organize'));

    const moveMain = mkCtxItem('Move to main screen');
    moveMain.addEventListener('click', () => {
      setFolders(folders.map(f => f.id === folder.id ? { ...f, parentId: null } : f));
      saveSyncState();
      hideContextMenu();
      renderView(searchIn.value);
    });
    ctxMenu.appendChild(moveMain);

    const moveItem = mkCtxItem('Move to folder', icons.folderBadge());
    moveItem.classList.add('ctx-has-sub');

    moveItem.appendChild(mkCtxArrow());

    moveItem.addEventListener('click', (e) => {
      e.stopPropagation();
      renderFolderMoveMenu(folder);
    });

    ctxMenu.appendChild(moveItem);
  }

  ctxMenu.appendChild(mkCtxLabel('Danger'));

  const del = mkCtxItem('Delete folder', icons.delFolder(), 'ctx-danger');
  del.addEventListener('click', () => {
    const familyIds = getFolderFamilyIds(folder.id);
    setShortcuts(shortcuts.map(s => familyIds.includes(s.folderId) ? { ...s, folderId: null } : s));
    setFolders(folders.filter(f => !familyIds.includes(f.id)));
    saveSyncState();
    hideContextMenu();
    renderView(searchIn.value);
  });
  ctxMenu.appendChild(del);

  ctxMenu.classList.remove('hidden');
  requestAnimationFrame(() => positionMenu(x, y));
}

function mkCtxItem(text, svgNode, cls) {
  const btn = document.createElement('button');
  btn.className = 'ctx-item' + (cls ? ' ' + cls : '');
  if (svgNode) {
    btn.appendChild(svgNode);
    btn.appendChild(document.createTextNode(' ' + text));
  } else btn.textContent = text;
  return btn;
}
function mkCtxLabel(text) {
  const label = document.createElement('div');
  label.className = 'ctx-label';
  label.textContent = text;
  return label;
}
function mkCtxArrow() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '10'); svg.setAttribute('height', '10');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2.5');
  svg.setAttribute('stroke-linecap', 'round');
  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', '9 18 15 12 9 6');
  svg.appendChild(poly);
  const wrap = document.createElement('div');
  wrap.className = 'ctx-arrow';
  wrap.appendChild(svg);
  return wrap;
}
function hideContextMenu() {
  ctxMenu.classList.add('hidden');
}

function showBlankCtx(x, y) {
  ctxTarget = null;
  hideContextMenu();
  ctxMenu.classList.remove('hidden');
  ctxMenu.replaceChildren();

  ctxMenu.appendChild(mkCtxLabel('Create'));

  const addSc = mkCtxItem('New shortcut', icons.add());
  addSc.addEventListener('click', () => {
    hideContextMenu();
    openQuickAdd();
  });
  ctxMenu.appendChild(addSc);

  const addFolder = mkCtxItem('New folder', icons.folderBadge());
  addFolder.addEventListener('click', () => {
    hideContextMenu();
    openFolderQuickAdd();
  });
  ctxMenu.appendChild(addFolder);

  ctxMenu.appendChild(mkCtxLabel('Manage'));

  const refresh = mkCtxItem('Refresh favicons', icons.refresh());
  refresh.addEventListener('click', async () => {
    hideContextMenu();
    await refreshAllFavs();
    renderView(searchIn.value);
  });
  ctxMenu.appendChild(refresh);

  const settingsItem = mkCtxItem('Settings', icons.settings());
  settingsItem.addEventListener('click', () => {
    hideContextMenu();
    chrome.tabs.create({ url: chrome.runtime.getURL('src/settings/settings.html') });
    window.close();
  });
  ctxMenu.appendChild(settingsItem);

  requestAnimationFrame(() => positionMenu(x, y));
}

function moveScToFolder(sc, folderId) {
  setShortcuts(shortcuts.map(s => s.id === sc.id ? { ...s, folderId } : s));
  saveSyncState();
  renderView(searchIn.value);
}

// ── Quick-add ───────────────────────────────────────────
function openQuickAdd() {
  if (qaSheetOpen) { closeQuickAdd(); return; }
  openQuickAddWith(null);
}
window.__lp_openQuickAdd = openQuickAddWith;

async function openQuickAddWith(prefill) {
  qaSheetOpen = true;
  qaFavWrap.replaceChildren();
  const spinner = document.createElement('div');
  spinner.className = 'qa-fav-spinner';
  qaFavWrap.appendChild(spinner);
  qaFavDims.textContent = '';
  qaName.value = '';
  qaUrl.value = '';
  resolvedFavUrl = null;
  favInspUrl.textContent = '';
  favInspUrl.classList.remove('resolved');
  qaFavSource.textContent = '';
  btnCopyFav.classList.remove('copied');
  btnCopyFav.replaceChildren(icons.copyUrl(), document.createTextNode(' Copy URL'));

  quickAdd.classList.remove('hidden');
  document.body.classList.add('add-site-open');

  if (prefill) {
    qaName.value = prefill.name || '';
    qaUrl.value = prefill.url || '';
    if (prefill.favIconUrl) loadFavIntoQA(prefill.favIconUrl, prefill.url);
    else tryFallbackFav(prefill.url);
    qaName.select();
    return;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, async tabs => {
    const tab = tabs?.[0];
    if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return;

    let meta = null;
    try {
      // Dynamically inject content.js only when needed — no passive <all_urls> injection
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
      meta = await chrome.tabs.sendMessage(tab.id, { type: 'LP_GET_META' });
    } catch (err) {
      // Page may block injection (CSP, chrome:// etc.) — fall back to tab metadata
      console.warn('[Launchpad] content script inject failed:', err?.message);
    }

    const title = meta?.title || tab.title || (() => { try { return new URL(tab.url).hostname; } catch { return ''; } })();
    qaName.value = title.slice(0, 60);
    try { const u = new URL(tab.url); qaUrl.value = u.origin + (u.pathname !== '/' ? u.pathname : ''); } catch { qaUrl.value = tab.url; }
    const iconUrl = meta?.icon || tab.favIconUrl || null;
    if (iconUrl) loadFavIntoQA(iconUrl, tab.url);
    else tryFallbackFav(tab.url);
    qaName.select();
  });
}

function loadFavIntoQA(favUrl, tabUrl) {
  qaFavWrap.replaceChildren();
  const img = document.createElement('img');
  img.alt = '';
  img.addEventListener('load', function () {
    const w = this.naturalWidth, h = this.naturalHeight;
    if (w < 4 || h < 4) { img.remove(); showQaFallback(qaName.value); qaFavDims.textContent = `${w}\u00d7${h} (invalid)`; return; }
    qaFavDims.textContent = `${w}\u00d7${h} px`;
    resolvedFavUrl = favUrl;
    favInspUrl.textContent = favUrl;
    favInspUrl.classList.add('resolved');
    qaFavSource.textContent = 'tab.favIconUrl';
    try { const h2 = new URL(tabUrl).hostname; if (h2 && !tabFavMap[h2]) tabFavMap[h2] = favUrl; } catch { }
  });
  img.addEventListener('error', () => { img.remove(); showQaFallback(qaName.value); qaFavDims.textContent = 'No icon found'; tryFallbackFav(tabUrl); });
  img.src = favUrl;
  qaFavWrap.appendChild(img);
}

function tryFallbackFav(tabUrl) {
  try {
    const origin = new URL(tabUrl).origin;
    const hostname = new URL(tabUrl).hostname;
    const fallback = `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(origin)}&size=32`;
    const img = document.createElement('img');
    img.alt = '';
    img.addEventListener('load', function () {
      if (this.naturalWidth < 4) return;
      qaFavWrap.replaceChildren();
      qaFavWrap.appendChild(img);
      qaFavDims.textContent = `${this.naturalWidth}\u00d7${this.naturalHeight} px`;
      if (!tabFavMap[hostname]) tabFavMap[hostname] = fallback;
      resolvedFavUrl = fallback;
      favInspUrl.textContent = fallback;
      favInspUrl.classList.add('resolved');
      qaFavSource.textContent = 'Chrome API';
    });
    img.src = fallback;
  } catch { }
}

function showQaFallback(name) {
  qaFavWrap.replaceChildren();
  const d = document.createElement('div');
  d.className = 'qa-fav-letter';
  d.textContent = (name || '?')[0].toUpperCase();
  qaFavWrap.appendChild(d);
}

function closeQuickAdd() {
  qaSheetOpen = false;
  quickAdd.classList.add('hidden');
  document.body.classList.remove('add-site-open');
}

/* ── Folder quick-add ────────────────────────────────── */
function openFolderQuickAdd() {
  folderQuickAdd.classList.remove('hidden');
  document.body.classList.add('add-site-open');
  folderNameInput.value = '';
  folderLocation.replaceChildren();
  const root = document.createElement('option');
  root.value = '';
  root.textContent = '— Main screen —';
  folderLocation.appendChild(root);
  folders.forEach(f => {
    const o = document.createElement('option');
    o.value = f.id;
    o.textContent = f.parentId ? '↳ ' + f.name : f.name;
    folderLocation.appendChild(o);
    if (f.id === currentFolder) o.selected = true;
  });
  setTimeout(() => folderNameInput.focus(), 50);
}

function closeFolderQuickAdd() {
  folderQuickAdd.classList.add('hidden');
  document.body.classList.remove('add-site-open');
}

function submitFolderQuickAdd() {
  const name = folderNameInput.value.trim();
  if (!name) { folderNameInput.focus(); return; }
  const parentId = folderLocation.value || null;
  setFolders([...folders, { id: uid(), name, color: null, parentId }]);
  saveSyncState();
  closeFolderQuickAdd();
  renderView(searchIn.value);
}

function saveQuickAdd() {
  const name = qaName.value.trim();
  let url = qaUrl.value.trim();
  if (!name) { qaName.focus(); return; }
  if (!url) { qaUrl.focus(); return; }
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const exists = shortcuts.some(s => normaliseUrl(s.url) === normaliseUrl(url));
  if (exists) { qaUrl.style.borderColor = '#EF4444'; setTimeout(() => { qaUrl.style.borderColor = ''; }, 2000); return; }
  const sc = { id: uid(), name, url, behaviour: 'inherit', folderId: currentFolder, iconUrl: null, createdAt: Date.now() };
  setShortcuts([...shortcuts, sc]);
  saveSyncState();
  closeQuickAdd();
  renderView(searchIn.value);
  requestAnimationFrame(() => {
    const t = grid.querySelector(`[data-sc-id="${sc.id}"]`);
    if (t) { t.style.outline = '2px solid var(--md-sys-color-primary)'; setTimeout(() => { t.style.outline = ''; }, 800); }
  });
}

// ── Open shortcut ────────────────────────────────────────
async function openShortcut(sc) {
  let beh = sc.behaviour;
  if (!beh || beh === 'inherit') beh = settings.behaviour || 'smart';
  const url = sc.url;
  try {
    if (beh === 'new-tab') {
      await chrome.tabs.create({ url, active: true });
    } else {
      // Smart: focus existing tab with matching URL, open new if not found
      const allTabs = await chrome.tabs.query({});
      const norm = normaliseUrl(url);
      const match = allTabs.find(t => t.url && normaliseUrl(t.url) === norm);
      if (match) {
        await chrome.tabs.update(match.id, { active: true });
        await chrome.windows.update(match.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url, active: true });
      }
    }
  } catch {
    try { await chrome.tabs.create({ url, active: true }); } catch {}
  }
  if (settings.closeOnOpen !== false) window.close();
}

// ── Drag and drop ───────────────────────────────────────
let dragSrc = null;

function onDragStart(e) {
  dragSrc = this;
  this.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', this.dataset.scId || this.dataset.index);
}

function onDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  grid.querySelectorAll('.tile').forEach(t => t.classList.remove('drag-over', 'drop-above', 'drop-below'));
  
  const { left, width } = this.getBoundingClientRect();
  const insertBefore = e.clientX < left + width / 2;
  this.classList.add(insertBefore ? 'drop-above' : 'drop-below');
  this.classList.add('drag-over');
}

function onDrop(e) {
  e.preventDefault();
  if (!dragSrc || dragSrc === this) { onDragEnd(); return; }

  const srcId = dragSrc.dataset.scId;
  const dstId = this.dataset.scId;

  // Only handle shortcut-to-shortcut reordering
  if (!srcId || !dstId) { onDragEnd(); return; }

  const viewSc = currentFolder === null
    ? shortcuts.filter(s => !s.folderId)
    : shortcuts.filter(s => s.folderId === currentFolder);

  const fromIdx = viewSc.findIndex(s => s.id === srcId);
  const toIdx = viewSc.findIndex(s => s.id === dstId);
  if (fromIdx === -1 || toIdx === -1) { onDragEnd(); return; }

  const insertAbove = this.classList.contains('drop-above');
  let insertAt = fromIdx < toIdx ? toIdx - 1 : toIdx;
  if (!insertAbove) insertAt++;
  insertAt = Math.max(0, insertAt);

  const arr = [...viewSc];
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(insertAt, 0, moved);

  if (currentFolder === null) {
    setShortcuts([...arr, ...shortcuts.filter(s => s.folderId)]);
  } else {
    setShortcuts([...shortcuts.filter(s => s.folderId !== currentFolder), ...arr]);
  }
  saveSyncState();
  renderView(searchIn.value);
}

function onDragEnd() {
  grid.querySelectorAll('.tile').forEach(t => t.classList.remove('dragging', 'drag-over', 'drop-above', 'drop-below'));
  dragSrc = null;
}

// ── Apply helpers ───────────────────────────────────────
export function applyTheme(t)       { document.documentElement.dataset.theme = t || 'dark'; }
export function applyGridCols(c)    { document.documentElement.style.setProperty('--cols', c || 4); }
export function applyGridRows(r)    { document.documentElement.style.setProperty('--rows', r || 4); }
export function applyIconSize(s)    { document.documentElement.style.setProperty('--icon-size', (s || 36) + 'px'); }
export function applyCompactMode(c) { document.body.classList.toggle('compact-mode', !!c); }
export function applyShowLabels(show) { document.body.classList.toggle('hide-labels', show === false); }
export function applyGridHeight(h)  { document.body.classList.toggle('auto-height', h === 'dynamic'); }
export function applyTileRadius(r) {
  const isSquircle = r === 'squircle';
  document.body.classList.toggle('squircle-tiles', isSquircle);
  if (!isSquircle) document.documentElement.style.setProperty('--tile-radius', (r ?? 12) + 'px');
}
export function applyAnimSpeed(s) {
  const ms = s === 'none' ? 0 : s === 'fast' ? 100 : s === 'slow' ? 400 : 200;
  document.documentElement.style.setProperty('--anim-speed', ms + 'ms');
}
