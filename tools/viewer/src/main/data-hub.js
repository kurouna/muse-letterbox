'use strict';
// Data hub: one place where every data key is served from.
//
// A provider module exports
//   module.exports = { provides: { '<key>': async (ctx) => plainJson } }
// ctx gives read-only, repo-jailed access:
//   ctx.repo  { root, readText, readJson, exists, listDir, walk }
//   ctx.git   { arrivals(), log(args) }
//   ctx.get(key)  another key's data (the dependency is recorded, so a change
//                 to `names` also refreshes everything that read it)
// Results are cached until a watched path changes or git pull moves HEAD.

const path = require('node:path');
const repo = require('./repo');
const git = require('./git');

class DataHub {
  constructor(log = console) {
    this.log = log;
    this.loaders = new Map();   // key -> { load, watch, source }
    this.cache = new Map();     // key -> Promise
    this.deps = new Map();      // key -> Set(keys that read it)
  }

  register(modulePath, { watch = [], source = 'core', only = null } = {}) {
    // eslint-disable-next-line global-require, import/no-dynamic-require
    const mod = require(modulePath);
    const provides = mod.provides || {};
    for (const [key, load] of Object.entries(provides)) {
      if (only && !only.includes(key)) continue;
      if (this.loaders.has(key)) {
        this.log.warn(`[data] key ${key} from ${source} ignored: already provided by ${this.loaders.get(key).source}`);
        continue;
      }
      this.loaders.set(key, { load, watch: watch.concat(mod.watch || []), source });
    }
  }

  keys() { return [...this.loaders.keys()]; }

  get(key, requester = null) {
    if (requester) {
      if (!this.deps.has(key)) this.deps.set(key, new Set());
      this.deps.get(key).add(requester);
    }
    if (this.cache.has(key)) return this.cache.get(key);
    const entry = this.loaders.get(key);
    if (!entry) return Promise.reject(new Error(`unknown data key: ${key}`));
    const ctx = {
      repo: {
        root: repo.REPO_ROOT,
        readText: repo.readText,
        readJson: repo.readJson,
        exists: repo.exists,
        listDir: repo.listDir,
        walk: repo.walk,
      },
      git: {
        arrivals: git.arrivals,
        log: (args) => git.git(['log', ...args]),
      },
      get: (k) => this.get(k, key),
      log: this.log,
    };
    const started = Date.now();
    const p = Promise.resolve()
      .then(() => entry.load(ctx))
      .then((data) => {
        this.log.info?.(`[data] ${key} loaded in ${Date.now() - started}ms`);
        return data;
      })
      .catch((e) => {
        this.cache.delete(key);
        throw e;
      });
    this.cache.set(key, p);
    return p;
  }

  /** Drop cached keys (and everything that read them). Returns the dropped keys. */
  invalidate(keys) {
    const out = new Set();
    const stack = [...keys];
    while (stack.length) {
      const k = stack.pop();
      if (out.has(k)) continue;
      out.add(k);
      this.cache.delete(k);
      for (const d of this.deps.get(k) || []) stack.push(d);
    }
    return [...out];
  }

  invalidateAll() {
    const keys = this.keys();
    this.cache.clear();
    return keys;
  }

  /** Keys whose watch prefixes match any changed repo-relative path. */
  keysForPaths(paths) {
    const hit = new Set();
    for (const p of paths) {
      const posix = p.split(path.sep).join('/');
      for (const [key, entry] of this.loaders) {
        if (entry.watch.some((w) => posix === w || posix.startsWith(w.endsWith('/') ? w : `${w}/`))) {
          hit.add(key);
        }
      }
    }
    return [...hit];
  }
}

module.exports = { DataHub };
