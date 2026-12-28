// Small JSON stores (settings, writing statistics) with atomic, coalesced writes.

import fs from 'node:fs/promises';
import { atomicWrite, readNow } from './files.js';

export class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.data = structuredClone(defaults);
    try {
      const raw = JSON.parse(readNow(file).toString('utf8'));
      if (raw && typeof raw === 'object') this.data = deepMerge(this.data, sound(raw, defaults));
    } catch (e) {
      if (e.code !== 'ENOENT') {
        // Keep the unreadable file for inspection instead of overwriting it.
        fs.rename(file, file + '.corrupt-' + Date.now()).catch(() => {});
      }
    }
    this.timer = null;
    this.writing = Promise.resolve();
    this.written = null; // the text last written, or being written: the same again is not written twice
  }

  get() { return this.data; }

  set(patch) {
    this.data = deepMerge(this.data, patch);
    this.schedule();
    return this.data;
  }

  replace(data) { this.data = data; this.schedule(); }

  schedule(delay = 400) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), delay);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    const snapshot = JSON.stringify(this.data, null, 1);
    // Quitting flushes twice (window-all-closed, then before-quit, which nothing waits for): the
    // second, unchanged, would be cut off by the exit and leave its temporary file behind.
    if (snapshot === this.written) return this.writing;
    this.written = snapshot; // (from now, not once it is on the disk: a change taken back meanwhile is written too)
    this.writing = this.writing.then(() => atomicWrite(this.file, Buffer.from(snapshot), { verify: (b) => JSON.parse(b.toString('utf8')) })).catch((e) => { if (this.written === snapshot) this.written = null; console.error('store write failed', this.file, e); });
    return this.writing;
  }
}

const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** `raw` as read, without what can't be right: a value of another kind than its default (edited by hand,
 *  or damaged). The default is used instead; one such value must never keep STET from starting. */
function sound(raw, defaults) {
  if (kind(raw) !== 'object') return {};
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => defaults[k] == null || kind(v) === kind(defaults[k]))
    .map(([k, v]) => [k, kind(defaults[k]) === 'object' ? sound(v, defaults[k]) : v]));
}

function deepMerge(a, b) {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const out = { ...(typeof a === 'object' && a && !Array.isArray(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  return out;
}
