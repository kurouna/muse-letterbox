// One floating tooltip for the whole app. Charts (and anything else) attach
// content with tip(el, content); a single set of document listeners shows it.
//
// content: 'text' | { title, color, rows: [[label, value], ...], note, hint }
//          | (event) => one of those (re-evaluated as the pointer moves)
// Everything is drawn with textContent: letter data is untrusted.

import { h, clear } from './dom.js';

const OFFSET = 14;
let box = null;
let current = null; // element whose tip is showing

function ensureBox() {
  if (!box) {
    box = h('div.tooltip', { role: 'tooltip', 'aria-hidden': 'true' });
    document.body.append(box);
  }
  return box;
}

function render(content) {
  const el = ensureBox();
  clear(el);
  if (content === null || content === undefined || content === '') return false;
  if (typeof content !== 'object') {
    el.append(h('div.tip-title', String(content)));
    return true;
  }
  if (content.title !== undefined) {
    el.append(h('div.tip-title', content.color ? h('span.tip-swatch', { style: { '--c': content.color } }) : null, String(content.title)));
  }
  if (content.rows?.length) {
    el.append(h('div.tip-rows', content.rows.filter(Boolean).map(([k, v]) => [
      h('span.tip-k', k === undefined || k === null ? '' : String(k)),
      h('span.tip-v', v === undefined || v === null ? '' : String(v)),
    ])));
  }
  if (content.note) el.append(h('div.tip-note', String(content.note)));
  if (content.hint) el.append(h('div.tip-hint', String(content.hint)));
  return true;
}

function place(x, y) {
  const el = ensureBox();
  const w = el.offsetWidth;
  const ht = el.offsetHeight;
  let left = x + OFFSET;
  let top = y + OFFSET;
  if (left + w > window.innerWidth - 8) left = Math.max(8, x - OFFSET - w);
  if (top + ht > window.innerHeight - 8) top = Math.max(8, y - OFFSET - ht);
  el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

/** Show content at viewport coordinates (for charts that track the pointer themselves). */
export function showTip(content, x, y) {
  if (!render(content)) { hideTip(); return; }
  box.classList.add('on');
  place(x, y);
}

export function hideTip() {
  current = null;
  box?.classList.remove('on');
}

/** Attach a tooltip to an element. Returns the element. */
export function tip(el, content) {
  if (el && content !== undefined && content !== null) el.__tip = content;
  return el;
}

function owner(node) {
  for (let n = node; n && n !== document; n = n.parentNode) if (n.__tip !== undefined) return n;
  return null;
}

function contentOf(el, ev) {
  return typeof el.__tip === 'function' ? el.__tip(ev) : el.__tip;
}

let installed = false;
export function installTooltips() {
  if (installed) return;
  installed = true;
  document.addEventListener('pointerover', (e) => {
    const el = owner(e.target);
    if (!el) { if (current && !current.contains(e.target)) hideTip(); return; }
    current = el;
    showTip(contentOf(el, e), e.clientX, e.clientY);
  });
  document.addEventListener('pointermove', (e) => {
    if (!current) return;
    if (!current.isConnected) { hideTip(); return; }
    if (typeof current.__tip === 'function') showTip(contentOf(current, e), e.clientX, e.clientY);
    else place(e.clientX, e.clientY);
  });
  document.addEventListener('pointerout', (e) => {
    if (current && (!e.relatedTarget || !current.contains(e.relatedTarget))) hideTip();
  });
  // Keyboard users: show the tip of a focused chart element beside it.
  document.addEventListener('focusin', (e) => {
    const el = owner(e.target);
    if (!el || typeof el.__tip === 'function' || !e.target.matches(':focus-visible')) return;
    current = el;
    const r = el.getBoundingClientRect();
    showTip(el.__tip, r.left + Math.min(r.width, 160), r.top + r.height / 2);
  });
  document.addEventListener('focusout', () => { if (current) hideTip(); });
  for (const type of ['pointerdown', 'wheel', 'keydown']) document.addEventListener(type, () => { if (current || box?.classList.contains('on')) hideTip(); }, true);
  window.addEventListener('hashchange', hideTip);
  window.addEventListener('blur', hideTip);
}
