'use strict';
// Rendered-page audit for smoke mode, after the QA runner in google-gemini/
// demolab (nano-banana-parallax/scripts/qa_capture.mjs): instead of trusting
// the CSS, measure what is on screen.
//   - text contrast against the background actually behind it (WCAG AA:
//     4.5:1, or 3:1 for large text)
//   - text smaller than the floor
//   - horizontal overflow (something wider than its scroll box or the window)
//   - images that did not load
// `audit` runs inside the page (webContents.executeJavaScript), so it must be
// self-contained: no closures over this module.

/* eslint-disable no-restricted-syntax */
function audit({ minRatio = 4.5, minLarge = 3, minFont = 11 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  // any CSS colour (color-mix, oklab, color(srgb ...)) -> [r, g, b, a]
  const rgba = (css) => {
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = css;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, bottom) => { // composite top over an opaque bottom
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
  };
  const lum = ([r, gg, b]) => {
    const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  const pageBg = rgba(getComputedStyle(document.body).backgroundColor);
  const base = pageBg[3] > 0 ? pageBg : rgba(getComputedStyle(document.documentElement).backgroundColor);
  // the colour behind el: its own and its ancestors' background colours, composited
  const backgroundOf = (el) => {
    const layers = [];
    let approx = false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') approx = true;
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
    }
    let bg = base[3] > 0 ? base : [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i -= 1) bg = over(layers[i], bg);
    return { bg, approx };
  };
  const opacityOf = (el) => {
    let op = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      op *= parseFloat(cs.opacity || '1');
    }
    return op;
  };
  const label = (el) => {
    const cls = [...el.classList].slice(0, 2).join('.');
    return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
  };

  const vw = window.innerWidth; const vh = window.innerHeight;
  const seen = new Set();
  const contrast = []; const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.textContent.trim();
    const el = t.parentElement;
    if (!text || !el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest('svg, script, style, .tooltip, [inert]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
    const op = opacityOf(el);
    if (op < 0.25) continue;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const { bg, approx } = backgroundOf(el);
    const fg = over([...rgba(cs.color).slice(0, 3), rgba(cs.color)[3] * op], bg);
    const value = ratio(fg, bg);
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? minLarge : minRatio;
    const item = { el: label(el), text: text.slice(0, 24), size, ratio: Math.round(value * 100) / 100, need, color: cs.color, approx };
    if (value < need && !el.closest('button:disabled, [aria-disabled="true"]')) contrast.push(item);
    if (size < minFont) small.push(item);
  }

  const overflow = [];
  for (const el of document.querySelectorAll('.view, .view *')) {
    const cs = getComputedStyle(el);
    const scrolls = /(auto|scroll)/.test(cs.overflowX);
    if (scrolls && el.scrollWidth > el.clientWidth + 1 && !el.matches('.chart-scroll, .lanes-scroll, pre, pre *, .heat-wrap')) {
      overflow.push({ el: label(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    }
  }
  if (document.documentElement.scrollWidth > vw + 1) overflow.push({ el: 'document', scrollWidth: document.documentElement.scrollWidth, clientWidth: vw });

  const brokenImages = [...document.querySelectorAll('img')]
    .filter((img) => opacityOf(img) > 0 && img.complete && img.naturalWidth === 0)
    .map((img) => img.getAttribute('src'));

  // one line per distinct problem (same class, colour and size count once)
  const uniq = (list, key) => {
    const m = new Map();
    for (const x of list) { const k = key(x); if (m.has(k)) m.get(k).count += 1; else m.set(k, { ...x, count: 1 }); }
    return [...m.values()];
  };
  return {
    contrast: uniq(contrast, (x) => `${x.el}|${x.color}|${x.size}`).sort((a, b) => a.ratio - b.ratio),
    small: uniq(small, (x) => `${x.el}|${x.size}`),
    overflow,
    brokenImages,
  };
}

module.exports = { audit };
