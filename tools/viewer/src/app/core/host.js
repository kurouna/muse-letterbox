// Plugin host: loads every plugin the main process discovered, gives each
// the same `app` API, mounts the one the route points to, and disposes
// whatever a view registered when it leaves the screen.
//
// Plugin module (view.js):
//   export default {
//     activate(app) {}          // optional, once at startup: commands, palette sources, slots, badges
//     mount(ctx) { return { route(params) {}, unmount() {} } }   // when shown
//   }
// ctx = { app, el, params, signal, keys(combo, fn, opts), watch(keys, fn), onDispose(fn), setSubtitle(text) }

import { h, icon, clear, mount as mountEl } from '../ui/dom.js';
import { errorPanel, loading } from '../ui/components.js';
import { Disposables } from './disposables.js';

export class Host {
  constructor(app, { rail, stage, title, subtitle }) {
    this.app = app;
    this.railEl = rail;
    this.stageEl = stage;
    this.titleEl = title;
    this.subtitleEl = subtitle;
    this.plugins = [];       // { manifest, module, error, button, badge }
    this.current = null;     // { plugin, instance, bag, el }
  }

  async load(manifests) {
    for (const m of manifests) {
      if (m.style) {
        document.head.append(h('link', { rel: 'stylesheet', href: `app://viewer/${m.style}`, dataset: { plugin: m.id } }));
      }
      const p = { manifest: m, module: null, error: null, badge: null };
      if (m.view) {
        try {
          const mod = await import(`app://viewer/${m.view}`);
          p.module = mod.default || mod;
        } catch (e) {
          p.error = e;
          console.error(`[plugin ${m.id}] load failed`, e);
        }
      }
      this.plugins.push(p);
    }
    this.drawRail();
    for (const p of this.plugins) {
      if (!p.module?.activate) continue;
      try {
        await p.module.activate(this.app.forPlugin(p.manifest));
      } catch (e) {
        p.error = e;
        console.error(`[plugin ${p.manifest.id}] activate failed`, e);
      }
    }
  }

  views() {
    return this.plugins.filter((p) => p.manifest.kind !== 'service' && (p.module?.mount || p.error));
  }

  byRoute(route) {
    return this.views().find((p) => p.manifest.route === route);
  }

  drawRail() {
    clear(this.railEl);
    this.views().forEach((p, i) => {
      const m = p.manifest;
      const badge = h('span.rail-badge', { hidden: true });
      const btn = h('a.rail-btn', {
        href: `#/${m.route}`, title: `${m.title}${i < 9 ? `  (Ctrl+${i + 1})` : ''}`,
        'aria-label': m.title, dataset: { route: m.route }, class: p.error ? 'broken' : '',
      }, icon(m.icon || 'M4 4h16v16H4z', { size: 21 }), h('span.rail-label', m.title), badge);
      p.button = btn;
      p.badgeEl = badge;
      this.railEl.append(btn);
    });
  }

  setBadge(id, value) {
    const p = this.plugins.find((x) => x.manifest.id === id);
    if (!p?.badgeEl) return;
    const show = value !== null && value !== undefined && value !== 0 && value !== '';
    p.badgeEl.hidden = !show;
    p.badgeEl.textContent = show ? (typeof value === 'number' && value > 999 ? '999+' : String(value)) : '';
    p.badgeEl.title = show ? String(value) : '';
  }

  async show({ route, path, query }) {
    const target = this.byRoute(route) || this.views()[0];
    if (!target) return;
    const params = { path: route === target.manifest.route ? path : [], query: route === target.manifest.route ? query : {} };
    for (const p of this.views()) p.button?.classList.toggle('active', p === target);
    this.titleEl.textContent = target.manifest.title;

    if (this.current && this.current.plugin === target && this.current.instance?.route) {
      try { this.current.instance.route(params); } catch (e) { console.error(e); }
      this.app.bus.emit('route:changed', { plugin: target.manifest.id, params });
      return;
    }
    this.unmountCurrent();
    this.subtitleEl.textContent = '';
    const el = h('section.view', { dataset: { plugin: target.manifest.id } });
    mountEl(this.stageEl, el);
    if (target.error || !target.module?.mount) {
      el.append(errorPanel(`プラグイン「${target.manifest.title}」を読み込めませんでした`, target.error));
      return;
    }
    const bag = new Disposables();
    const ctx = {
      app: this.app.forPlugin(target.manifest),
      el,
      params,
      signal: bag.signal,
      onDispose: (fn) => bag.add(fn),
      listen: (t, type, fn, opts) => bag.listen(t, type, fn, opts),
      keys: (combo, fn, opts = {}) => bag.add(this.app.keys.bind(combo, fn, { group: target.manifest.title, ...opts, scope: target.manifest.id })),
      watch: (keys, fn) => bag.add(this.app.store.watch(keys, fn, (e) => mountEl(el, errorPanel('データを読み込めませんでした', e)))),
      setSubtitle: (text) => { this.subtitleEl.textContent = text || ''; },
    };
    this.current = { plugin: target, instance: null, bag, el };
    el.append(loading());
    try {
      const instance = await target.module.mount(ctx);
      if (this.current?.bag !== bag) { instance?.unmount?.(); return; }
      this.current.instance = instance || null;
      el.querySelector(':scope > .loading')?.remove();
    } catch (e) {
      console.error(`[plugin ${target.manifest.id}] mount failed`, e);
      mountEl(el, errorPanel(`「${target.manifest.title}」の表示中にエラーが起きました`, e));
    }
    this.app.bus.emit('route:changed', { plugin: target.manifest.id, params });
  }

  unmountCurrent() {
    if (!this.current) return;
    const { instance, bag } = this.current;
    try { instance?.unmount?.(); } catch (e) { console.warn(e); }
    bag.dispose();
    this.current = null;
  }
}
