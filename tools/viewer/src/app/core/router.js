// Hash router: #/<route>/<path...>?<query>. Cross-plugin links go through
// routes only (router.go('letters', ['C23'])), never through imports.

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const segs = pathPart.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  const query = Object.fromEntries(new URLSearchParams(queryPart));
  return { route: segs[0] || '', path: segs.slice(1), query };
}

export function buildHash(route, path = [], query = {}) {
  const segs = [route, ...(Array.isArray(path) ? path : [path])]
    .filter((s) => s !== undefined && s !== null && s !== '')
    .map((s) => encodeURIComponent(String(s)));
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return `#/${segs.join('/')}${q ? `?${q}` : ''}`;
}

export class Router {
  constructor(bus) {
    this.bus = bus;
    this.handlers = new Set();
    window.addEventListener('hashchange', () => this.fire());
  }

  current() { return parseHash(); }

  href(route, path, query) { return buildHash(route, path, query); }

  go(route, path, query, { replace = false } = {}) {
    const hash = buildHash(route, path, query);
    if (hash === location.hash) return;
    if (replace) {
      history.replaceState(null, '', hash);
      this.fire();
    } else {
      location.hash = hash;
    }
  }

  /** Record the view's own state (selection, filters) in the URL without a
   *  history entry and without notifying anyone: the view already shows it. */
  patch({ path, query } = {}) {
    const cur = parseHash();
    const hash = buildHash(cur.route, path ?? cur.path, query ? { ...cur.query, ...query } : cur.query);
    if (hash !== location.hash) history.replaceState(null, '', hash);
  }

  back() { history.back(); }

  onChange(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  fire() {
    const r = parseHash();
    for (const fn of this.handlers) fn(r);
  }
}
