// settings.js — Launchpad v3
'use strict';
import { defSettings, seedShortcuts, uid, normaliseUrl, getFolderFamilyIds, saveSyncState, unpackShortcuts, debounce, setShortcuts, setFolders, setSettings } from '../popup/popup.state.js';
import { icons } from '../utils/icons.js';

/* ── State ──────────────────────────────── */
let shortcuts       = [];
let folders         = [];
let settings        = {};
let customIcons     = {};
let favIconCache    = {};
let tabFavMap       = {};
let editingScId     = null;
let editingFolderId = null;
let pendingIconData = null;
let favTimer        = null;
let currentTabData  = null;
let bulkMode        = false;
let selectedIds     = new Set();
let scFilter        = '';
let selectedColor   = '';

/* ── Smooth pointer sortable ────────────────────────────────
   Uses pointerdown/move/up for 60fps drag. A ghost clone follows
   the cursor; the source dims; drop indicators animate smoothly.
   Works for both shortcuts and folders via event delegation.
──────────────────────────────────────────────────────────── */
function initSortable(listEl, { itemSel, handleSel, getById, onSorted, canDrag }) {
  let s = null;

  listEl.addEventListener('pointerdown', e => {
    if (canDrag && !canDrag()) return;
    const handle = e.target.closest(handleSel);
    if (!handle) return;
    const item = handle.closest(itemSel);
    if (!item || !listEl.contains(item) || !item.dataset.id) return;

    e.preventDefault();
    handle.setPointerCapture(e.pointerId);

    const rect = item.getBoundingClientRect();
    const ghost = item.cloneNode(true);
    ghost.style.cssText = [
      `position:fixed`, `left:${rect.left}px`, `top:${rect.top}px`,
      `width:${rect.width}px`, `margin:0`, `pointer-events:none`,
      `z-index:9999`, `opacity:.97`,
      `box-shadow:0 14px 44px rgba(0,0,0,.42)`,
      `transform:scale(1.028) rotate(.25deg)`,
      `transition:box-shadow 120ms ease, transform 120ms ease`,
      `will-change:top`,
    ].join(';');
    document.body.appendChild(ghost);
    item.style.opacity = '0.15';

    const allItems = () => [...listEl.querySelectorAll(itemSel)];
    s = { item, ghost, dropIdx: allItems().indexOf(item), startY: e.clientY, ghostTop: rect.top, allItems };
  }, { passive: false });

  listEl.addEventListener('pointermove', e => {
    if (!s) return;
    e.preventDefault();
    const dy = e.clientY - s.startY;
    s.ghost.style.top = (s.ghostTop + dy) + 'px';

    const items = s.allItems();
    let di = items.length;
    for (let i = 0; i < items.length; i++) {
      if (items[i] === s.item) continue;
      const { top, height } = items[i].getBoundingClientRect();
      if (e.clientY < top + height / 2) { di = i; break; }
    }
    if (di === s.dropIdx) return;
    s.dropIdx = di;
    const srcI = items.indexOf(s.item);
    items.forEach((it, i) => {
      it.classList.toggle('drop-above', i === di && di <= srcI);
      it.classList.toggle('drop-below', i === di - 1 && di > srcI);
    });
  }, { passive: false });

  const finish = (cancel = false) => {
    if (!s) return;
    const { item, ghost, dropIdx, allItems } = s;
    s = null;

    ghost.style.transition = 'opacity 140ms, transform 140ms';
    ghost.style.opacity = '0';
    ghost.style.transform = 'scale(.97)';
    setTimeout(() => ghost.remove(), 140);

    item.style.opacity = '';
    listEl.querySelectorAll(itemSel).forEach(it => it.classList.remove('drop-above','drop-below'));

    if (cancel) return;
    const items = allItems();
    const srcIdx = items.indexOf(item);
    if (dropIdx === srcIdx || dropIdx === srcIdx + 1) return;

    // Reorder using DOM order + data lookup
    const reordered = items.map(el => getById(el.dataset.id)).filter(Boolean);
    const [moved] = reordered.splice(srcIdx, 1);
    reordered.splice(dropIdx > srcIdx ? dropIdx - 1 : dropIdx, 0, moved);
    onSorted(reordered);
  };

  listEl.addEventListener('pointerup',     () => finish(false));
  listEl.addEventListener('pointercancel', () => finish(true));
}

/* ── DOM ────────────────────────────────── */
const $ = id => document.getElementById(id);
const tabBtns       = document.querySelectorAll('.tab');
const panels        = document.querySelectorAll('.panel');
const scList        = $('sc-list');
const btnAddSc      = $('btn-add-sc');
const btnExport     = $('btn-export');
const importFile    = $('import-file');
const scSearch      = $('sc-search');
const bulkBar       = $('bulk-bar');
const bulkCount     = $('bulk-count');
const btnBulkToggle = $('btn-bulk-toggle');
const btnSelectAll  = $('btn-select-all');
const btnSelectNone = $('btn-select-none');
const btnBulkDelete = $('btn-bulk-delete');
const bulkFolderSel = $('bulk-folder-sel');
const folderList    = $('folder-list');
const btnAddFolder  = $('btn-add-folder');
const segBtns       = document.querySelectorAll('.seg-btn');
const selCols       = $('sel-cols');
const selRows       = $('sel-rows');
const selIcon       = $('sel-icon');
const radioCards    = document.querySelectorAll('.radio-card');
const radioInputs   = document.querySelectorAll('input[name="beh"]');
const togCompact    = $('tog-compact');
const togCloseOnOpen= $('tog-close-on-open');
const togRemFolder  = $('tog-remember-folder');
const segRadius     = $('seg-radius');
const segAnimSpeed  = $('seg-animspeed');

