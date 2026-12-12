// Command palette (Ctrl+K). Two kinds of entries:
//   commands  registered by core and plugins ({ id, title, section, keys, run })
//   sources   functions plugins register to search their own items
//             (query) => [{ title, subtitle, section, color, run }]

import { h, icon, ICONS, clear } from '../ui/dom.js';
import { displayCombo } from './keys.js';

function score(text, q) {
  if (!q) return 1;
  const t = text.toLowerCase();
  const i = t.indexOf(q);
  if (i === 0) return 3;
  if (i > 0) return 2;
  // loose subsequence match
  let pos = 0;
  for (const ch of q) {
    pos = t.indexOf(ch, pos);
    if (pos < 0) return 0;
    pos += 1;
  }
  return 1;
}

export class Palette {
  constructor() {
    this.commands = new Map();
    this.sources = new Set();
    this.el = null;
    this.items = [];
    this.sel = 0;
  }

  command(cmd) {
    this.commands.set(cmd.id, cmd);
    return () => this.commands.delete(cmd.id);
  }

  source(fn) {
    this.sources.add(fn);
    return () => this.sources.delete(fn);
  }

  run(id) { this.commands.get(id)?.run(); }

  isOpen() { return Boolean(this.el); }

  open(initial = '') {
    if (this.el) { this.input.focus(); this.input.select(); return; }
    this.prevFocus = document.activeElement;
    this.input = h('input.palette-input', {
      type: 'text', placeholder: '手紙ID・名前・言葉で検索、またはコマンド…', spellcheck: 'false', value: initial,
      oninput: () => this.refresh(),
      onkeydown: (e) => this.onKey(e),
    });
    this.list = h('div.palette-list', { role: 'listbox' });
    this.el = h('div.palette-backdrop', { onmousedown: (e) => { if (e.target === this.el) this.close(); } },
      h('div.palette', { role: 'dialog', 'aria-label': 'コマンドパレット' },
        h('div.palette-head', icon(ICONS.search, { size: 18 }), this.input,
          h('kbd', 'Esc')),
        this.list,
        h('div.palette-foot', h('span', h('kbd', '↑'), h('kbd', '↓'), ' 移動'), h('span', h('kbd', '⏎'), ' 開く'),
          h('span.grow'), h('span.muted', '「>」でコマンドだけ'))));
    document.body.append(this.el);
    requestAnimationFrame(() => this.el?.classList.add('open'));
    this.input.focus();
    this.refresh();
  }

  close() {
    if (!this.el) return;
    const el = this.el;
    this.el = null;
    el.classList.remove('open');
    setTimeout(() => el.remove(), 140);
    this.prevFocus?.focus?.();
  }

  refresh() {
    const raw = this.input.value.trim();
    const onlyCommands = raw.startsWith('>');
    const q = (onlyCommands ? raw.slice(1) : raw).trim().toLowerCase();
    const items = [];
    for (const c of this.commands.values()) {
      const s = score(`${c.title} ${c.section || ''} ${c.hint || ''}`, q);
      if (s) items.push({ ...c, subtitle: c.hint, score: s + 0.5, section: c.section || 'コマンド' });
    }
    if (!onlyCommands && q) {
      for (const src of this.sources) {
        try {
          for (const it of src(q) || []) items.push({ score: it.score ?? score(`${it.title} ${it.subtitle || ''}`, q), ...it });
        } catch (e) { console.warn('[palette source]', e); }
      }
    }
    this.items = items.filter((i) => i.score > 0).sort((a, b) => b.score - a.score).slice(0, 60);
    if (!q) this.items.sort((a, b) => (a.section || '').localeCompare(b.section || '') || 0);
    this.sel = 0;
    this.draw();
  }

  draw() {
    clear(this.list);
    if (!this.items.length) {
      this.list.append(h('div.palette-empty', '見つかりません'));
      return;
    }
    let lastSection = null;
    this.items.forEach((it, i) => {
      if (it.section !== lastSection) {
        this.list.append(h('div.palette-section', it.section));
        lastSection = it.section;
      }
      const row = h('div.palette-item', {
        class: i === this.sel ? 'sel' : '', role: 'option',
        onmousemove: () => { if (this.sel !== i) { this.sel = i; this.mark(); } },
        onclick: () => this.choose(i),
      },
      it.color ? h('span.dot', { style: { '--c': it.color } }) : h('span.dot.none'),
      h('span.palette-title', it.title),
      it.subtitle ? h('span.palette-sub', it.subtitle) : null,
      h('span.grow'),
      ...(it.keys ? [].concat(it.keys).slice(0, 1).map((k) => h('kbd', displayCombo(k))) : []));
      this.list.append(row);
    });
  }

  mark() {
    [...this.list.querySelectorAll('.palette-item')].forEach((el, i) => {
      el.classList.toggle('sel', i === this.sel);
      if (i === this.sel) el.scrollIntoView({ block: 'nearest' });
    });
  }

  choose(i) {
    const it = this.items[i];
    if (!it) return;
    this.close();
    setTimeout(() => it.run?.(), 0);
  }

  onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return; }
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
      e.preventDefault(); this.sel = Math.min(this.items.length - 1, this.sel + 1); this.mark();
    } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
      e.preventDefault(); this.sel = Math.max(0, this.sel - 1); this.mark();
    } else if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault(); this.choose(this.sel);
    }
    e.stopPropagation();
  }
}
