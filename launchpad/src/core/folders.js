// src/core/folders.js — Folder management with nesting, pinning, colors
'use strict';

import { uid } from '../utils/uid.js';

export function createFolder(folders, { name, color = null, parentId = null, pinned = false }) {
  const folder = { id: uid(), name, color, parentId, pinned };
  return [...folders, folder];
}

export function updateFolder(folders, id, patch) {
  return folders.map(f => f.id === id ? { ...f, ...patch } : f);
}

export function deleteFolder(folders, shortcuts, folderId) {
  const descIds = getDescendantIds(folders, folderId);
  const allIds = [folderId, ...descIds];

  const updatedShortcuts = shortcuts.map(s =>
    allIds.includes(s.folderId) ? { ...s, folderId: null } : s
  );

  const updatedFolders = folders.filter(f => !allIds.includes(f.id));

  return { folders: updatedFolders, shortcuts: updatedShortcuts };
}

export function getRootFolders(folders) {
  return folders
    .filter(f => !f.parentId)
    .sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return a.name.localeCompare(b.name);
    });
}

export function getSubFolders(folders, parentId) {
  return folders
    .filter(f => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getFolderById(folders, id) {
  return folders.find(f => f.id === id) || null;
}

export function getFolderPath(folders, folderId) {
  const path = [];
  let current = getFolderById(folders, folderId);
  while (current) {
    path.unshift(current);
    current = current.parentId ? getFolderById(folders, current.parentId) : null;
  }
  return path;
}

export function getFolderShortcuts(shortcuts, folderId) {
  return shortcuts.filter(s => s.folderId === folderId);
}

export function getFolderCount(shortcuts, folders, folderId) {
  const directCount = shortcuts.filter(s => s.folderId === folderId).length;
  const subCount = folders.filter(f => f.parentId === folderId).length;
  return { shortcuts: directCount, subFolders: subCount };
}

function getDescendantIds(folders, parentId) {
  const children = folders.filter(f => f.parentId === parentId);
  let ids = children.map(f => f.id);
  for (const child of children) {
    ids = [...ids, ...getDescendantIds(folders, child.id)];
  }
  return ids;
}

export function moveToFolder(shortcuts, scId, folderId) {
  return shortcuts.map(s => s.id === scId ? { ...s, folderId } : s);
}

export function toggleFolderPin(folders, folderId) {
  return folders.map(f => f.id === folderId ? { ...f, pinned: !f.pinned } : f);
}

export function reorderFolder(folders, fromId, toId, insertBefore) {
  const fromIdx = folders.findIndex(f => f.id === fromId);
  const toIdx = folders.findIndex(f => f.id === toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return folders;

  const arr = [...folders];
  const [moved] = arr.splice(fromIdx, 1);
  let insertAt = fromIdx < toIdx ? toIdx - 1 : toIdx;
  if (!insertBefore) insertAt++;
  insertAt = Math.max(0, Math.min(arr.length, insertAt));
  arr.splice(insertAt, 0, moved);
  return arr;
}

export function folderSvg(size = 26) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
}

export const FOLDER_COLORS = [
  { value: '',       label: 'Default' },
  { value: '#ff6b6b', label: 'Red' },
  { value: '#ffa94d', label: 'Orange' },
  { value: '#ffd43b', label: 'Yellow' },
  { value: '#69db7c', label: 'Green' },
  { value: '#4dabf7', label: 'Blue' },
  { value: '#1976D2', label: 'Material Blue' },
  { value: '#da77f2', label: 'Purple' },
  { value: '#f783ac', label: 'Pink' },
];