// Shortcut modal
const scModalBg    = $('sc-modal-bg');
const scTitle      = $('sc-modal-title');
const scModalX     = $('sc-modal-x');
const scCancel     = $('sc-cancel');
const scSave       = $('sc-save');
const scId         = $('sc-id');
const scName       = $('sc-name');
const scUrl        = $('sc-url');
const scBeh        = $('sc-beh');
const scFolder     = $('sc-folder');
const iconFile     = $('icon-file');
const iconUrlInput = $('sc-icon-url');
const iconPreview  = $('icon-preview');
const iconStatus   = $('icon-status');
const btnClearIcon = $('btn-clear-icon');
const favStrip     = $('fav-strip');
const favIcon      = $('fav-icon');
const favDomain    = $('fav-domain');
const tabSuggestion = $('tab-suggestion');
const tabSugFavicon = $('tab-sug-favicon');
const tabSugTitle   = $('tab-sug-title');
const tabSugUrl     = $('tab-sug-url');
const btnUseTab     = $('btn-use-tab');
const btnDismissSug = $('btn-dismiss-sug');

// Folder modal
const folderModalBg = $('folder-modal-bg');
const folderTitle   = $('folder-modal-title');
const folderModalX  = $('folder-modal-x');
const folderCancel  = $('folder-cancel');
const folderSave    = $('folder-save');
const folderNameIn  = $('folder-name');
const folderParent  = $('folder-parent');
const colorSwatches = document.querySelectorAll('.swatch');

/* ── Boot ───────────────────────────────── */
(async function boot() {
  const [local, sync] = await Promise.all([
    chrome.storage.local.get(['shortcuts','customIcons','favIconCache']),
    chrome.storage.sync.get(['folders','settings']),
  ]);
  const rawSc = local.shortcuts ?? sync.shortcuts;
  shortcuts    = (!rawSc || rawSc.length === 0) ? seedShortcuts() : unpackShortcuts(rawSc);
  folders      = sync.folders   || [];
  settings     = { ...defSettings(), ...(sync.settings || {}) };
  customIcons  = local.customIcons  || {};
  favIconCache = local.favIconCache || {};

  if (!local.shortcuts || !sync.folders || !sync.settings) { saveSync(); }

  try {
    const tabs = await chrome.tabs.query({});
    tabs.forEach(tab => {
      if (tab.favIconUrl && tab.url) { try { const h = new URL(tab.url).hostname; if (h && !tabFavMap[h]) tabFavMap[h] = tab.favIconUrl; } catch {} }
    });
  } catch {}

  // Handle deep link from popup context menu (e.g. #edit=<id>)
  const hash = location.hash;
  if (hash.startsWith('#edit=')) {
    const id = hash.slice(6);
    const sc = shortcuts.find(s => s.id === id);
    if (sc) setTimeout(() => openScModal(sc), 200);
    history.replaceState(null, '', location.pathname);
  }

  applyTheme(settings.theme);
  syncAppearanceUI();
  syncBehaviourUI();
  renderShortcuts();
  renderFolders();
  wire();
})();



/* ── Shortcuts list ─────────────────────── */
function renderShortcuts() {
  scList.replaceChildren();
  const q = scFilter.toLowerCase().trim();
  const allFiltered = q
    ? shortcuts.filter(sc => sc.name.toLowerCase().includes(q) || sc.url.toLowerCase().includes(q))
    : shortcuts;

  if (!allFiltered.length) {
    const p = el('p','sc-empty');
    p.textContent = q ? 'No matches.' : 'No shortcuts yet. Click "Add" to get started.';
    scList.appendChild(p); return;
  }

  // Separate: ungrouped first, then grouped by folder order
  const ungrouped = allFiltered.filter(sc => !sc.folderId);
  const grouped = [];
  folders.forEach(f => {
    allFiltered.filter(sc => sc.folderId === f.id).forEach(sc => grouped.push(sc));
  });
  // Any foldered shortcuts whose folder is missing — append at very end
  const knownFolderIds = new Set(folders.map(f => f.id));
  allFiltered.filter(sc => sc.folderId && !knownFolderIds.has(sc.folderId)).forEach(sc => grouped.push(sc));

  const sorted = [...ungrouped, ...grouped];

  // Add a divider if there are both groups
  let addedDivider = false;
  sorted.forEach((sc, i) => {
    if (!addedDivider && ungrouped.length > 0 && grouped.length > 0 && i === ungrouped.length) {
      const div = el('div', 'sc-group-divider');
      div.textContent = 'In Folders';
      scList.appendChild(div);
      addedDivider = true;
    }
    scList.appendChild(makeScRow(sc, shortcuts.indexOf(sc)));
  });
  updateBulkBar();
}

