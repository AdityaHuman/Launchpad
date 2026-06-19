// src/components/search.js — Fuzzy search component
'use strict';

export class SearchBar {
  constructor({ input, wrap, onSearch, onClear, onArrowDown }) {
    this.input = input;
    this.wrap = wrap;
    this.onSearch = onSearch;
    this.onClear = onClear;
    this.onArrowDown = onArrowDown;
    this._visible = false;

    this.input.addEventListener('input', () => {
      this.onSearch(this.input.value);
    });
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Escape') this.hide();
      if (e.key === 'ArrowDown' && this.onArrowDown) {
        e.preventDefault();
        this.onArrowDown();
      }
    });
  }

  get query() {
    return this.input.value.trim();
  }

  show() {
    this._visible = true;
    this.wrap.classList.remove('hidden');
    this.input.focus();
  }

  hide() {
    this._visible = false;
    this.wrap.classList.add('hidden');
    this.input.value = '';
    if (this.onClear) this.onClear();
  }

  toggle() {
    if (this._visible) this.hide();
    else this.show();
  }

  get visible() {
    return this._visible;
  }
}
