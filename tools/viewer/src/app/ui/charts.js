// Hand-rolled SVG charts (no libraries). Each returns an element sized by CSS;
// colours come from CSS variables so light/dark themes just work.

import { h, svg } from './dom.js';
import { tip } from './tooltip.js';

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : '—');

/**
 * Horizontal bars: [{label, value, color, sub, onClick, tip}]
 * Hover shows the value, its share of the whole and `sub`; `tip` overrides.
 */
export function barList(items, { max, unit = '', format = fmt, valueLabel = '件数' } = {}) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + (Number(i.value) || 0), 0);
  return h('div.chart-bars', items.map((it) => tip(h(it.onClick ? 'button.bar-row' : 'div.bar-row', {
    onclick: it.onClick, type: it.onClick ? 'button' : undefined,
  },
  h('span.bar-label', it.labelNode || it.label),
  h('span.bar-track', h('span.bar-fill', { style: { width: `${(it.value / top) * 100}%`, '--c': it.color || 'var(--accent)' } })),
  h('span.bar-value', `${format(it.value)}${unit}`),
  it.sub ? h('span.bar-sub', it.sub) : null),
  it.tip ?? {
    title: it.label, color: it.color,
    rows: [[valueLabel, `${format(it.value)}${unit}`], items.length > 1 ? ['全体に占める割合', pct(it.value, total)] : null],
    note: it.sub || it.title,
    hint: it.onClick ? 'クリックで開く' : '',
  })));
}

/**
 * Sparkline / area over a sequence of numbers.
 * tipAt(index, value) -> tooltip content makes it interactive: a guide line
 * follows the pointer; onPick(index) runs on click.
 */
