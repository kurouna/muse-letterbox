// Shell bootstrap: builds the frame (rail, top bar, stage, status bar),
// creates the shared services and hands them to the plugin host.

import { h, icon, ICONS, clear } from './ui/dom.js';
import * as ui from './ui/index.js';
import { setPeople } from './ui/identity.js';
import { installTooltips, tip } from './ui/tooltip.js';
import { Bus } from './core/bus.js';
import { Store } from './core/store.js';
import { Router } from './core/router.js';
import { Keys, displayCombo } from './core/keys.js';
import { Palette } from './core/palette.js';
import { toast } from './core/toast.js';
import { Host } from './core/host.js';
import { still } from './core/still.js';

const bridge = window.lb;

// ---------- theme
const THEME_KEY = 'lb.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
function effectiveTheme(mode) { return mode === 'system' ? (media.matches ? 'dark' : 'light') : mode; }
function applyTheme(mode) {
  localStorage.setItem(THEME_KEY, mode);
  document.documentElement.dataset.theme = effectiveTheme(mode);
  document.documentElement.dataset.themeMode = mode;
  bridge.setTheme(mode).catch(() => {});
}
applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
media.addEventListener('change', () => applyTheme(localStorage.getItem(THEME_KEY) || 'dark'));
function cycleTheme() {
  const order = ['dark', 'light', 'system'];
  const cur = localStorage.getItem(THEME_KEY) || 'dark';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  applyTheme(next);
  toast(`テーマ: ${{ dark: 'ダーク', light: 'ライト', system: 'システムに合わせる' }[next]}`, { timeout: 1600 });
}

// ---------- frame
const rail = h('nav.rail-items');
const titleEl = h('h1.top-title');
const subtitleEl = h('span.top-sub');
const topSlot = h('div.slot.slot-topbar');
const statusLeft = h('div.slot.slot-status-left');
const statusRight = h('div.slot.slot-status-right');
const stage = h('main.stage');

const bus = new Bus();
const store = new Store(bridge, bus);
const router = new Router(bus);
const keys = new Keys();
const palette = new Palette();

const searchBtn = h('button.search-trigger', { type: 'button', onclick: () => palette.open() },
  icon(ICONS.search, { size: 16 }), h('span', '検索・コマンド'), h('span.grow'), h('kbd', displayCombo('Mod+K')));

// The brand mark is not a button (概要 is the first rail item). Its lamp
// lights while letters from the last update are marked new.
const logoEl = h('div.rail-logo', logo());
let repoRoot = '';

const shell = h('div.shell',
  h('aside.rail',
    logoEl,
    rail,
    h('div.rail-foot',
      h('button.rail-btn.small', { type: 'button', title: 'テーマ切替 (Ctrl+Shift+L)', onclick: cycleTheme }, icon(ICONS.moon, { size: 19 })),
      h('button.rail-btn.small', { type: 'button', title: 'キー操作 (?)', onclick: () => toggleHelp() }, icon(ICONS.help, { size: 19 })))),
  h('div.frame',
    h('header.topbar', h('div.top-crumbs', titleEl, subtitleEl), searchBtn, topSlot),
    stage,
    h('footer.statusbar', statusLeft, h('span.grow'), statusRight)));
document.body.append(shell);
requestAnimationFrame(() => document.body.classList.add('ready'));
stage.append(ui.loading('手紙を読み込んでいます…'));

function logo() {
  return ui.svg('svg', { viewBox: '0 0 32 32', width: 30, height: 30, class: 'logo' },
    ui.svg('rect', { x: 3, y: 8, width: 26, height: 18, rx: 4, class: 'logo-box' }),
    ui.svg('path', { d: 'M4.5 10.5L16 18.5l11.5-8', class: 'logo-flap' }),
    ui.svg('circle', { cx: 25, cy: 7, r: 3.2, class: 'logo-lamp' }));
}

