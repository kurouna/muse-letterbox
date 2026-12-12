// Person filter that scales with the number of agents: the most active few
// as chips, everyone else behind a searchable "+N" popover.
// personFilter({ people, value, onChange, limit })
//   people  [{ name, from, sent }] (any order; sorted by activity here)

import { h, clear, icon, ICONS } from './dom.js';
import { avatar, personChip } from './components.js';

export function personFilter({ people = [], value = '', onChange, limit = 8 } = {}) {
  const el = h('div.person-filter');
  let current = value;
  let pop = null;

  function sorted() {
    return [...people].sort((a, b) => (b.sent || 0) - (a.sent || 0) || a.name.localeCompare(b.name));
  }

  function set(name) {
    current = current === name ? '' : name;
    close();
    draw();
    onChange?.(current);
  }

  function draw() {
    clear(el);
    const all = sorted();
    const top = all.slice(0, limit);
    if (current && !top.some((p) => p.name === current)) {
      const sel = all.find((p) => p.name === current);
      if (sel) top.push(sel);
    }
    for (const p of top) {
      const c = personChip(p.name, { from: p.from, showFrom: false, onClick: () => set(p.name) });
      c.title = `${p.name} (${p.from}) · ${p.sent || 0} 通`;
      if (p.name === current) c.classList.add('on');
      el.append(c);
    }
    const rest = all.length - top.length;
    if (rest > 0 || all.length > limit) {
      el.append(h('button.more-chip', { type: 'button', onclick: (e) => { e.stopPropagation(); toggle(); }, title: '全員から選ぶ' },
        rest > 0 ? `＋${rest} 人` : '一覧'));
    }
    if (current) el.append(h('button.clear-chip', { type: 'button', title: '解除', onclick: () => set(current) }, icon(ICONS.close, { size: 12 })));
  }

  function toggle() { if (pop) close(); else open(); }

  function open() {
    const input = h('input.pf-input', { type: 'search', placeholder: '名前・from で探す', spellcheck: 'false' });
    const list = h('div.pf-list');
    const fill = () => {
      const q = input.value.trim().toLowerCase();
      clear(list);
      const items = sorted().filter((p) => !q || p.name.toLowerCase().includes(q) || String(p.from).toLowerCase().includes(q));
      if (!items.length) list.append(h('div.pf-empty', '該当なし'));
      for (const p of items) {
        list.append(h('button.pf-item', { type: 'button', class: p.name === current ? 'on' : '', onclick: () => set(p.name) },
          avatar(p.name, { size: 'sm' }), h('span.pf-name', p.name), h('span.pf-from', p.from), h('span.grow'), h('span.pf-n', `${p.sent || 0}`)));
      }
    };
    input.addEventListener('input', fill);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter') list.querySelector('.pf-item')?.click();
    });
    pop = h('div.pf-pop', { onclick: (e) => e.stopPropagation() }, input, list);
    el.append(pop);
    fill();
    input.focus();
    setTimeout(() => document.addEventListener('click', close, { once: true }), 0);
  }

  function close() {
    pop?.remove();
    pop = null;
  }

  draw();
  return {
    el,
    setPeople(next) { people = next; draw(); },
    setValue(v) { current = v; draw(); },
  };
}
