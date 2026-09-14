// content.js — Launchpad content script
// Scrapes page metadata (og:title, og:image, link[rel="icon"])
// and responds to messages from the popup's quick-add sheet.
'use strict';

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== 'LP_GET_META') return;

  const getMeta = name =>
    document.querySelector(`meta[property="${name}"]`)?.content ||
    document.querySelector(`meta[name="${name}"]`)?.content || '';

  // Best icon: apple-touch, then largest link[rel~=icon], then og:image
  function getBestIcon() {
    const apple = document.querySelector('link[rel="apple-touch-icon"]')?.href;
    if (apple) return apple;

    const icons = [...document.querySelectorAll('link[rel~="icon"]')]
      .map(el => ({ href: el.href, size: parseInt(el.sizes?.value) || 0 }))
      .sort((a, b) => b.size - a.size);
    if (icons.length) return icons[0].href;

    return getMeta('og:image') || '';
  }

  sendResponse({
    title:   getMeta('og:title')       || document.title || '',
    desc:    getMeta('og:description') || getMeta('description') || '',
    icon:    getBestIcon(),
    url:     location.href,
    canonical: document.querySelector('link[rel="canonical"]')?.href || location.href,
  });

  return true; // async
});