function makeScRow(sc, idx) {
  const row = el('div', 'sc-row');
  row.dataset.id = sc.id; row.dataset.index = idx; row.draggable = false;

  // Checkbox (bulk mode)
  if (bulkMode) {
    const cb = el('div', 'sc-checkbox' + (selectedIds.has(sc.id) ? ' checked' : ''));
    cb.addEventListener('click', () => {
      if (selectedIds.has(sc.id)) selectedIds.delete(sc.id); else selectedIds.add(sc.id);
      cb.classList.toggle('checked', selectedIds.has(sc.id));
      updateBulkBar();
    });
    row.appendChild(cb);
  }

  const handle = el('div', 'sc-handle');
  handle.appendChild(icons.dragHandle());
  row.appendChild(handle);
  row.appendChild(makeRowFav(sc));

  const info = el('div', 'sc-info');
  info.appendChild(el('div', 'sc-name', { textContent: sc.name }));
  info.appendChild(el('div', 'sc-url', { textContent: sc.url }));
  row.appendChild(info);

  if (sc.folderId) {
    const f = folders.find(f => f.id === sc.folderId);
    if (f) {
      const badge = el('span', 'sc-folder-badge');
      if (f.color) badge.style.color = f.color;
      badge.appendChild(icons.folderBadge());
      badge.appendChild(document.createTextNode(' ' + f.name));
      row.appendChild(badge);
    }
  }

  const actions = el('div', 'sc-actions');

  // Edit
  const editBtn = iconBtn(icons.edit(), 'Edit');
  editBtn.addEventListener('click', e => { e.stopPropagation(); openScModal(sc); });

  // Duplicate
  const dupBtn = iconBtn(icons.dup(), 'Duplicate', 'dup');
  dupBtn.addEventListener('click', e => {
    e.stopPropagation();
    const copy = { ...sc, id: uid(), name: sc.name + ' (copy)' };
    shortcuts.splice(idx + 1, 0, copy);
    saveSync(); renderShortcuts();
  });

  // Delete
  const delBtn = iconBtn(icons.del(), 'Delete', 'danger');
  delBtn.addEventListener('click', e => {
    e.stopPropagation();
    shortcuts = shortcuts.filter(s => s.id !== sc.id);
    if (customIcons[sc.id]) { delete customIcons[sc.id]; chrome.storage.local.set({ customIcons }); }
    saveSync(); renderShortcuts();
  });

  actions.appendChild(editBtn); actions.appendChild(dupBtn); actions.appendChild(delBtn);
  row.appendChild(actions);
  return row;
}

function updateBulkBar() {
  bulkCount.textContent = selectedIds.size + ' selected';
  btnBulkDelete.disabled = selectedIds.size === 0;
  bulkFolderSel.disabled = selectedIds.size === 0;
}

function populateBulkFolderSel() {
  bulkFolderSel.replaceChildren();
  const defOpt = document.createElement('option');
  defOpt.value = ""; defOpt.textContent = "Move to folder…";
  bulkFolderSel.appendChild(defOpt);
  // "Remove from folder" option
  const rem = document.createElement('option');
  rem.value = '__root__'; rem.textContent = '✕ Remove from folder';
  bulkFolderSel.appendChild(rem);
  // All root folders
  folders.filter(f => !f.parentId).forEach(f => {
    const o = document.createElement('option');
    o.value = f.id; o.textContent = f.name;
    bulkFolderSel.appendChild(o);
    // Sub-folders indented
    folders.filter(sf => sf.parentId === f.id).forEach(sf => {
      const so = document.createElement('option');
      so.value = sf.id; so.textContent = '  └ ' + sf.name;
      bulkFolderSel.appendChild(so);
    });
  });
}

/* ── Favicon ────────────────────────────── */
function makeRowFav(sc) {
  if (sc.iconUrl) return makeImgFav(sc.iconUrl, sc.name);
  if (customIcons[sc.id]) return makeImgFav(customIcons[sc.id], sc.name);
  return buildFavChain(sc.url, sc.name, 'sc-fav', 'sc-fav-fb');
}
function makeImgFav(src, name) {
  const img = el('img','sc-fav'); img.alt = ''; img.src = src;
  img.onerror = () => img.replaceWith(makeLetterFav(name)); return img;
}
function buildFavChain(url, name, imgCls, fbCls) {
  const origin = toOrigin(url); if (!origin) return makeLetterFav(name, fbCls);
  const hostname = new URL(origin).hostname;
  const sources = [favIconCache[hostname]||null, tabFavMap[hostname]||null,
    `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(origin)}&size=32`,
    `https://icons.duckduckgo.com/ip3/${hostname}.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(origin)}&sz=32`].filter(Boolean);
  const deduped = [...new Set(sources)];
  const img = el('img', imgCls); img.alt = ''; let si = 0;
  img.onload = () => { const w = deduped[si-1]; if (w && !w.startsWith('data:') && favIconCache[hostname]!==w) { favIconCache[hostname]=w; chrome.storage.local.set({favIconCache}); } };
  img.onerror = () => { if (si < deduped.length) img.src = deduped[si++]; else img.replaceWith(makeLetterFav(name, fbCls)); };
  img.src = deduped[si++]; return img;
}
function makeLetterFav(name, fbCls = 'sc-fav-fb') { const d = el('div', fbCls); d.textContent=(name||'?')[0].toUpperCase(); return d; }

/* ── Folders list ───────────────────────── */
function renderFolders() {
  folderList.replaceChildren();
  const rootFolders = folders.filter(f => !f.parentId);
  if (!rootFolders.length) {
    const p = el('p','sc-empty'); p.textContent = 'No folders yet.'; folderList.appendChild(p);
    if (bulkMode) populateBulkFolderSel();
    return;
  }
  rootFolders.forEach(f => {
    folderList.appendChild(makeFolderRow(f));
    // Sub-folders indented
    folders.filter(sf => sf.parentId === f.id).forEach(sf => folderList.appendChild(makeFolderRow(sf, true)));
  });
  // Keep the bulk folder dropdown in sync
  if (bulkMode) populateBulkFolderSel();
}