// ---------- slots
function addSlot(name, el, { order = 50 } = {}) {
  const target = { topbar: topSlot, 'status-left': statusLeft, 'status-right': statusRight }[name];
  if (!target) throw new Error(`unknown slot ${name}`);
  el.dataset.order = String(order);
  const after = [...target.children].find((c) => Number(c.dataset.order) > order);
  target.insertBefore(el, after || null);
  return () => el.remove();
}

// ---------- fresh letters (arrived with the last pull)
const fresh = new Set();
installTooltips();
bridge.info().then((i) => { repoRoot = i?.repoRoot || ''; }).catch(() => {});
tip(logoEl, () => ({
  title: 'muse-letterbox 観察デッキ',
  rows: [repoRoot ? ['リポジトリ', repoRoot] : null],
  note: fresh.size ? `ランプ点灯: 最後の更新で届いた新しい手紙 ${fresh.size} 通` : 'ランプは、更新で新しい手紙が届くと灯ります',
}));
bus.on('fresh:changed', () => logoEl.classList.toggle('lit', fresh.size > 0));

// ---------- the app API
let host = null;
const app = {
  bus, store, router, keys, palette, toast, ui,
  fresh,
  data: {
    get: (k) => store.get(k),
    peek: (k) => store.peek(k),
    watch: (k, fn) => store.watch(k, fn),
  },
  go: (route, path, query) => router.go(route, path, query),
  href: (route, path, query) => router.href(route, path, query),
  slots: { add: addSlot },
  command: (cmd) => palette.command(cmd),
  git: {
    status: () => bridge.gitStatus(),
    fetch: () => bridge.gitFetch(),
    /** Resolves once the data the pull changed has been read again (views redrawn). */
    pull: async () => {
      const r = await bridge.gitPull();
      if (r?.keys?.length) await store.changed({ keys: r.keys, reason: 'pull', files: r.paths || [] });
      return r;
    },
  },
  reload: () => bridge.reload(),
  /** Redraw without entrance animations (for updates the user did not start). */
  still,
  openExternal: (url) => bridge.openExternal(url),
  reveal: (path) => bridge.reveal(path),
  info: () => bridge.info(),
  plugins: [],
  dataKeys: [],
  /** Whether some plugin provides this data key (plugins can be removed). */
  hasData: (k) => app.dataKeys.includes(k),
  /** Whether a view with this route is installed (plugins can be removed). */
  hasRoute: (r) => host.views().some((p) => p.manifest.route === r),
  /** The per-plugin view of the API (adds its own badge setter). */
  forPlugin(manifest) {
    return Object.assign(Object.create(app), {
      manifest,
      setBadge: (v) => host?.setBadge(manifest.id, v),
    });
  },
};

// Markdown links inside the repository go to the plugin that shows that folder.
app.openRepoLink = (href, base = '') => {
  const clean = href.split('#')[0];
  const joined = clean.startsWith('/') ? clean.slice(1) : `${base ? `${base.replace(/[^/]*$/, '')}` : ''}${clean}`;
  const parts = [];
  for (const seg of joined.split('/')) {
    if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg);
  }
  const path = parts.join('/');
  bus.emit('repo:link', { path });
  const handled = host.plugins.find((p) => p.module?.handlesPath?.(path));
  if (handled) handled.module.openPath(app.forPlugin(handled.manifest), path);
  else toast('このファイルはビューアでは開けません', { detail: path, kind: 'warn' });
};

// ---------- help overlay
let helpEl = null;
function toggleHelp() {
  if (helpEl) { helpEl.remove(); helpEl = null; return; }
  const groups = keys.list();
  helpEl = h('div.overlay', { onmousedown: (e) => { if (e.target === helpEl) toggleHelp(); } },
    h('div.help',
      h('div.help-head', h('h2', 'キー操作'), h('button.icon-btn', { type: 'button', onclick: toggleHelp, 'aria-label': '閉じる' }, icon(ICONS.close, { size: 18 }))),
      h('div.help-grid', [...groups.entries()].map(([group, items]) => h('section',
        h('h3', group),
        [...items.entries()].map(([desc, combos]) => h('div.help-row',
          h('span', desc), h('span.grow'), combos.map((c) => h('kbd', displayCombo(c))))))))));
  document.body.append(helpEl);
}

