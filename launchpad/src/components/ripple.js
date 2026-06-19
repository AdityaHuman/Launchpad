// src/components/ripple.js — Material 3 ripple effect
'use strict';

export function doRipple(el, e) {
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
