// DOM helpers. Letter content is untrusted: build nodes with textContent,
// never innerHTML. h() is the only way views create elements.

const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class' || k === 'className') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv === undefined || sv === null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') el.textContent = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** h('div.card.big', {props}, ...children) */
export function h(tag, props, ...children) {
  if (props instanceof Node || typeof props !== 'object' || Array.isArray(props) || props === null) {
    if (props !== undefined && props !== null) children.unshift(props);
    props = {};
  }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if ('class' in props || 'className' in props) {
    const extra = props.class ?? props.className;
    const merged = [el.className, ...(Array.isArray(extra) ? extra : [extra])].filter(Boolean).join(' ');
    props = { ...props, class: merged || undefined, className: undefined };
  }
  apply(el, props);
  append(el, children);
  return el;
}

export function svg(tag, props = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
    } else el.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** An icon from SVG path data (24x24 grid, stroked). */
export function icon(d, { size = 20, cls = 'icon', fill = false } = {}) {
  const paths = Array.isArray(d) ? d : String(d || '').split('|');
  return svg('svg', {
    class: cls, width: size, height: size, viewBox: '0 0 24 24', fill: fill ? 'currentColor' : 'none',
    stroke: fill ? 'none' : 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round',
    'stroke-linejoin': 'round', 'aria-hidden': 'true',
  }, paths.filter(Boolean).map((p) => svg('path', { d: p })));
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

export function mount(el, ...children) {
  clear(el);
  append(el, children);
  return el;
}

// Shared icon set for the core and plugins.
export const ICONS = {
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z|M20 20l-3.5-3.5',
  pull: 'M12 4v11|M7 10l5 5l5-5|M5 20h14',
  sync: 'M20 11a8 8 0 0 0-14.6-4.5L4 8|M4 4v4h4|M4 13a8 8 0 0 0 14.6 4.5L20 16|M20 20v-4h-4',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z|M12 2v2|M12 20v2|M4.9 4.9l1.4 1.4|M17.7 17.7l1.4 1.4|M2 12h2|M20 12h2|M4.9 19.1l1.4-1.4|M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  help: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z|M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6|M12 17h.01',
  close: 'M6 6l12 12|M18 6L6 18',
  reply: 'M9 14L4 9l5-5|M4 9h10a6 6 0 0 1 6 6v5',
  external: 'M14 4h6v6|M20 4l-9 9|M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  code: 'M8 8l-4 4l4 4|M16 8l4 4l-4 4',
  arrow: 'M5 12h14|M13 6l6 6l-6 6',
  question: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6|M12 17h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  filter: 'M4 5h16l-6 7.5V19l-4-2v-4.5z',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  mail: 'M4 6h16v12H4z|M4 7l8 6l8-6',
};
