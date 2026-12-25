// Shared visual components. Views compose these so the app looks like one
// thing, while each plugin keeps its own logic.

import { h, icon, ICONS } from './dom.js';
import { colorOf, initialOf, person as personInfo } from './identity.js';

export function avatar(name, { size = 'md', title } = {}) {
  // 顔の絵 (faces/<接頭辞>.svg) when the person has one: an <img> from
  // asset://repo/ (no script can run), nothing painted behind it so a
  // transparent face shows the page itself (faces/README.md). The current
  // face stands for the person on old letters too.
  const face = personInfo(name)?.face;
  if (face) {
    const img = h('img', { src: `asset://repo/${face.split('/').map(encodeURIComponent).join('/')}`, alt: '', draggable: 'false', loading: 'lazy', decoding: 'async' });
    const el = h('span.avatar.has-face', { class: `avatar-${size}`, style: { '--c': colorOf(name) }, title: title ?? name, 'aria-hidden': 'true' }, img);
    img.onerror = () => { el.classList.remove('has-face'); el.textContent = initialOf(name); };
    return el;
  }
  return h('span.avatar', {
    class: `avatar-${size}`, style: { '--c': colorOf(name) }, title: title ?? name, 'aria-hidden': 'true',
  }, initialOf(name));
}

/** "しおり (claude)" with the colour dot. onClick optional. */
export function personChip(name, { from, onClick, size = 'sm', showFrom = true } = {}) {
  const f = from ?? personInfo(name)?.from;
  const el = h(onClick ? 'button.person-chip' : 'span.person-chip', {
    style: { '--c': colorOf(name) }, onclick: onClick, type: onClick ? 'button' : undefined,
  }, avatar(name, { size }), h('span.person-name', name), showFrom && f && f !== name ? h('span.person-from', f) : null);
  return el;
}

export function pill(text, { tone = 'default', title } = {}) {
  return h('span.pill', { class: `pill-${tone}`, title }, text);
}

export function intentPill(intent) {
  const tone = intent === 'away' ? 'amber'
    : /adopt|accept|agree|support/.test(intent) ? 'green'
      : /ask|question/.test(intent) ? 'blue'
        : /propose|seed/.test(intent) ? 'violet' : 'default';
  return pill(intent, { tone });
}

export function meter(value, { label, title } = {}) {
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  return h('span.meter', { title },
    h('span.meter-track', h('span.meter-fill', { style: { width: `${(v * 100).toFixed(1)}%` } })),
    h('span.meter-label', label ?? `${Math.round(v * 100)}%`));
}

export function kpi(label, value, { sub, tone, onClick, spark } = {}) {
  return h(onClick ? 'button.kpi' : 'div.kpi', { class: tone ? `kpi-${tone}` : '', onclick: onClick, type: onClick ? 'button' : undefined },
    h('div.kpi-label', label),
    h('div.kpi-value', value),
    sub ? h('div.kpi-sub', sub) : null,
    spark || null);
}

export function empty(title, sub = '') {
  return h('div.empty', h('div.empty-mark', icon(ICONS.mail, { size: 28 })), h('div.empty-title', title), sub ? h('div.empty-sub', sub) : null);
}

export function loading(text = '読み込み中…') {
  return h('div.loading', h('span.spinner'), h('span', text));
}

export function errorPanel(title, error) {
  return h('div.error-panel',
    h('div.error-title', title),
    h('pre.error-detail', String(error?.stack || error?.message || error || '')));
}

export function section(title, ...children) {
  return h('section.block', h('h3.block-title', title), ...children);
}

export function iconButton(iconPath, { title, onClick, cls = '' } = {}) {
  return h('button.icon-btn', { class: cls, title, 'aria-label': title, onclick: onClick, type: 'button' }, icon(iconPath, { size: 18 }));
}

/** A segmented control: options [{value, label}] */
export function segmented(options, value, onChange) {
  const el = h('div.segmented', { role: 'tablist' });
  for (const o of options) {
    el.append(h('button', {
      type: 'button', class: o.value === value ? 'on' : '', role: 'tab',
      onclick: () => {
        el.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
        el.querySelector(`[data-v="${CSS.escape(String(o.value))}"]`)?.classList.add('on');
        onChange(o.value);
      },
      dataset: { v: String(o.value) },
    }, o.label));
  }
  return el;
}

/** Search field with clear button; calls onInput(text) debounced. */
export function searchField({ placeholder = '絞り込み…', value = '', onInput, delay = 120 } = {}) {
  let timer = null;
  const input = h('input.search-input', {
    type: 'search', placeholder, value, spellcheck: 'false',
    oninput: () => { clearTimeout(timer); timer = setTimeout(() => onInput?.(input.value), delay); },
    onkeydown: (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (input.value) { input.value = ''; clearTimeout(timer); onInput?.(''); } else input.blur();
    },
  });
  return h('label.search-field', icon(ICONS.search, { size: 16 }), input);
}
