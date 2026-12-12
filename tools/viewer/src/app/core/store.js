// Data store: caches each data key served by the main process and notifies
// subscribers when the key changes (pull, reload, file watcher).

export class Store {
  constructor(bridge, bus) {
    this.bridge = bridge;
    this.bus = bus;
    this.cache = new Map();   // key -> Promise
    this.values = new Map();  // key -> resolved value
    this.subs = new Map();    // key -> Set(fn)
    bridge.onChanged((payload) => this.changed(payload));
  }

  get(key) {
    if (!this.cache.has(key)) {
      const p = this.bridge.data(key).then((v) => { this.values.set(key, v); return v; });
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

  changed({ keys = [], reason, files = [] } = {}) {
    const runs = new Set();
    for (const k of keys) {
      this.cache.delete(k);
      for (const fn of this.subs.get(k) || []) runs.add(fn);
    }
    this.bus.emit('data:changed', { keys, reason, files });
    for (const fn of runs) fn();
  }
}
