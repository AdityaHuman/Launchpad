// src/core/favicon.js — Robust favicon resolution with caching, retry, and fallback
'use strict';

import { getFavCache, setFavCache, clearStaleFavCache } from './storage.js';
import { getOrigin, getHostname } from '../utils/url.js';

const memCache = new Map();
const brokenUrls = new Set();
const pending = new Map();

let tabFavMap = {};

export function setTabFavMap(map) {
  tabFavMap = map || {};
}

export function updateTabFav(hostname, url) {
  if (hostname && url && !tabFavMap[hostname]) {
    tabFavMap[hostname] = url;
  }
}

function getFavSources(url) {
  const origin = getOrigin(url);
  if (!origin) return [];
  const hostname = getHostname(url);

  const sources = [
    tabFavMap[hostname] || null,
    memCache.get(hostname) || null,
    `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(origin)}&size=32`,
    `https://icons.duckduckgo.com/ip3/${hostname}.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(origin)}&sz=32`,
  ].filter(Boolean);

  return [...new Set(sources)];
}

function validateFav(url) {
  return new Promise(resolve => {
    if (brokenUrls.has(url)) return resolve(false);
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth >= 4 && img.naturalHeight >= 4);
    img.onerror = () => { brokenUrls.add(url); resolve(false); };
    img.src = url;
    setTimeout(() => { brokenUrls.add(url); resolve(false); }, 5000);
  });
}

export async function resolveFavicon(url) {
  const hostname = getHostname(url);
  if (!hostname) return null;

  if (pending.has(hostname)) return pending.get(hostname);

  const promise = _resolveFavicon(url, hostname);
  pending.set(hostname, promise);
  const result = await promise;
  pending.delete(hostname);
  return result;
}

async function _resolveFavicon(url, hostname) {
  if (memCache.has(hostname)) {
    const cached = memCache.get(hostname);
    if (!brokenUrls.has(cached)) return cached;
    memCache.delete(hostname);
  }

  const dbCached = await getFavCache(hostname);
  if (dbCached && !brokenUrls.has(dbCached)) {
    memCache.set(hostname, dbCached);
    return dbCached;
  }

  const sources = getFavSources(url);
  for (const src of sources) {
    if (brokenUrls.has(src)) continue;
    const valid = await validateFav(src);
    if (valid) {
      memCache.set(hostname, src);
      if (!src.startsWith('data:')) {
        await setFavCache(hostname, src);
      }
      return src;
    }
  }

  return null;
}

export async function buildIconElement(sc, size = 28) {
  if (sc.iconUrl && !brokenUrls.has(sc.iconUrl)) {
    return makeImg(sc.iconUrl, sc.name, size);
  }

  const resolved = await resolveFavicon(sc.url);
  if (resolved) {
    return makeImg(resolved, sc.name, size);
  }

  return makeFallback(sc.name, size);
}

export function buildIconElementSync(sc, size = 28, customIcons = {}) {
  if (sc.iconUrl) return makeImg(sc.iconUrl, sc.name, size);
  if (customIcons[sc.id]) return makeImg(customIcons[sc.id], sc.name, size);

  const hostname = getHostname(sc.url);
  const cached = hostname ? memCache.get(hostname) : null;
  if (cached && !brokenUrls.has(cached)) {
    return makeImg(cached, sc.name, size);
  }

  const placeholder = makeFallback(sc.name, size);
  placeholder.dataset.pendingFav = '1';
  placeholder.dataset.url = sc.url;
  return placeholder;
}

export async function resolvePlaceholders(container, size = 28) {
  const pending = container.querySelectorAll('[data-pending-fav]');
  for (const el of pending) {
    const url = el.dataset.url;
    if (!url) continue;
    const resolved = await resolveFavicon(url);
    if (resolved) {
      const img = makeImg(resolved, '', size);
      el.replaceWith(img);
    }
  }
}

function makeImg(src, name, size) {
  const img = document.createElement('img');
  img.className = 'tile-icon';
  img.width = size;
  img.height = size;
  img.alt = '';
  img.loading = 'lazy';
  img.src = src;
  img.onerror = () => {
    if (src && !src.startsWith('data:')) brokenUrls.add(src);
    img.replaceWith(makeFallback(name, size));
  };
  return img;
}

export function makeFallback(name, size = 28) {
  const d = document.createElement('div');
  d.className = 'tile-icon-fb';
  d.style.width = d.style.height = size + 'px';
  d.textContent = (name || '?')[0].toUpperCase();
  return d;
}

export async function refreshFavicon(url) {
  const hostname = getHostname(url);
  if (!hostname) return null;
  memCache.delete(hostname);
  brokenUrls.delete(getFavSources(url)[0]);
  return resolveFavicon(url);
}

export async function clearAllFavCaches() {
  memCache.clear();
  brokenUrls.clear();
  await clearStaleFavCache();
}

export function detectBrokenFavicons(container) {
  const imgs = container.querySelectorAll('img.tile-icon');
  const broken = [];
  for (const img of imgs) {
    if (img.naturalWidth < 4 || img.naturalHeight < 4 || !img.complete) {
      broken.push(img);
    }
  }
  return broken;
}
