// Data store: caches each data key served by the main process and notifies
// subscribers when the key changes (pull, reload, file watcher).

import { still } from './still.js';

export class Store {
  constructor(bridge, bus) {
    this.bridge = bridge;
    this.bus = bus;
    this.cache = new Map();   // key -> Promise
    this.values = new Map();  // key -> resolved value
    this.subs = new Map();    // key -> Set(fn)
    this.sigs = new Map();    // key -> JSON of the last value, to tell a real change
    bridge.onChanged((payload) => this.changed(payload));
  }

  get(key) {
    if (!this.cache.has(key)) {
      const p = this.bridge.data(key).then((v) => {
        this.values.set(key, v);
        this.sigs.set(key, signature(v));
        return v;
      });
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
    }
    return this.cache.get(key);
  }

  peek(key) { return this.values.get(key); }

  /** Call fn(values) now and whenever any of `keys` changes. Returns an unsubscribe. */
  watch(keys, fn, onError = console.error) {
    const list = Array.isArray(keys) ? keys : [keys];
    let alive = true;
    const run = () => Promise.all(list.map((k) => this.get(k)))
      .then((vals) => { if (alive) fn(Object.fromEntries(list.map((k, i) => [k, vals[i]]))); })
      .catch((e) => { if (alive) onError(e); });
    for (const k of list) {
      if (!this.subs.has(k)) this.subs.set(k, new Set());
      this.subs.get(k).add(run);
    }
    run();
    return () => {
      alive = false;
      for (const k of list) this.subs.get(k)?.delete(run);
    };
  }

  /**
   * The main process says these keys may have changed. Fetch the ones in use
   * again and notify only the subscribers whose data really differs: a pull
   * or a file event that leaves a key's content as it was redraws nothing.
   * data:changed carries the keys that really changed.
   */
  async changed({ keys = [], reason, files = [] } = {}) {
    const before = new Map(keys.map((k) => [k, this.sigs.get(k)]));
    for (const k of keys) this.cache.delete(k);
    const used = keys.filter((k) => this.subs.get(k)?.size || this.values.has(k));
    for (const k of keys) if (!used.includes(k)) { this.values.delete(k); this.sigs.delete(k); }
    const real = [];
    await Promise.all(used.map((k) => this.get(k).then(
      () => { if (this.sigs.get(k) !== before.get(k)) real.push(k); },
      () => real.push(k), // let the subscriber show the error
    )));
    const runs = new Set();
    for (const k of real) for (const fn of this.subs.get(k) || []) runs.add(fn);
    this.bus.emit('data:changed', { keys: real, invalidated: keys, reason, files });
    // redraws caused by data, not by the user: no entrance animations
    if (runs.size) await still(() => Promise.all([...runs].map((fn) => fn())));
  }
}

// Same content, same signature. Fields that only say when the data was read
// (loadedAt) are left out, so a reload of unchanged data is not a change.
function signature(value) {
  try {
    return JSON.stringify(value, (k, v) => (k === 'loadedAt' ? undefined : v));
  } catch {
    return Symbol('unserializable'); // never equal: treat as changed
  }
}
