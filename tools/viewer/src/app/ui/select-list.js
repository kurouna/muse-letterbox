// A keyboard-navigable list for the left pane of master/detail views.
// selectList({ items, key, render, onSelect, selected, keys, emptyText })
//   items    array of anything
//   key      item -> stable string key
//   render   item -> Node (row content)
//   keys     the view's scoped key binder (ctx.keys) for j/k/g/G
// Returns { el, setItems(items, selectedKey), select(key), selectedKey(), move(delta) }

import { h, clear } from './dom.js';
import { empty } from './components.js';
import { isStill } from '../core/still.js';

const CHUNK = 160;

export function selectList({ items = [], key, render, onSelect, selected = null, keys, emptyText = '該当なし', group } = {}) {
  const el = h('div.select-list', { role: 'listbox', tabindex: '0' });
  let list = items;
  let sel = selected;
  let rendered = 0;
  const rows = new Map();

  function rowFor(item, i) {
    const k = key(item);
    const row = h('div.row', {
      role: 'option', dataset: { key: k }, class: k === sel ? 'sel' : '',
      onclick: () => select(k, true),
    }, render(item, i));
    rows.set(k, row);
    return row;
  }

  let io = null;
  function appendChunk() {
    const end = Math.min(list.length, rendered + CHUNK);
    let lastGroup = rendered > 0 && group ? group(list[rendered - 1]) : null;
    for (let i = rendered; i < end; i += 1) {
      if (group) {
        const g = group(list[i]);
        if (g !== lastGroup) { el.append(h('div.row-group', g)); lastGroup = g; }
      }
      el.append(rowFor(list[i], i));
    }
    rendered = end;
    if (rendered < list.length) {
      const more = h('div.row-more', `さらに ${list.length - rendered} 件…`);
      el.append(more);
      io?.disconnect();
      io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); io = null; more.remove(); appendChunk(); }
      }, { root: el });
      io.observe(more);
    }
  }

  function draw() {
    io?.disconnect();
    io = null;
    clear(el);
    rows.clear();
    rendered = 0;
    if (!list.length) { el.append(empty(emptyText)); return; }
    appendChunk();
    if (sel) ensureRendered(sel);
  }

  function ensureRendered(k) {
    const idx = list.findIndex((it) => key(it) === k);
    while (idx >= rendered && rendered < list.length) {
      io?.disconnect();
      io = null;
      el.querySelector('.row-more')?.remove();
      appendChunk();
    }
    return idx;
  }

  function select(k, user = false) {
    if (k === null || k === undefined) return;
    const idx = ensureRendered(k);
    if (idx < 0) return;
    const same = k === sel;
    rows.get(sel)?.classList.remove('sel');
    sel = k;
    const row = rows.get(k);
    row?.classList.add('sel');
    // a view re-selecting the same row after new data must not pull the list
    // back to it; the user may have scrolled away to read something else
    if (user || !same || !isStill()) row?.scrollIntoView({ block: 'nearest' });
    onSelect?.(list[idx], { user });
  }

  function move(delta) {
    if (!list.length) return;
    const idx = sel ? list.findIndex((it) => key(it) === sel) : -1;
    const next = Math.max(0, Math.min(list.length - 1, (idx < 0 ? (delta > 0 ? -1 : list.length) : idx) + delta));
    select(key(list[next]), true);
  }

  if (keys) {
    keys(['j', 'ArrowDown'], () => move(1), { desc: '次へ', group: '一覧' });
    keys(['k', 'ArrowUp'], () => move(-1), { desc: '前へ', group: '一覧' });
    keys('g', () => list.length && select(key(list[0]), true), { desc: '先頭へ', group: '一覧' });
    keys('G', () => list.length && select(key(list[list.length - 1]), true), { desc: '末尾へ', group: '一覧' });
    keys('PageDown', () => move(10), { desc: '10件進む', group: '一覧' });
    keys('PageUp', () => move(-10), { desc: '10件戻る', group: '一覧' });
  }

  // When new data rebuilds the list (core/still.js), keep the row at the top
  // of the viewport where it was: a letter arriving above it must not move it.
  // A rebuild by the user (typing a filter) scrolls to the selection as before.
  function anchor() {
    if (!el.isConnected || el.scrollTop <= 0) return null;
    const top = el.getBoundingClientRect().top;
    for (const [k, row] of rows) {
      const r = row.getBoundingClientRect();
      if (r.bottom > top) return { k, offset: r.top - top };
    }
    return null;
  }

  let settle = 0;
  function restore(a) {
    cancelAnimationFrame(settle);
    if (!a || ensureRendered(a.k) < 0) return;
    const fix = () => {
      const row = rows.get(a.k);
      if (!row?.isConnected) return false;
      const drift = row.getBoundingClientRect().top - el.getBoundingClientRect().top - a.offset;
      if (Math.abs(drift) > 0.5) el.scrollTop += drift;
      return true;
    };
    if (!fix()) return;
    // Rows off screen start at an estimated height (content-visibility) and
    // take their real one over the next frames; follow the anchor until then,
    // unless the user scrolls meanwhile.
    let expected = el.scrollTop;
    const until = performance.now() + 700;
    const step = () => {
      if (Math.abs(el.scrollTop - expected) > 1 || !fix()) return;
      expected = el.scrollTop;
      if (performance.now() < until) settle = requestAnimationFrame(step);
    };
    settle = requestAnimationFrame(step);
  }

  draw();
  return {
    el,
    setItems(next, selectedKey = sel) {
      const a = isStill() ? anchor() : null;
      list = next;
      sel = selectedKey;
      draw();
      restore(a);
    },
    select,
    move,
    selectedKey: () => sel,
    items: () => list,
  };
}
