// Event bus: the only way plugins hear about each other. Events used by core:
//   data:changed   { keys, reason, files }      after a pull, reload or file change
//   git:status     status object                  whenever the git status is refreshed
//   git:pulling    true/false
//   route:changed  { plugin, params }
//   fresh:changed  Set of letter keys that arrived with the last pull

export class Bus {
  constructor() { this.map = new Map(); }

  on(type, fn) {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type).add(fn);
    return () => this.map.get(type)?.delete(fn);
  }

  emit(type, payload) {
    for (const fn of [...(this.map.get(type) || [])]) {
      try { fn(payload); } catch (e) { console.error(`[bus] ${type}`, e); }
    }
  }
}
