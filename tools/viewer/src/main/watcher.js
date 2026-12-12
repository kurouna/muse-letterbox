'use strict';
// Watches the repository for file changes (letters arriving, git checkout,
// someone editing NAMES.md) and reports repo-relative paths, debounced.

const fs = require('node:fs');
const path = require('node:path');

const IGNORED = [/^\.git(\/|$)/, /(^|\/)node_modules(\/|$)/, /^tools\/viewer(\/|$)/, /~$/, /\.swp$/];

class RepoWatcher {
  constructor(root, onChange, { delay = 400 } = {}) {
    this.root = root;
    this.onChange = onChange;
    this.delay = delay;
    this.pending = new Set();
    this.timer = null;
    this.paused = 0;
    this.watcher = null;
  }

  start() {
    try {
      this.watcher = fs.watch(this.root, { recursive: true }, (_event, file) => {
        if (!file) return;
        const rel = String(file).split(path.sep).join('/');
        if (IGNORED.some((re) => re.test(rel))) return;
        this.pending.add(rel);
        this.schedule();
      });
      this.watcher.on('error', (e) => console.warn(`[watch] ${e.message}`));
    } catch (e) {
      console.warn(`[watch] disabled: ${e.message}`);
    }
  }

  schedule() {
    if (this.paused) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  flush() {
    if (this.paused || !this.pending.size) return;
    const paths = [...this.pending];
    this.pending.clear();
    try { this.onChange(paths); } catch (e) { console.warn(`[watch] ${e.message}`); }
  }

  /** Hold changes while git pull runs (it touches many files at once). */
  pause() { this.paused += 1; clearTimeout(this.timer); }

  /** flush: deliver what was seen meanwhile; otherwise drop it (the caller reloaded everything).
   *  ignore: paths the caller already handled (a pull's own writes). */
  resume({ flush = true, ignore = null } = {}) {
    this.paused = Math.max(0, this.paused - 1);
    if (this.paused) return;
    // fs.watch events for the pull's own writes can arrive a little late.
    setTimeout(() => {
      if (this.paused) return;
      if (ignore) for (const p of ignore) this.pending.delete(p);
      if (flush) this.flush(); else this.pending.clear();
    }, this.delay);
  }

  stop() {
    clearTimeout(this.timer);
    this.watcher?.close();
  }
}

module.exports = { RepoWatcher };
