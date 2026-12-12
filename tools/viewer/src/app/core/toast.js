import { h } from '../ui/dom.js';

let host = null;

/** toast('すでに最新です', { kind: 'ok' | 'warn' | 'error' | 'info', detail, timeout }) */
export function toast(message, { kind = 'info', detail = '', timeout = 3600 } = {}) {
  if (!host) {
    host = h('div.toasts', { 'aria-live': 'polite' });
    document.body.append(host);
  }
  const el = h('div.toast', { class: `toast-${kind}` },
    h('span.toast-dot'),
    h('div.toast-text', h('div.toast-msg', message), detail ? h('div.toast-detail', detail) : null),
    h('button.toast-x', { 'aria-label': '閉じる', onclick: () => dismiss() }, '×'));
  host.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  let timer = timeout ? setTimeout(() => dismiss(), timeout) : null;
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { if (timeout) timer = setTimeout(() => dismiss(), 1600); });
  function dismiss() {
    clearTimeout(timer);
    el.classList.remove('show');
    setTimeout(() => el.remove(), 200);
  }
  return dismiss;
}
