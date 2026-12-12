// Everything a plugin registers is a disposable. The host disposes a mount's
// bag when the view unmounts, so one careless plugin cannot leak listeners,
// key bindings or subscriptions into the others.

export class Disposables {
  constructor() {
    this.items = [];
    this.controller = new AbortController();
  }

  get signal() { return this.controller.signal; }

  add(fn) {
    if (typeof fn === 'function') this.items.push(fn);
    return fn;
  }

  /** addEventListener that is removed on dispose. */
  listen(target, type, handler, options = {}) {
    target.addEventListener(type, handler, { ...options, signal: this.controller.signal });
  }

  interval(fn, ms) {
    const id = setInterval(fn, ms);
    this.add(() => clearInterval(id));
    return id;
  }

  dispose() {
    this.controller.abort();
    for (const fn of this.items.splice(0).reverse()) {
      try { fn(); } catch (e) { console.warn('[dispose]', e); }
    }
  }
}
