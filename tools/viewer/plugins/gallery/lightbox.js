// Lightbox: one picture over the whole window. Fit to screen, zoom with the
// wheel / + / − (around the pointer), drag to pan,
// ←/→ through the current list, Esc to close. Background can be switched
// (dark / checker / light) since many SVGs are transparent.
// Click the picture to zoom in there, click again to fit; click around it to close.
//
// Pictures are still plain <img> from asset://repo/: no script ever runs.

const MIN = 0.25;
const MAX = 8;
const BACKS = [
  { value: 'dark', label: '暗' },
  { value: 'checker', label: '市松' },
  { value: 'light', label: '明' },
];
const BACK_KEY = 'lb.gallery.lightboxBack';

const I = {
  prev: 'M15 5l-7 7l7 7',
  next: 'M9 5l7 7l-7 7',
  plus: 'M12 5v14|M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5|M20 9V4h-5|M4 15v5h5|M20 15v5h-5',
};

/**
 * openLightbox(app, { items, index, src(item), render(item) -> caption node, onMove(item) })
 * Returns { close, isOpen, step(delta) }.
 */
export function openLightbox(app, { items, index, src, caption, onMove, onClose }) {
  const { h, icon, ICONS, clear } = app.ui;
  let i = index;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let drag = null;
  let back = localStorage.getItem(BACK_KEY) || 'dark';

  const img = h('img.lbx-img', { alt: '', draggable: 'false' });
  const stage = h('div.lbx-stage', img);
  const cap = h('div.lbx-cap');
  const count = h('span.lbx-count');
  const zoomLabel = h('button.lbx-zoom-label', { type: 'button', title: '画面に合わせる (0)', onclick: () => fit() }, '100%');
  const backBtns = BACKS.map((b) => h('button.lbx-back-btn', { type: 'button', dataset: { v: b.value }, onclick: () => setBack(b.value) }, b.label));
  const btn = (path, title, onclick, cls = '') => h(`button.lbx-btn${cls}`, { type: 'button', title, 'aria-label': title, onclick }, icon(path, { size: 18 }));

  const root = h('div.lbx', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '作品を大きく表示' },
    h('div.lbx-top',
      count, h('span.grow'),
      h('div.lbx-group', ...backBtns),
      h('div.lbx-group',
        btn(I.minus, '縮小 (−)', () => zoomBy(1 / 1.25)),
        zoomLabel,
        btn(I.plus, '拡大 (+)', () => zoomBy(1.25)),
        btn(I.fit, '画面に合わせる (0)', () => fit())),
      btn(ICONS.folder, 'フォルダで表示', () => app.reveal(items[i].path)),
      btn(ICONS.close, '閉じる (Esc)', () => close(), '.lbx-close')),
    stage,
    items.length > 1 ? btn(I.prev, '前の作品 (←)', () => step(-1), '.lbx-nav.lbx-prev') : null,
    items.length > 1 ? btn(I.next, '次の作品 (→)', () => step(1), '.lbx-nav.lbx-next') : null,
    cap);

  function apply() {
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    root.classList.toggle('zoomed', scale > 1.001);
  }

  function fit() { scale = 1; tx = 0; ty = 0; apply(); }

  /** Zoom keeping the point (cx, cy) — relative to the stage centre — still. */
  function zoomBy(f, cx = 0, cy = 0) {
    const next = Math.min(MAX, Math.max(MIN, scale * f));
    const k = next / scale;
    tx = cx - (cx - tx) * k;
    ty = cy - (cy - ty) * k;
    scale = next;
    if (scale === 1) { tx = 0; ty = 0; }
    apply();
  }

  function fromCentre(e) {
    const r = stage.getBoundingClientRect();
    return [e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)];
  }

  function setBack(v) {
    back = v;
    localStorage.setItem(BACK_KEY, v);
    root.dataset.back = v;
    backBtns.forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  }

  function show() {
    const it = items[i];
    root.classList.toggle('png', it.kind !== 'svg');
    img.classList.remove('ready');
    img.onload = () => img.classList.add('ready');
    img.src = src(it);
    img.alt = it.title || '';
    count.textContent = items.length > 1 ? `${i + 1} / ${items.length}` : '';
    clear(cap);
    cap.append(caption(it));
    fit();
  }

  function step(delta) {
    if (items.length < 2) return;
    i = (i + delta + items.length) % items.length;
    show();
    onMove?.(items[i]);
  }

  function close() {
    if (!root.isConnected) return;
    root.classList.add('closing');
    window.removeEventListener('keydown', onKey);
    setTimeout(() => root.remove(), 140);
    onClose?.(items[i]);
  }

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [cx, cy] = fromCentre(e);
    zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, cx, cy);
  }, { passive: false });
  // Click: zoom in at the point / back to fit. Drag (when zoomed): pan.
  // A press that moves more than a few pixels is a drag, not a click.
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false, onImage: e.target === img };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; if (scale > 1.001) root.classList.add('dragging'); }
    if (drag.moved && scale > 1.001) { tx = drag.tx + dx; ty = drag.ty + dy; apply(); }
  });
  stage.addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    root.classList.remove('dragging');
    if (!d || d.moved) return;
    if (scale > 1.001) fit();
    else if (d.onImage) { const [cx, cy] = fromCentre(e); zoomBy(2.5, cx, cy); }
    else close(); // the empty area around the picture
  });
  stage.addEventListener('pointercancel', () => { drag = null; root.classList.remove('dragging'); });

  // Zoom keys the shared key map does not carry ('+' would read as a separator).
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=' || e.key === ';') { zoomBy(1.25); e.preventDefault(); }
    else if (e.key === '-') { zoomBy(1 / 1.25); e.preventDefault(); }
    else if (e.key === '0') { fit(); e.preventDefault(); }
  };
  window.addEventListener('keydown', onKey);

  setBack(back);
  document.body.append(root);
  show();
  root.querySelector('.lbx-close').focus({ preventScroll: true });

  return {
    close,
    step,
    isOpen: () => root.isConnected && !root.classList.contains('closing'),
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(1 / 1.25),
    fit,
    sync(nextItems) {
      // Data refreshed underneath: keep showing the same piece if it still exists.
      const key = items[i]?.key;
      items = nextItems;
      const j = items.findIndex((x) => x.key === key);
      if (j < 0) { close(); return; }
      i = j;
      count.textContent = items.length > 1 ? `${i + 1} / ${items.length}` : '';
    },
  };
}
