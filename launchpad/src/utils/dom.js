// src/utils/dom.js — DOM helpers
'use strict';

export function $(sel, root = document) {
  return root.querySelector(sel);
}

export function $$(sel, root = document) {
  return [...root.querySelectorAll(sel)];
}

export function el(tag, cls, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'textContent') e.textContent = v;
      else e.setAttribute(k, v);
    }
  }
  return e;
}

export function svgEl(tag, attrs, children) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  }
  if (children) {
    if (Array.isArray(children)) children.forEach(c => e.appendChild(c));
    else e.appendChild(children);
  }
  return e;
}

export function iconBtn(svgNode, title, extra = '') {
  const b = el('button', 'icon-btn' + (extra ? ' ' + extra : ''));
  b.title = title;
  b.appendChild(svgNode);
  return b;
}