function makeFolderRow(folder, isNested = false) {
  const wrap = el('div', 'folder-row-wrap');
  const row = el('div', 'folder-row' + (isNested ? ' folder-nested' : ''));
  row.dataset.id = folder.id; row.draggable = false;
  wrap.appendChild(row);

  const handle = el('span', 'sc-handle');
  handle.title = 'Drag to reorder';
  handle.appendChild(icons.dragHandle());
  row.appendChild(handle);

  // Folder SVG icon — colored if folder has a color
  const icon = el('div', 'folder-icon');
  icon.appendChild(icons.folderIcon());
  if (folder.color) icon.style.color = folder.color;
  row.appendChild(icon);

  // Name as static label (no inline editing — use Edit button instead)
  const nameLabel = el('span', 'folder-name-label');
  nameLabel.textContent = folder.name;
  row.appendChild(nameLabel);

  const folderScs = shortcuts.filter(s => s.folderId === folder.id);
  const count = folderScs.length;
  const badge = el('span','folder-sc-count'); badge.textContent = count + ' shortcut' + (count!==1?'s':''); row.appendChild(badge);

  // Open all button
  const openAll = el('button', 'folder-open-all'); openAll.title = 'Open all shortcuts in new tabs';
  openAll.appendChild(icons.openAll());
  openAll.appendChild(document.createTextNode(' Open all'));
  openAll.addEventListener('click', () => {
    const toOpen = shortcuts.filter(s => s.folderId === folder.id);
    toOpen.forEach(sc => chrome.tabs.create({ url: sc.url, active: false }));
  });
  row.appendChild(openAll);

  // Edit button — opens the folder modal pre-filled
  const editBtn = iconBtn(icons.edit(), 'Edit folder');
  editBtn.addEventListener('click', () => openFolderModal(folder));
  row.appendChild(editBtn);

  // Dropdown toggle — shows shortcuts inside this folder
  const dropBtn = el('button', 'folder-drop-btn');
  dropBtn.title = count ? 'Show shortcuts in this folder' : 'No shortcuts in this folder';
  dropBtn.appendChild(icons.chevronDown());
  row.appendChild(dropBtn);

  // Dropdown panel (shortcuts list)
  let expanded = false;
  const dropPanel = el('div', 'folder-drop-panel hidden');
  if (count === 0) {
    const empty = el('p', 'folder-drop-empty'); empty.textContent = 'No shortcuts in this folder.';
    dropPanel.appendChild(empty);
  } else {
    folderScs.forEach(sc => {
      const item = el('div', 'folder-drop-item');
      // Small favicon
      const favEl = makeRowFav(sc);
      item.appendChild(favEl);
      const nm = el('span', 'folder-drop-name'); nm.textContent = sc.name;
      const ur = el('span', 'folder-drop-url'); ur.textContent = sc.url;
      const txt = el('div', 'folder-drop-info');
      txt.appendChild(nm); txt.appendChild(ur);
      item.appendChild(txt);

      const editBtn = iconBtn(icons.edit(), 'Edit shortcut');
      editBtn.addEventListener('click', e => { e.stopPropagation(); openScModal(sc); });
      item.appendChild(editBtn);

      dropPanel.appendChild(item);
    });
  }
  wrap.appendChild(dropPanel);

  dropBtn.addEventListener('click', () => {
    expanded = !expanded;
    dropPanel.classList.toggle('hidden', !expanded);
    dropBtn.classList.toggle('open', expanded);
  });

  const delBtn = iconBtn(icons.delFolder(), 'Delete folder', 'danger');
  delBtn.addEventListener('click', () => {
    const familyIds = getFolderFamilyIds(folder.id);
    shortcuts = shortcuts.map(s => familyIds.includes(s.folderId) ? {...s, folderId:null} : s);
    folders = folders.filter(f => !familyIds.includes(f.id));
    saveSync(); renderFolders(); renderShortcuts();
  });
  row.appendChild(delBtn);

  // ← Drag handled by initSortable() on the list container
  wrap.dataset.id = folder.id;

  return wrap;
}



