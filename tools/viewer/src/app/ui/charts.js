// Hand-rolled SVG charts (no libraries). Each returns an element sized by CSS;
// colours come from CSS variables so light/dark themes just work.

import { h, svg } from './dom.js';

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** Horizontal bars: [{label, value, color, sub, onClick}] */
export function barList(items, { max, unit = '', format = fmt } = {}) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return h('div.chart-bars', items.map((it) => h(it.onClick ? 'button.bar-row' : 'div.bar-row', {
    onclick: it.onClick, type: it.onClick ? 'button' : undefined, title: it.title,
  },
  h('span.bar-label', it.labelNode || it.label),
  h('span.bar-track', h('span.bar-fill', { style: { width: `${(it.value / top) * 100}%`, '--c': it.color || 'var(--accent)' } })),
  h('span.bar-value', `${format(it.value)}${unit}`),
  it.sub ? h('span.bar-sub', it.sub) : null)));
}

/** Sparkline / area over a sequence of numbers. */
export function sparkline(values, { width = 320, height = 56, area = true, color = 'var(--accent)', dots = false, min, max, labels } = {}) {
  const vals = values.filter((v) => Number.isFinite(v));
  if (vals.length < 2) return h('div.chart-empty', 'データ不足');
  const lo = min ?? Math.min(...vals);
  const hi = max ?? Math.max(...vals);
  const span = hi - lo || 1;
  const pad = 3;
  const x = (i) => pad + (i / (vals.length - 1)) * (width - pad * 2);
  const y = (v) => height - pad - ((v - lo) / span) * (height - pad * 2);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  return svg('svg', { class: 'chart-spark', viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', role: 'img' },
    svg('defs', {}, svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.35 }),
      svg('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }))),
    area ? svg('path', { d: `M${pts[0]} L${pts.join(' L')} L${x(vals.length - 1)},${height} L${x(0)},${height} Z`, fill: `url(#${id})` }) : null,
    svg('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 1.6, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }),
    dots ? vals.map((v, i) => svg('circle', { cx: x(i), cy: y(v), r: 1.8, fill: color }, labels ? svg('title', { text: labels[i] }) : null)) : null);
}

/** Vertical columns with labels: [{label, value, color, title}] */
export function columns(items, { height = 140, color = 'var(--accent)', showValues = true } = {}) {
  const top = Math.max(1, ...items.map((i) => i.value));
  return h('div.chart-columns', { style: { '--h': `${height}px` } }, items.map((it) => h('div.col', { title: it.title || `${it.label}: ${it.value}` },
    showValues ? h('span.col-value', it.value || '') : null,
    h('span.col-bar', { style: { height: `${(it.value / top) * 100}%`, '--c': it.color || color } }),
    h('span.col-label', it.label))));
}

/** Matrix heatmap: rows × cols with values; cell(r,c) -> number */
export function heatmap(rows, cols, cell, { rowLabel = (r) => r, colLabel = (c) => c, colorOf, title } = {}) {
  let top = 0;
  for (const r of rows) for (const c of cols) top = Math.max(top, cell(r, c));
  top = top || 1;
  const grid = h('div.chart-heat', { style: { '--cols': cols.length } },
    h('span.heat-corner', title || ''),
    cols.map((c) => h('span.heat-col', { title: String(colLabel(c)) }, colLabel(c))),
    rows.map((r) => [
      h('span.heat-row', { style: colorOf ? { '--c': colorOf(r) } : {} }, rowLabel(r)),
      cols.map((c) => {
        const v = cell(r, c);
        return h('span.heat-cell', {
          style: { '--a': v ? (0.15 + 0.85 * (v / top)).toFixed(3) : 0, '--c': colorOf ? colorOf(r) : 'var(--accent)' },
          title: `${rowLabel(r)} → ${colLabel(c)}: ${v}`,
        }, v || '');
      }),
    ]));
  return grid;
}

/** Histogram of values in [0,1] split into `bins`. */
export function histogram(values, { bins = 10, color = 'var(--accent)', height = 120 } = {}) {
  const counts = new Array(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor(v * bins)))] += 1;
  return columns(counts.map((n, i) => ({
    label: `${Math.round((i / bins) * 100)}`, value: n, title: `${Math.round((i / bins) * 100)}–${Math.round(((i + 1) / bins) * 100)}%: ${n} 通`,
  })), { height, color });
}

/** A donut ring for a single ratio. */
export function ring(ratio, { size = 64, stroke = 7, color = 'var(--accent)', label } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio || 0));
  return h('div.chart-ring', { style: { width: `${size}px`, height: `${size}px` } },
    svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size },
      svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'var(--hairline)', 'stroke-width': stroke }),
      svg('circle', {
        cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color, 'stroke-width': stroke, 'stroke-linecap': 'round',
        'stroke-dasharray': `${(c * v).toFixed(2)} ${c.toFixed(2)}`, transform: `rotate(-90 ${size / 2} ${size / 2})`,
      })),
    h('span.ring-label', label ?? `${Math.round(v * 100)}%`));
}
