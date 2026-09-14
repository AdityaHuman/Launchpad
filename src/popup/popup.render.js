// popup.render.js — All rendering logic
'use strict';

import {
  shortcuts, folders, settings, customIcons, currentFolder,
  resolveFav
} from './popup.state.js';
import { icons } from '../utils/icons.js';

// ── DOM refs ────────────────────────────────────────────
const grid = document.getElementById('grid');
const emptyEl = document.getElementById('empty');
const noRes = document.getElementById('no-results');
const hdrTitle = document.getElementById('hdr-title');
const breadcrumb = document.getElementById('breadcrumb');
const btnBack = document.getElementById('btn-back');

// ── Main render ─────────────────────────────────────────
export function renderView(searchQuery) {
  const query = (searchQuery || '').toLowerCase().trim();

  if (query) {
    const hits = fuzzySearch(shortcuts, query);
    showGrid(hits.map((sc, i) => makeShortcutTile(sc, i)), hits.length === 0);
    updateHeader();
    updateBreadcrumb();
    return;
  }

  const items = [];
  if (currentFolder === null) {
    const rootFolders = folders.filter(f => !f.parentId);
    rootFolders.forEach((f, i) => items.push(makeFolderTile(f, i)));
    shortcuts
      .filter(sc => !sc.folderId)
      .forEach((sc, i) => items.push(makeShortcutTile(sc, rootFolders.length + i)));
  } else {
    const subFolders = folders.filter(f => f.parentId === currentFolder);
    subFolders.forEach((f, i) => items.push(makeFolderTile(f, i)));
    shortcuts
      .filter(sc => sc.folderId === currentFolder)
      .forEach((sc, i) => items.push(makeShortcutTile(sc, subFolders.length + i)));
  }

  showGrid(items, items.length === 0);
  updateHeader();
  updateBreadcrumb();
  resolvePendingFavs();
}

// ── Keyed tile cache — id → DOM node ────────────────────
const tileCache = new Map();

function showGrid(tiles, isEmpty) {
  noRes.classList.add('hidden');

  if (isEmpty && document.getElementById('search-input').value) {
    grid.classList.add('hidden');
    noRes.classList.remove('hidden');
    emptyEl.classList.add('hidden');
    tileCache.clear();
    return;
  }
  if (isEmpty) {
    grid.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    tileCache.clear();
    return;
  }

  emptyEl.classList.add('hidden');
  grid.classList.remove('hidden');

  // Keyed diff: keep existing tiles that are still valid, create new ones
  diffGrid(tiles);
}

// diffGrid: reorders/updates the grid using a keyed Map,
// avoiding full DOM teardown and re-creation.
function diffGrid(tiles) {
  // Collect keys for current desired set
  const desiredKeys = tiles.map(t => t._cacheKey);
  const desiredSet  = new Set(desiredKeys);

  // Evict tiles no longer needed
  for (const [key, node] of tileCache) {
    if (!desiredSet.has(key)) {
      node.remove();
      tileCache.delete(key);
    }
  }

  // Iterate forward and place nodes in correct order
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const key = tile._cacheKey;
    
    let node = tileCache.get(key);
    if (!node) {
      node = tile;
      node.style.animationDelay = Math.min(i * 15, 280) + 'ms';
      tileCache.set(key, node);
    }
    
    // If the node at the current index in grid is not this node, insert it here
    if (grid.children[i] !== node) {
      grid.insertBefore(node, grid.children[i]);
    }
  }
}


export function updateHeader() {
  if (currentFolder) {
    const f = folders.find(f => f.id === currentFolder);
    hdrTitle.textContent = f ? f.name : 'Folder';
    btnBack.classList.remove('hidden');
  } else {
    hdrTitle.textContent = 'Launchpad';
    btnBack.classList.add('hidden');
  }
}

export function updateBreadcrumb() {
  if (!currentFolder) { breadcrumb.classList.add('hidden'); return; }
  breadcrumb.replaceChildren();
  breadcrumb.classList.remove('hidden');

  const home = document.createElement('button');
  home.className = 'breadcrumb-item';
  home.textContent = 'Home';
  home.addEventListener('click', () => { window.__lp_navigateTo(null); });
  breadcrumb.appendChild(home);

  const path = getFolderPath(currentFolder);
  for (const f of path) {
    const sep = document.createElement('span');
    sep.className = 'breadcrumb-sep';
    sep.textContent = '\u203A';
    breadcrumb.appendChild(sep);

    const item = document.createElement('button');
    item.className = 'breadcrumb-item' + (f.id === currentFolder ? ' current' : '');
    item.textContent = f.name;
    if (f.id !== currentFolder) {
      item.addEventListener('click', () => { window.__lp_navigateTo(f.id); });
    }
    breadcrumb.appendChild(item);
  }
}

function getFolderPath(folderId) {
  const path = [];
  let cur = folders.find(f => f.id === folderId);
  while (cur) { path.unshift(cur); cur = cur.parentId ? folders.find(f => f.id === cur.parentId) : null; }
  return path;
}

// ── Fuzzy search ────────────────────────────────────────
function fuzzySearch(items, q) {
  const exact = items.filter(sc => sc.name.toLowerCase().includes(q) || sc.url.toLowerCase().includes(q));
  if (exact.length) return exact;
  return items.filter(sc => fuzzyMatch(q, sc.name.toLowerCase()) || fuzzyMatch(q, sc.url.toLowerCase()));
}
function fuzzyMatch(pattern, str) {
  let pi = 0;
  for (let si = 0; si < str.length && pi < pattern.length; si++) { if (str[si] === pattern[pi]) pi++; }
  return pi === pattern.length;
}

