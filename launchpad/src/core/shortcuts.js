// src/core/shortcuts.js — Shortcut management, search, and sorting
'use strict';

import { uid } from '../utils/uid.js';
import { normaliseUrl } from '../utils/url.js';

export function createShortcut(shortcuts, { name, url, behaviour = 'inherit', folderId = null, iconUrl = null }) {
  const sc = { id: uid(), name, url, behaviour, folderId, iconUrl };
  return [...shortcuts, sc];
}

export function createShortcutReturn(shortcuts, data) {
  const sc = { id: uid(), name: data.name, url: data.url, behaviour: data.behaviour || 'inherit', folderId: data.folderId || null, iconUrl: data.iconUrl || null };
  return { shortcuts: [...shortcuts, sc], shortcut: sc };
}

export function updateShortcut(shortcuts, id, patch) {
  return shortcuts.map(s => s.id === id ? { ...s, ...patch } : s);
}

export function deleteShortcut(shortcuts, id) {
  return shortcuts.filter(s => s.id !== id);
}

export function duplicateShortcut(shortcuts, id) {
  const idx = shortcuts.findIndex(s => s.id === id);
  if (idx === -1) return shortcuts;
  const original = shortcuts[idx];
  const copy = { ...original, id: uid(), name: original.name + ' (copy)' };
  const arr = [...shortcuts];
  arr.splice(idx + 1, 0, copy);
  return arr;
}

export function searchShortcuts(shortcuts, query) {
  if (!query) return shortcuts;
  const q = query.toLowerCase().trim();
  if (!q) return shortcuts;

  const exact = shortcuts.filter(sc =>
    sc.name.toLowerCase().includes(q) || sc.url.toLowerCase().includes(q)
  );
  if (exact.length) return exact;

  return shortcuts.filter(sc => {
    const name = sc.name.toLowerCase();
    const url = sc.url.toLowerCase();
    return fuzzyMatch(q, name) || fuzzyMatch(q, url);
  });
}

function fuzzyMatch(pattern, str) {
  let pi = 0;
  for (let si = 0; si < str.length && pi < pattern.length; si++) {
    if (str[si] === pattern[pi]) pi++;
  }
  return pi === pattern.length;
}

export function sortByRecent(shortcuts, limit = 10) {
  return [...shortcuts].sort((a, b) => b.id.localeCompare(a.id)).slice(0, limit);
}

export function reorderShortcut(shortcuts, fromIdx, toIdx) {
  const arr = [...shortcuts];
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  return arr;
}

export function isDuplicateUrl(shortcuts, url, excludeId = null) {
  const hostname = (() => {
    try { return new URL(url).hostname; } catch { return null; }
  })();
  if (!hostname) return false;

  return shortcuts.some(s => {
    if (s.id === excludeId) return false;
    try { return new URL(s.url).hostname === hostname; }
    catch { return s.url === url; }
  });
}

export async function openShortcut(sc, behaviour) {
  const url = sc.url;
  try {
    if (behaviour === 'new-tab') {
      await chrome.tabs.create({ url, active: true });
    } else {
      const allTabs = await chrome.tabs.query({});
      const match = allTabs.find(t => normaliseUrl(t.url || '') === normaliseUrl(url));
      if (match) {
        await chrome.tabs.update(match.id, { active: true });
        await chrome.windows.update(match.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url, active: true });
      }
    }
  } catch {
    try { await chrome.tabs.create({ url, active: true }); } catch { /* noop */ }
  }
}

export async function openAllInFolder(shortcuts, folderId) {
  const toOpen = shortcuts.filter(s => s.folderId === folderId);
  for (const sc of toOpen) {
    await chrome.tabs.create({ url: sc.url, active: false });
  }
}
