// src/state/store.js — Centralized reactive state store
'use strict';

/**
 * WHY A STATE STORE:
 *
 * Raw global variables (let shortcuts = []) are dangerous because:
 * - Any function can mutate them without re-rendering
 * - No way to track what changed or when
 * - Stale closures capture old references
 * - Impossible to debug "why did the UI show wrong data?"
 *
 * A store provides:
 * - Single source of truth for all state
 * - subscribe() to react to changes (re-render)
 * - getState() for a snapshot (no stale refs)
 * - setState() to update + notify subscribers
 * - No direct mutation — always go through setState()
 */
export class Store {
  constructor(initialState) {
    this._state = { ...initialState };
    this._listeners = new Set();
  }

  // Get current state snapshot (copy, not reference)
  getState() {
    return { ...this._state };
  }

  // Update state and notify all subscribers
  setState(partial) {
    const prev = this._state;
    this._state = { ...this._state, ...partial };

    // Only notify if something actually changed
    const changed = Object.keys(partial).some(k => prev[k] !== partial[k]);
    if (changed) {
      this._listeners.forEach(fn => {
        try { fn(this._state, prev); } catch (e) { console.error('Store listener error:', e); }
      });
    }
  }

  // Subscribe to state changes. Returns unsubscribe function.
  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  // Get a specific key
  get(key) {
    return this._state[key];
  }

  // Set a specific key
  set(key, value) {
    this.setState({ [key]: value });
  }
}