// ── Folder tile ─────────────────────────────────────────
export function makeFolderTile(folder, idx) {
  const tile = document.createElement('div');
  tile._cacheKey = 'folder:' + folder.id;  // keyed rendering identity
  tile.className = 'tile is-folder' + (folder.pinned ? ' pinned' : '');
  if (folder.color) tile.style.setProperty('--folder-color', folder.color);
  tile.tabIndex = 0;
  tile.dataset.folderId = folder.id;
  tile.dataset.index = idx;
  tile.title = folder.name;

  const iconWrap = document.createElement('div');
  iconWrap.className = 'tile-folder-icon';
  iconWrap.appendChild(icons.folderLarge());
  tile.appendChild(iconWrap);

  const count = shortcuts.filter(sc => sc.folderId === folder.id).length;
  const subCount = folders.filter(f => f.parentId === folder.id).length;
  if (count > 0 || subCount > 0) {
    const badge = document.createElement('span');
    badge.className = 'folder-badge';
    badge.textContent = count + (subCount > 0 ? `+${subCount}` : '');
    tile.appendChild(badge);
  }

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = folder.name;
  tile.appendChild(label);

  tile.addEventListener('click', e => { doRipple(tile, e); setTimeout(() => window.__lp_navigateTo(folder.id), 80); });
  tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.__lp_navigateTo(folder.id); } });
  tile.addEventListener('contextmenu', e => { e.preventDefault(); window.__lp_showFolderCtx(folder, e.clientX, e.clientY); });

  return tile;
}

// ── Shortcut tile ───────────────────────────────────────
export function makeShortcutTile(sc, idx) {
  const tile = document.createElement('div');
  tile._cacheKey = 'sc:' + sc.id;  // keyed rendering identity
  tile.className = 'tile';
  tile.tabIndex = 0;
  tile.dataset.scId = sc.id;
  tile.dataset.index = idx;
  tile.title = sc.url;

  tile.appendChild(buildIcon(sc));

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = sc.name;
  tile.appendChild(label);

  tile.addEventListener('click', e => { doRipple(tile, e); setTimeout(() => window.__lp_openShortcut(sc), 90); });
  tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.__lp_openShortcut(sc); } });
  tile.addEventListener('contextmenu', e => { e.preventDefault(); window.__lp_showContextMenu(sc, e.clientX, e.clientY); });

  tile.draggable = true;
  tile.addEventListener('dragstart', window.__lp_onDragStart);
  tile.addEventListener('dragover', window.__lp_onDragOver);
  tile.addEventListener('drop', window.__lp_onDrop);
  tile.addEventListener('dragend', window.__lp_onDragEnd);

  return tile;
}

// ── Favicon helpers ─────────────────────────────────────
function buildIcon(sc) {
  const size = settings.iconSize || 28;
  if (sc.iconUrl) return makeImgIcon(sc.iconUrl, sc.name, size);
  if (customIcons[sc.id]) return makeImgIcon(customIcons[sc.id], sc.name, size);
  let hostname;
  try { hostname = new URL(sc.url).hostname; } catch { return makeFallback(sc.name, size); }
  const cached = window.__lp_getMemFav(hostname);
  if (cached) return makeImgIcon(cached, sc.name, size);
  const fb = makeFallback(sc.name, size);
  fb.dataset.pending = '1';
  fb.dataset.url = sc.url;
  return fb;
}

function makeImgIcon(src, name, size) {
  const img = document.createElement('img');
  img.className = 'tile-icon';
  img.width = size;
  img.height = size;
  img.alt = '';
  img.src = src;
  img.onload = () => {
    if (img.naturalWidth < 4 || img.naturalHeight < 4) {
      window.__lp_markFavBroken(src);
      img.replaceWith(makeFallback(name, size));
    }
  };
  img.onerror = () => { window.__lp_markFavBroken(src); img.replaceWith(makeFallback(name, size)); };
  return img;
}

function makeFallback(name, size) {
  size = size || 28;
  const d = document.createElement('div');
  d.className = 'tile-icon-fb';
  d.style.width = d.style.height = size + 'px';
  d.textContent = (name || '?')[0].toUpperCase();
  return d;
}

async function resolvePendingFavs() {
  const pending = grid.querySelectorAll('[data-pending]');
  await Promise.all(Array.from(pending).map(async el => {
    const url = el.dataset.url;
    if (!url) return;
    // Mark immediately to prevent duplicate resolution on re-render
    el.removeAttribute('data-pending');
    const resolved = await resolveFav(url);
    if (resolved && el.isConnected) {
      const size = parseInt(el.style.width) || settings.iconSize || 28;
      const img = makeImgIcon(resolved, '', size);
      el.replaceWith(img);
    }
  }));
}

// ── Ripple ──────────────────────────────────────────────
function doRipple(el, e) {
  const rect = el.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 2;
  const r = document.createElement('span');
  r.className = 'ripple';
  r.style.left = (e.clientX - rect.left) + 'px';
  r.style.top = (e.clientY - rect.top) + 'px';
  r.style.width = r.style.height = size + 'px';
  el.appendChild(r);
  r.addEventListener('animationend', () => r.remove());
}