/* ── Shortcut modal ─────────────────────── */
function openScModal(sc = null) {
  editingScId = sc?.id ?? null; pendingIconData = null;
  scTitle.textContent = sc ? 'Edit Shortcut' : 'Add Shortcut';
  scId.value = sc?.id ?? ''; scName.value = sc?.name ?? ''; scUrl.value = sc?.url ?? '';
  scBeh.value = sc?.behaviour ?? 'inherit'; iconUrlInput.value = sc?.iconUrl ?? '';
  scFolder.replaceChildren();
  const scNone = document.createElement('option'); scNone.value = ""; scNone.textContent = "— No folder —";
  scFolder.appendChild(scNone);
  folders.filter(f => !f.parentId).forEach(f => {
    const o = document.createElement('option');
    o.value = f.id; o.textContent = f.name; if (sc?.folderId===f.id) o.selected = true;
    scFolder.appendChild(o);
    // sub-folders
    folders.filter(sf => sf.parentId===f.id).forEach(sf => {
      const so = document.createElement('option');
      so.value = sf.id; so.textContent = '  └ ' + sf.name; if (sc?.folderId===sf.id) so.selected = true;
      scFolder.appendChild(so);
    });
  });
  resetIconUI();
  if (sc?.iconUrl) previewIconFromUrl(sc.iconUrl);
  else if (sc && customIcons[sc.id]) showIconPreview(customIcons[sc.id], 'Uploaded file');
  hideFavStrip(); if (sc?.url) showFavStrip(sc.url);
  hideSuggestion();
  if (!sc) { fetchActiveTab().then(tab => { if (!tab) return; const exists = shortcuts.some(s => { try { return new URL(s.url).hostname===new URL(tab.url).hostname; } catch { return false; } }); if (exists) return; currentTabData = tab; showSuggestion(tab); }); }
  scModalBg.classList.remove('hidden'); setTimeout(() => scName.focus(), 50);
}
function closeScModal() {
  scModalBg.classList.add('hidden'); hideFavStrip(); hideSuggestion(); clearTimeout(favTimer);
  resetIconUI(); iconUrlInput.value = ''; editingScId = pendingIconData = currentTabData = null;
}
function submitScModal() {
  const name = scName.value.trim(); let url = scUrl.value.trim(); const iconUrl = iconUrlInput.value.trim();
  if (!name) { scName.focus(); return; } if (!url) { scUrl.focus(); return; }
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  if (iconUrl && !/^https?:\/\//i.test(iconUrl)) { iconStatus.textContent='Icon URL must start with https://'; iconStatus.className='icon-status err'; iconUrlInput.focus(); return; }
  const patch = { name, url, behaviour:scBeh.value, folderId:scFolder.value||null, iconUrl:iconUrl||null };
  if (editingScId) { shortcuts = shortcuts.map(s => s.id===editingScId ? {...s,...patch} : s); }
  else { shortcuts.push({ id:uid(), ...patch }); editingScId = shortcuts[shortcuts.length-1].id; }
  if (iconUrl) { if (customIcons[editingScId]) { delete customIcons[editingScId]; chrome.storage.local.set({customIcons}); } }
  else if (pendingIconData !== null) {
    if (pendingIconData==='') delete customIcons[editingScId]; else customIcons[editingScId]=pendingIconData;
    chrome.storage.local.set({customIcons});
  }
  saveSync(); renderShortcuts(); closeScModal();
}

/* ── Icon helpers ───────────────────────── */
function resetIconUI() {
  iconPreview.replaceChildren(icons.emptyIcon());
  iconPreview.classList.remove('loaded'); iconStatus.textContent=''; iconStatus.className='icon-status'; 
  btnClearIcon.style.display='none'; iconFile.value=''; 
}
function showIconPreview(src, label='') { 
  iconPreview.replaceChildren(); 
  const img=document.createElement('img'); img.src=src; 
  img.onerror=()=>{ 
    iconPreview.replaceChildren(icons.emptyIcon());
    iconPreview.classList.remove('loaded'); iconStatus.textContent='Failed'; iconStatus.className='icon-status err'; 
  }; 
  img.onload=()=>{ 
    iconPreview.classList.add('loaded'); iconStatus.textContent=label||'Custom icon set'; 
    iconStatus.className='icon-status ok'; 
  }; 
  iconPreview.appendChild(img); btnClearIcon.style.display=''; 
}
function previewIconFromUrl(url) { if (!url) { resetIconUI(); return; } iconStatus.textContent='Loading…'; iconStatus.className='icon-status'; const t=new Image(); t.onload=()=>showIconPreview(url,'Image URL set ✓'); t.onerror=()=>{ iconPreview.classList.remove('loaded'); iconStatus.textContent='✕ Could not load'; iconStatus.className='icon-status err'; btnClearIcon.style.display=''; }; t.src=url; }
function fetchActiveTab() { return new Promise(resolve => { try { chrome.tabs.query({active:true,currentWindow:true}, tabs => { const tab=tabs?.[0]; if (!tab?.url||tab.url.startsWith('chrome://')||tab.url.startsWith('chrome-extension://')) { resolve(null); return; } resolve({url:tab.url, title:tab.title||new URL(tab.url).hostname, favIconUrl:tab.favIconUrl||null}); }); } catch { resolve(null); } }); }
function showSuggestion(tab) { tabSugFavicon.src=''; if (tab.favIconUrl) { tabSugFavicon.src=tab.favIconUrl; tabSugFavicon.onerror=()=>{ try { const o=new URL(tab.url).origin; tabSugFavicon.onerror=null; tabSugFavicon.src=`chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(o)}&size=32`; } catch {} }; } else { try { const o=new URL(tab.url).origin; tabSugFavicon.src=`chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(o)}&size=32`; } catch {} } tabSugTitle.textContent=tab.title.length>40?tab.title.slice(0,38)+'…':tab.title; try { const u=new URL(tab.url); tabSugUrl.textContent=u.hostname+(u.pathname!=='/'?u.pathname:''); } catch { tabSugUrl.textContent=tab.url; } tabSuggestion.classList.remove('hidden'); }
function hideSuggestion() { tabSuggestion.classList.add('hidden'); tabSugFavicon.src=''; tabSugTitle.textContent=''; tabSugUrl.textContent=''; }
function applyTabSuggestion(tab) { if (!tab) return; scName.value=tab.title.length>50?tab.title.slice(0,50):tab.title; try { const u=new URL(tab.url); scUrl.value=u.origin+(u.pathname!=='/'?u.pathname:''); } catch { scUrl.value=tab.url; } if (tab.favIconUrl&&tab.favIconUrl.startsWith('http')) { iconUrlInput.value=tab.favIconUrl; previewIconFromUrl(tab.favIconUrl); } else if (tab.favIconUrl) showIconPreview(tab.favIconUrl,'Tab favicon'); showFavStrip(scUrl.value); hideSuggestion(); scName.select(); }

function showFavStrip(rawUrl) {
  let url = rawUrl.trim(); if (!/^https?:\/\//i.test(url)) url='https://'+url;
  const origin = toOrigin(url); if (!origin) { hideFavStrip(); return; }
  const hostname = new URL(origin).hostname; favDomain.textContent=hostname; 
  favStrip.classList.remove('hidden'); favIcon.replaceChildren();
  const img=document.createElement('img'); img.alt='';
  const sources=[favIconCache[hostname]||null, tabFavMap[hostname]||null, `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(origin)}&size=32`, `https://icons.duckduckgo.com/ip3/${hostname}.ico`, `https://www.google.com/s2/favicons?domain=${encodeURIComponent(origin)}&sz=32`].filter(Boolean);
  const deduped=[...new Set(sources)]; let si=0;
  img.onload=()=>{ const w=deduped[si-1]; if (w&&!w.startsWith('data:')&&favIconCache[hostname]!==w) { favIconCache[hostname]=w; chrome.storage.local.set({favIconCache}); } };
  img.onerror=()=>{ if (si<deduped.length) img.src=deduped[si++]; else { img.remove(); const fb=el('div','fav-fb'); fb.textContent=(scName.value.trim()||url)[0].toUpperCase(); favIcon.appendChild(fb); } };
  img.src=deduped[si++]; favIcon.appendChild(img);
}
function hideFavStrip() { favStrip.classList.add('hidden'); favIcon.replaceChildren(); 
favDomain.textContent=''; }

/* ── Folder modal ───────────────────────── */
function openFolderModal(folder = null) {
  editingFolderId = folder?.id ?? null;
  folderTitle.textContent = folder ? 'Edit Folder' : 'New Folder';
  folderNameIn.value = folder?.name ?? '';
  selectedColor = folder?.color ?? '';

  // Populate parent dropdown (exclude self and children)
  folderParent.replaceChildren();
  const fpNone = document.createElement('option'); fpNone.value = ""; fpNone.textContent = "— None (root) —";
  folderParent.appendChild(fpNone);
  folders.filter(f => f.id !== folder?.id && !f.parentId).forEach(f => {
    const o = document.createElement('option');
    o.value = f.id; o.textContent = f.name;
    if (folder?.parentId === f.id) o.selected = true;
    folderParent.appendChild(o);
  });

  // Sync swatch selection
  colorSwatches.forEach(s => s.classList.toggle('active', s.dataset.color === selectedColor));
  folderModalBg.classList.remove('hidden');
  setTimeout(() => folderNameIn.focus(), 50);
}
function closeFolderModal() { folderModalBg.classList.add('hidden'); editingFolderId = null; }
function submitFolderModal() {
  const name = folderNameIn.value.trim(); if (!name) { folderNameIn.focus(); return; }
  const parentId = folderParent.value || null;
  const patch = { name, color: selectedColor || null, parentId };
  if (editingFolderId) { folders = folders.map(f => f.id===editingFolderId ? {...f,...patch} : f); }
  else { folders.push({ id:uid(), ...patch }); }
  saveSync(); renderFolders(); closeFolderModal();
}

/* ── Import / Export ────────────────────── */
function doExport() {
  const payload = JSON.stringify({ version:3, shortcuts, folders }, null, 2);
  const blob = new Blob([payload], { type:'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a'); a.href=url; a.download='launchpad-shortcuts.json'; a.click(); URL.revokeObjectURL(url);
}
function doImport(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const data = JSON.parse(e.target.result);
      if (!Array.isArray(data.shortcuts)) { alert('Invalid file.'); return; }
      const existUrls = new Set(shortcuts.map(s => normaliseUrl(s.url)));
      
      let folderIdMap = {};
      if (Array.isArray(data.folders)) {
        data.folders.forEach(f => {
          let exist = folders.find(x => x.name === f.name);
          if (!exist) {
            const newId = uid();
            folderIdMap[f.id] = newId;
            folders.push({ id: newId, name: f.name, color: f.color || null, parentId: null });
          } else {
            folderIdMap[f.id] = exist.id;
          }
        });
        folders.forEach(f => {
          const src = data.folders.find(df => folderIdMap[df.id] === f.id);
          if (src && src.parentId && folderIdMap[src.parentId]) {
            f.parentId = folderIdMap[src.parentId];
          }
        });
      }

      const newSc = data.shortcuts.filter(s => {
        if (!s.name || !s.url) return false;
        return !existUrls.has(normaliseUrl(s.url));
      }).map(s => ({
        ...s,
        id: uid(),
        folderId: s.folderId && folderIdMap[s.folderId] ? folderIdMap[s.folderId] : null,
        behaviour: s.behaviour || 'inherit'
      }));

      shortcuts = [...shortcuts,...newSc];
      saveSync(); renderShortcuts(); renderFolders(); alert(`Imported ${newSc.length} shortcut(s).`);
    } catch { alert('Failed to parse file.'); }
  };
  reader.readAsText(file);
}

/* ── Appearance / Behaviour ─────────────── */
function syncAppearanceUI() {
  selCols.value  = String(settings.cols     || 4);
  selRows.value  = String(settings.rows     || 4);
  selIcon.value  = String(settings.iconSize || 36);

  const themeBtns  = document.getElementById('seg-theme').querySelectorAll('.seg-btn');
  themeBtns.forEach(b => b.classList.toggle('active', b.dataset.theme === (settings.theme || 'dark')));

  const viewBtns = document.getElementById('seg-viewmode').querySelectorAll('.seg-btn');
  viewBtns.forEach(b => b.classList.toggle('active', b.dataset.view === (settings.viewMode || 'grid')));

  const labelBtns = document.getElementById('seg-labels').querySelectorAll('.seg-btn');
  labelBtns.forEach(b => b.classList.toggle('active', b.dataset.show === String(settings.showLabels ?? true)));

  const heightBtns = document.getElementById('seg-height').querySelectorAll('.seg-btn');
  heightBtns.forEach(b => b.classList.toggle('active', b.dataset.height === (settings.gridHeight || 'fixed')));

  // Compact mode toggle
  if (togCompact) {
    const on = !!settings.compactMode;
    togCompact.setAttribute('aria-checked', String(on));
  }

  // Tile radius (can be a number or 'squircle')
  if (segRadius) {
    const r = String(settings.tileRadius ?? 12);
    segRadius.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.radius === r));
  }

  // Anim speed
  if (segAnimSpeed) {
    const sp = settings.animSpeed || 'normal';
    segAnimSpeed.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.speed === sp));
  }
}
function syncBehaviourUI() {
  const v = settings.behaviour || 'smart';
  radioInputs.forEach(r => { r.checked = r.value === v; });
  radioCards.forEach(c => c.classList.toggle('checked', c.dataset.val === v));
  if (togCloseOnOpen) togCloseOnOpen.setAttribute('aria-checked', String(settings.closeOnOpen !== false));
  if (togRemFolder)   togRemFolder.setAttribute('aria-checked', String(settings.rememberFolder !== false));
}
function applyTheme(t) { document.documentElement.dataset.theme = t || 'dark'; }
function saveSync() {
  setShortcuts(shortcuts);
  setFolders(folders);
  setSettings(settings);
  saveSyncState();
}