// ---------- global keys & commands
const G = '全体';
keys.setModal(() => palette.isOpen() || Boolean(helpEl));
keys.bind('Mod+K', () => (palette.isOpen() ? palette.close() : palette.open()), { desc: 'コマンドパレット', group: G, allowInInput: true, inModal: true });
keys.bind('/', () => { const f = stage.querySelector('.search-input'); if (f) { f.focus(); f.select(); } else palette.open(); }, { desc: '絞り込み欄へ', group: G });
keys.bind('?', () => { if (palette.isOpen()) return false; toggleHelp(); return true; }, { desc: 'キー操作の一覧', group: G, inModal: true });
keys.bind('Escape', (e) => {
  if (palette.isOpen()) { palette.close(); return true; }
  if (helpEl) { toggleHelp(); return true; }
  // Text fields handle Escape themselves (clear, then blur; close a popover).
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return false;
  if (document.activeElement && document.activeElement !== document.body) { document.activeElement.blur(); return true; }
  return false;
}, { desc: '閉じる・フォーカス解除', group: G, allowInInput: true, inModal: true });
keys.bind('Mod+Shift+L', cycleTheme, { desc: 'テーマ切替', group: G });
keys.bind(['Alt+ArrowLeft', 'Mod+['], () => history.back(), { desc: '戻る', group: G });
keys.bind(['Alt+ArrowRight', 'Mod+]'], () => history.forward(), { desc: '進む', group: G });
keys.bind(['Shift+F5', 'Mod+Shift+R'], async () => {
  await bridge.reload();
  toast('ディスクから読み直しました', { kind: 'ok', timeout: 1800 });
}, { desc: 'ディスクから読み直す（pull なし）', group: G });

palette.command({ id: 'core.theme', title: 'テーマを切り替える', section: '表示', keys: 'Mod+Shift+L', run: cycleTheme });
palette.command({ id: 'core.help', title: 'キー操作の一覧', section: '表示', keys: '?', run: toggleHelp });
palette.command({
  id: 'core.reload', title: 'ディスクから読み直す', section: 'データ', keys: 'Shift+F5',
  run: async () => { await bridge.reload(); toast('読み直しました', { kind: 'ok', timeout: 1600 }); },
});
palette.command({ id: 'core.devtools', title: '開発者ツール（F12）', section: '表示', hint: 'F12 キーで開閉', run: () => toast('F12 で開閉できます') });

// ---------- identity follows NAMES.md
store.watch(['names', 'letters'], ({ letters }) => setPeople(letters.people));

// ---------- start
(async () => {
  try {
    const { plugins, errors, dataKeys } = await bridge.plugins();
    app.plugins = plugins;
    app.dataKeys = dataKeys;
    host = new Host(app, { rail, stage, title: titleEl, subtitle: subtitleEl });
    await host.load(plugins);
    errors.forEach((e) => toast(`プラグイン ${e.plugin} を読み込めません`, { kind: 'error', detail: e.message, timeout: 8000 }));

    host.views().slice(0, 9).forEach((p, i) => {
      const go = () => router.go(p.manifest.route);
      keys.bind([`Mod+${i + 1}`, `${i + 1}`], go, { desc: `${p.manifest.title}へ`, group: '画面' });
      palette.command({ id: `go.${p.manifest.id}`, title: `${p.manifest.title}を開く`, section: '画面', keys: `Mod+${i + 1}`, run: go });
    });
    host.views().slice(9).forEach((p) => {
      palette.command({ id: `go.${p.manifest.id}`, title: `${p.manifest.title}を開く`, section: '画面', run: () => router.go(p.manifest.route) });
    });

    // Wait for the first data before the first paint of a view, so identities are ready.
    await store.get('letters').then((l) => setPeople(l.people)).catch(() => {});
    router.onChange((r) => host.show(r));
    const r = router.current();
    if (!r.route) router.go(host.views()[0]?.manifest.route || '', [], {}, { replace: true });
    else host.show(r);
  } catch (e) {
    clear(stage).append(ui.errorPanel('起動に失敗しました', e));
  }
})();