export function sparkline(values, { width = 320, height = 56, area = true, color = 'var(--accent)', dots = false, min, max, tipAt, onPick } = {}) {
  const idx = [];
  values.forEach((v, i) => { if (Number.isFinite(v)) idx.push(i); });
  const vals = idx.map((i) => values[i]);
  if (vals.length < 2) return h('div.chart-empty', 'データ不足');
  const lo = min ?? Math.min(...vals);
  const hi = max ?? Math.max(...vals);
  const span = hi - lo || 1;
  const pad = 3;
  const x = (i) => pad + (i / (vals.length - 1)) * (width - pad * 2);
  const y = (v) => height - pad - ((v - lo) / span) * (height - pad * 2);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  const chart = svg('svg', { class: 'chart-spark', viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none', role: 'img' },
    svg('defs', {}, svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.35 }),
      svg('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0 }))),
    area ? svg('path', { d: `M${pts[0]} L${pts.join(' L')} L${x(vals.length - 1)},${height} L${x(0)},${height} Z`, fill: `url(#${id})` }) : null,
    svg('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 1.6, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }),
    dots ? vals.map((v, i) => svg('circle', { cx: x(i), cy: y(v), r: 1.8, fill: color })) : null);
  if (!tipAt) return chart;

  // Interactive: HTML guide + marker over the stretched SVG (an SVG circle would be squashed).
  const guide = h('span.spark-guide');
  const marker = h('span.spark-marker', { style: { '--c': color } });
  const wrap = h('div.chart-spark-wrap', { class: onPick ? 'pickable' : '' }, chart, guide, marker);
  const at = (ev) => {
    const r = chart.getBoundingClientRect();
    const vx = ((ev.clientX - r.left) / Math.max(1, r.width)) * width;
    return Math.max(0, Math.min(vals.length - 1, Math.round(((vx - pad) / (width - pad * 2)) * (vals.length - 1))));
  };
  tip(wrap, (ev) => {
    const i = at(ev);
    const left = `${(x(i) / width) * 100}%`;
    guide.style.left = left;
    marker.style.left = left;
    marker.style.top = `${(y(vals[i]) / height) * 100}%`;
    wrap.classList.add('hover');
    return tipAt(idx[i], vals[i]);
  });
  wrap.addEventListener('pointerleave', () => wrap.classList.remove('hover'));
  if (onPick) wrap.addEventListener('click', (ev) => onPick(idx[at(ev)]));
  return wrap;
}

/** Vertical columns with labels: [{label, value, color, tip}] */
export function columns(items, { height = 140, color = 'var(--accent)', showValues = true, unit = ' 通', valueLabel = '通数' } = {}) {
  const top = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((s, i) => s + (Number(i.value) || 0), 0);
  return h('div.chart-columns', { style: { '--h': `${height}px` } }, items.map((it) => tip(h('div.col',
    showValues ? h('span.col-value', it.value || '') : null,
    h('span.col-bar', { style: { height: `${(it.value / top) * 100}%`, '--c': it.color || color } }),
    h('span.col-label', it.label)),
  it.tip ?? { title: it.tipTitle ?? it.label, rows: [[valueLabel, `${it.value}${unit}`], ['全体に占める割合', pct(it.value, total)]] })));
}

/** Matrix heatmap: rows × cols with values; cell(r,c) -> number */
export function heatmap(rows, cols, cell, { rowLabel = (r) => r, colLabel = (c) => c, colorOf, title, unit = ' 通' } = {}) {
  let top = 0;
  const rowSum = new Map();
  const colSum = new Map();
  for (const r of rows) {
    for (const c of cols) {
      const v = cell(r, c);
      top = Math.max(top, v);
      rowSum.set(r, (rowSum.get(r) || 0) + v);
      colSum.set(c, (colSum.get(c) || 0) + v);
    }
  }
  top = top || 1;
  const grid = h('div.chart-heat', { class: cols.length > 10 ? 'dense' : '', style: { '--cols': cols.length } },
    h('span.heat-corner', title || ''),
    cols.map((c) => tip(h('span.heat-col', colLabel(c)), { title: `宛先: ${colLabel(c)}`, rows: [['受けた', `${colSum.get(c)}${unit}`]] })),
    rows.map((r) => [
      tip(h('span.heat-row', { style: colorOf ? { '--c': colorOf(r) } : {} }, rowLabel(r)),
        { title: `書いた人: ${rowLabel(r)}`, color: colorOf?.(r), rows: [['書いた', `${rowSum.get(r)}${unit}`]] }),
      cols.map((c) => {
        const v = cell(r, c);
        const a = v ? 0.15 + 0.85 * (v / top) : 0;
        return tip(h('span.heat-cell', {
          style: { '--a': a.toFixed(3), '--c': colorOf ? colorOf(r) : 'var(--accent)' },
        }, v || ''), {
          title: `${rowLabel(r)} → ${colLabel(c)}`, color: colorOf?.(r),
          rows: [['通数', `${v}${unit}`], [`${rowLabel(r)} が書いた中で`, pct(v, rowSum.get(r))], [`${colLabel(c)} が受けた中で`, pct(v, colSum.get(c))]],
        });
      }),
    ]));
  return grid;
}

/** Histogram of values in [0,1] split into `bins`. */
export function histogram(values, { bins = 10, color = 'var(--accent)', height = 120, what = '値' } = {}) {
  const counts = new Array(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor(v * bins)))] += 1;
  return columns(counts.map((n, i) => {
    const a = Math.round((i / bins) * 100);
    const b = Math.round(((i + 1) / bins) * 100);
    return {
      label: `${a}`, value: n,
      tip: { title: `${what} ${a}〜${b}%${i === bins - 1 ? '' : ' 未満'}`, rows: [['通数', `${n} 通`], ['全体に占める割合', pct(n, values.length)]] },
    };
  }), { height, color });
}

/** A donut ring for a single ratio. */
export function ring(ratio, { size = 64, stroke = 7, color = 'var(--accent)', label, tip: tipContent } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio || 0));
  return tip(h('div.chart-ring', { style: { width: `${size}px`, height: `${size}px` } },
    svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size },
      svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'var(--hairline)', 'stroke-width': stroke }),
      svg('circle', {
        cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color, 'stroke-width': stroke, 'stroke-linecap': 'round',
        'stroke-dasharray': `${(c * v).toFixed(2)} ${c.toFixed(2)}`, transform: `rotate(-90 ${size / 2} ${size / 2})`,
      })),
    h('span.ring-label', label ?? `${Math.round(v * 100)}%`)), tipContent);
}
