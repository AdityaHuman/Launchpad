// background.js — Launchpad Service Worker v4
'use strict';

/* ── Lifecycle ─────────────────────────────────────────── */
chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
});
chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
});

/* ── Keep-alive (minimal) ──────────────────────────────── */
chrome.runtime.onConnect.addListener(port => {
  if (port.name === 'lp-popup') {
    port.onDisconnect.addListener(() => {});
  }
});
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'PING') { sendResponse({ alive: true }); return false; }
});

/* ── Context menus ─────────────────────────────────────── */
function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'lp-add-selection',
      title: 'Add "%s" to Launchpad',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'lp-add-link',
      title: 'Add link to Launchpad',
      contexts: ['link'],
    });
    chrome.contextMenus.create({
      id: 'lp-add-page',
      title: 'Add this page to Launchpad',
      contexts: ['page'],
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let url = '';
  let name = '';

  // Fallback: query active tab if param is incomplete
  if (!tab?.url) {
    try { [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch {}
  }

  if (info.menuItemId === 'lp-add-link') {
    url  = info.linkUrl || '';
    name = info.linkText || '';
    if (!name && url) { try { name = new URL(url).hostname; } catch {} }
  } else if (info.menuItemId === 'lp-add-selection') {
    const sel = info.selectionText.trim();
    url  = /^https?:\/\//i.test(sel) ? sel : `https://www.google.com/search?q=${encodeURIComponent(sel)}`;
    name = sel.slice(0, 50);
  } else if (info.menuItemId === 'lp-add-page') {
    url  = tab?.url || '';
    name = tab?.title || '';
    if (!name && url) { try { name = new URL(url).hostname; } catch {} }
  }

  if (!url) return;

  await chrome.storage.local.set({
    pendingAdd: { url, name, favIconUrl: tab?.favIconUrl || null }
  });

  try { await chrome.action.openPopup(); } catch {}
});