/* ── Wire ───────────────────────────────── */
function wire() {
  tabBtns.forEach(btn => btn.addEventListener('click', () => {
    tabBtns.forEach(b=>b.classList.remove('active')); panels.forEach(p=>p.classList.remove('active'));
    btn.classList.add('active');
    const p = document.getElementById('tab-'+btn.dataset.tab); if (p) p.classList.add('active');
  }));

  btnAddSc.addEventListener('click', () => openScModal());
  btnExport.addEventListener('click', doExport);
  importFile.addEventListener('change', () => { doImport(importFile.files[0]); importFile.value=''; });

  // Shortcuts search — debounced to avoid lag on large lists
  const debouncedScSearch = debounce(() => { scFilter = scSearch.value; renderShortcuts(); }, 150);
  scSearch.addEventListener('input', debouncedScSearch);

  // Bulk mode
  btnBulkToggle.addEventListener('click', () => {
    bulkMode = !bulkMode; selectedIds.clear();
    btnBulkToggle.classList.toggle('active', bulkMode);
    bulkBar.classList.toggle('hidden', !bulkMode);
    if (bulkMode) populateBulkFolderSel();
    renderShortcuts();
  });
  btnSelectAll.addEventListener('click', () => { shortcuts.forEach(s=>selectedIds.add(s.id)); updateBulkBar(); renderShortcuts(); });
  btnSelectNone.addEventListener('click', () => { selectedIds.clear(); updateBulkBar(); renderShortcuts(); });
  btnBulkDelete.addEventListener('click', () => {
    if (!selectedIds.size) return;
    if (!confirm(`Delete ${selectedIds.size} shortcut(s)?`)) return;
    shortcuts = shortcuts.filter(s => !selectedIds.has(s.id));
    selectedIds.clear(); saveSync(); renderShortcuts(); updateBulkBar();
  });

  // Move selected shortcuts to a folder
  bulkFolderSel.addEventListener('change', () => {
    const val = bulkFolderSel.value;
    if (!val || !selectedIds.size) { bulkFolderSel.value = ''; return; }
    const folderId = val === '__root__' ? null : val;
    shortcuts = shortcuts.map(s =>
      selectedIds.has(s.id) ? { ...s, folderId } : s
    );
    saveSync(); renderShortcuts();
    bulkFolderSel.value = '';
  });

  // Shortcut modal
  scModalX.addEventListener('click', closeScModal); scCancel.addEventListener('click', closeScModal); scSave.addEventListener('click', submitScModal);
  scModalBg.addEventListener('mousedown', e => { if (e.target===scModalBg) closeScModal(); });
  btnUseTab.addEventListener('click', () => applyTabSuggestion(currentTabData));
  btnDismissSug.addEventListener('click', () => { hideSuggestion(); currentTabData=null; setTimeout(()=>scName.focus(),50); });

  iconFile.addEventListener('change', () => {
    const file = iconFile.files[0]; if (!file) return;
    iconStatus.textContent='Processing…'; iconStatus.className='icon-status';
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        // Compress to 32×32 WebP — dramatically reduces storage footprint
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 32;
        canvas.getContext('2d').drawImage(img, 0, 0, 32, 32);
        const webp = canvas.toDataURL('image/webp', 0.85);
        // Fallback: if WebP not supported (returns png anyway), still use result
        pendingIconData = webp;
        iconUrlInput.value = '';
        showIconPreview(pendingIconData, `${file.name} (32px WebP)`);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
  let iconUrlTimer = null;
  iconUrlInput.addEventListener('input', () => { clearTimeout(iconUrlTimer); const v=iconUrlInput.value.trim(); if (!v) { pendingIconData&&pendingIconData!==''?showIconPreview(pendingIconData,'Uploaded'):resetIconUI(); return; } iconStatus.textContent='Loading…'; iconStatus.className='icon-status'; iconUrlTimer=setTimeout(()=>{ pendingIconData=null; iconFile.value=''; previewIconFromUrl(v); },500); });
  btnClearIcon.addEventListener('click', () => { pendingIconData=''; iconUrlInput.value=''; resetIconUI(); iconStatus.textContent='Icon removed'; iconStatus.className='icon-status'; });
  scUrl.addEventListener('input', () => { clearTimeout(favTimer); const v=scUrl.value.trim(); if (!v) { hideFavStrip(); return; } favTimer=setTimeout(()=>showFavStrip(v),400); });

  document.addEventListener('keydown', e => {
    if (!scModalBg.classList.contains('hidden')) {
      if (e.key==='Escape') { e.preventDefault(); closeScModal(); }
      if (e.key==='Enter'&&e.target.tagName!=='TEXTAREA') { e.preventDefault(); submitScModal(); }
    }
    if (!folderModalBg.classList.contains('hidden')) {
      if (e.key==='Escape') { e.preventDefault(); closeFolderModal(); }
      if (e.key==='Enter') { e.preventDefault(); submitFolderModal(); }
    }
  });

  // Folders
  btnAddFolder.addEventListener('click', () => openFolderModal());
  folderModalBg.addEventListener('mousedown', e => { if (e.target===folderModalBg) closeFolderModal(); });
  folderModalX.addEventListener('click', closeFolderModal); folderCancel.addEventListener('click', closeFolderModal); folderSave.addEventListener('click', submitFolderModal);

  // Color swatches
  colorSwatches.forEach(s => s.addEventListener('click', () => {
    selectedColor = s.dataset.color;
    colorSwatches.forEach(sw=>sw.classList.toggle('active', sw===s));
  }));

  // Appearance
  const themeBtns = document.getElementById('seg-theme').querySelectorAll('.seg-btn');
  themeBtns.forEach(btn=>btn.addEventListener('click',()=>{ settings.theme=btn.dataset.theme; themeBtns.forEach(b=>b.classList.toggle('active',b===btn)); applyTheme(settings.theme); saveSync(); }));
  const viewBtns = document.getElementById('seg-viewmode').querySelectorAll('.seg-btn');
  viewBtns.forEach(btn=>btn.addEventListener('click',()=>{ settings.viewMode=btn.dataset.view; viewBtns.forEach(b=>b.classList.toggle('active',b===btn)); saveSync(); }));
  const labelBtns = document.getElementById('seg-labels').querySelectorAll('.seg-btn');
  labelBtns.forEach(btn=>btn.addEventListener('click',()=>{ settings.showLabels=(btn.dataset.show==='true'); labelBtns.forEach(b=>b.classList.toggle('active',b===btn)); saveSync(); }));
  const heightBtns = document.getElementById('seg-height').querySelectorAll('.seg-btn');
  heightBtns.forEach(btn=>btn.addEventListener('click',()=>{ settings.gridHeight=btn.dataset.height; heightBtns.forEach(b=>b.classList.toggle('active',b===btn)); saveSync(); }));

  selCols.addEventListener('change',()=>{ settings.cols=+selCols.value; saveSync(); });
  selRows.addEventListener('change',()=>{ settings.rows=+selRows.value; saveSync(); });
  selIcon.addEventListener('change',()=>{ settings.iconSize=+selIcon.value; saveSync(); });

  // Behaviour — single click handler on the label card (avoids duplicate change event)
  radioCards.forEach(card => card.addEventListener('click', () => {
    const v = card.dataset.val;
    radioCards.forEach(c => c.classList.toggle('checked', c.dataset.val === v));
    radioInputs.forEach(r => { r.checked = r.value === v; });
    settings.behaviour = v;
    saveSync();
  }));

  // Close on open toggle
  if (togCloseOnOpen) togCloseOnOpen.addEventListener('click', () => {
    settings.closeOnOpen = !(settings.closeOnOpen !== false);
    togCloseOnOpen.setAttribute('aria-checked', String(settings.closeOnOpen));
    saveSync();
  });

  if (togRemFolder) togRemFolder.addEventListener('click', () => {
    settings.rememberFolder = !(settings.rememberFolder !== false);
    togRemFolder.setAttribute('aria-checked', String(settings.rememberFolder));
    saveSync();
  });

  // Compact mode toggle
  if (togCompact) togCompact.addEventListener('click', () => {
    settings.compactMode = !settings.compactMode;
    togCompact.setAttribute('aria-checked', String(settings.compactMode));
    saveSync();
  });

  // Tile radius
  if (segRadius) {
    segRadius.querySelectorAll('.seg-btn').forEach(btn => btn.addEventListener('click', () => {
      const val = btn.dataset.radius;
      settings.tileRadius = val === 'squircle' ? 'squircle' : +val;
      segRadius.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      saveSync();
    }));
  }

  // Animation speed
  if (segAnimSpeed) {
    segAnimSpeed.querySelectorAll('.seg-btn').forEach(btn => btn.addEventListener('click', () => {
      settings.animSpeed = btn.dataset.speed;
      segAnimSpeed.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      saveSync();
    }));
  }
  // ── Smooth drag-to-sort for both lists ──────────────────
  initSortable(scList, {
    itemSel:   '.sc-row',
    handleSel: '.sc-handle',
    getById:   id => shortcuts.find(s => s.id === id),
    onSorted:  arr => { shortcuts = arr; saveSync(); renderShortcuts(); },
    canDrag:   () => !bulkMode && !scFilter,
  });
  initSortable(folderList, {
    itemSel:   '.folder-row-wrap',
    handleSel: '.sc-handle',
    getById:   id => folders.find(f => f.id === id),
    onSorted:  arr => { folders = arr; saveSync(); renderFolders(); renderShortcuts(); },
  });
}

/* ── Helpers ────────────────────────────── */
function toOrigin(url) { try { return new URL(url).origin; } catch { try { return new URL('https://'+url).origin; } catch { return null; } } }
function el(tag, cls, props) { const e=document.createElement(tag); if (cls) e.className=cls; if (props) Object.assign(e, props); return e; }
function iconBtn(svgNode, title, extra='') { const b=el('button','icon-btn'+(extra?' '+extra:'')); b.title=title; b.appendChild(svgNode); return b; }
