// Keybinding registry. Bindings are scoped: "global" ones always apply,
// a mounted view's bindings apply only while it is shown (the host passes
// the view a scoped binder that is disposed on unmount).
// Combos: "Ctrl+K", "Shift+F5", "j", "?", "Escape", "Mod+R" (Mod = Ctrl, or Cmd on mac).

const IS_MAC = navigator.platform.toLowerCase().includes('mac');

function normalize(combo) {
  const parts = combo.split('+');
  // "+" itself as a key ("Ctrl++") leaves an empty last part
  let key = parts.pop();
  if (key === '' && parts.length) { parts.pop(); key = '+'; }
  const mods = new Set(parts.map((m) => m.trim().toLowerCase()).map((m) => (m === 'mod' ? (IS_MAC ? 'meta' : 'ctrl') : m)));
  const plain = !mods.has('ctrl') && !mods.has('alt') && !mods.has('meta');
  // A printable key without Ctrl/Alt/Meta is matched by its character ("G", "?", "j").
  if (key.length === 1 && plain) return key;
  return [...['ctrl', 'alt', 'shift', 'meta'].filter((m) => mods.has(m)), key.toLowerCase()].join('+');
}

function fromEvent(e) {
  const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
  if (e.key.length === 1 && plain) return e.key;
  const mods = [];
  if (e.ctrlKey) mods.push('ctrl');
  if (e.altKey) mods.push('alt');
  if (e.shiftKey) mods.push('shift');
  if (e.metaKey) mods.push('meta');
  const key = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase()
    : e.code && /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key.toLowerCase();
  return [...mods, key].join('+');
}

export function displayCombo(combo) {
  return combo.split('+').map((p) => {
    const l = p.toLowerCase();
    if (l === 'mod') return IS_MAC ? '⌘' : 'Ctrl';
    if (l === 'escape') return 'Esc';
    if (l === 'arrowup') return '↑';
    if (l === 'arrowdown') return '↓';
    if (l === 'enter') return '⏎';
    return p.length === 1 ? p.toUpperCase() : p;
  }).join(IS_MAC ? '' : '+');
}

function typing(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export class Keys {
  constructor() {
    this.bindings = []; // { combo, norm, handler, desc, group, scope, allowInInput, inModal }
    /** While this returns true (help, palette) only bindings marked inModal run. */
    this.isModal = () => false;
    window.addEventListener('keydown', (e) => this.dispatch(e), true);
  }

  setModal(fn) { this.isModal = fn; }

  /** Returns an unbind function. */
  bind(combo, handler, { desc = '', group = '全体', scope = 'global', allowInInput = false, inModal = false } = {}) {
    const list = Array.isArray(combo) ? combo : [combo];
    const entries = list.map((c) => ({ combo: c, norm: normalize(c), handler, desc, group, scope, allowInInput, inModal }));
    // Later bindings win: views override globals while mounted.
    this.bindings.unshift(...entries);
    return () => { this.bindings = this.bindings.filter((b) => !entries.includes(b)); };
  }

  dispatch(e) {
    if (e.isComposing || e.key === 'Process') return;
    const norm = fromEvent(e);
    const inInput = typing(e.target);
    const modal = this.isModal();
    for (const b of this.bindings) {
      if (b.norm !== norm) continue;
      if (modal && !b.inModal) continue;
      const hasMod = /^(ctrl|alt|meta)\+/.test(b.norm) || /^f\d+$|shift\+f\d+$/.test(b.norm) || b.norm === 'escape';
      if (inInput && !b.allowInInput && !hasMod) continue;
      const result = b.handler(e);
      if (result !== false) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
  }

  /** For the help overlay: bindings with a description, grouped. */
  list() {
    const seen = new Set();
    const groups = new Map();
    for (const b of [...this.bindings].reverse()) {
      if (!b.desc) continue;
      const id = `${b.group}\u0000${b.desc}`;
      if (!groups.has(b.group)) groups.set(b.group, new Map());
      const g = groups.get(b.group);
      if (!g.has(b.desc)) g.set(b.desc, []);
      if (!seen.has(`${id}\u0000${b.combo}`)) g.get(b.desc).push(b.combo);
      seen.add(`${id}\u0000${b.combo}`);
    }
    return groups;
  }
}
