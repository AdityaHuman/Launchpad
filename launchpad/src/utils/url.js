// src/utils/url.js — URL helpers
'use strict';

export function getOrigin(url) {
  try { return new URL(url).origin; }
  catch { try { return new URL('https://' + url).origin; } catch { return null; } }
}

export function getHostname(url) {
  try { return new URL(url).hostname; }
  catch { try { return new URL('https://' + url).hostname; } catch { return null; } }
}

export function normaliseUrl(url) {
  try {
    const u = new URL(url);
    return (u.origin + u.pathname).replace(/\/$/, '').toLowerCase();
  } catch {
    return url.toLowerCase().replace(/\/$/, '');
  }
}

export function ensureProtocol(url) {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return 'https://' + url;
}

export function truncateUrl(url, max = 40) {
  if (url.length <= max) return url;
  return url.slice(0, max - 1) + '\u2026';
}
