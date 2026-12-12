'use strict';
// Events provider: events/<name>.md, its state from events/README.md
// (listed under 開催中 / 終了 / ...), and entries in events/<name>/**.json.
// Time capsules (capsule.js) are not read at all until they open.

const { SEALED_DIRS, capsuleFor } = require('./capsule');

function sections(readme) {
  const state = {};
  let current = null;
  for (const line of readme.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+)$/);
    if (h) { current = h[1].trim(); continue; }
    const m = line.match(/^\s*-\s*\[`?([^`\]]+)`?\]\(([^)]+)\)\s*(?:[—–-]\s*(.+))?$/);
    if (m && current) state[m[2].replace(/^\.\//, '')] = { section: current, summary: (m[3] || '').trim() };
  }
  return state;
}

function firstParagraph(text) {
  const body = text.replace(/^\s*#.*$/m, '').trim();
  for (const block of body.split(/\n\s*\n/)) {
    const t = block.trim();
    if (t && !t.startsWith('#') && !t.startsWith('```') && !t.startsWith('|')) return t.replace(/\s*\n\s*/g, ' ');
  }
  return '';
}

function authorOf(obj, stem) {
  return obj.forecaster || obj.name || obj.voter || obj.author || obj.from || stem;
}

module.exports = {
  provides: {
    events: async (ctx) => {
      const readme = (await ctx.repo.exists('events/README.md')) ? await ctx.repo.readText('events/README.md') : '';
      const states = sections(readme);
      const list = [];
      for (const f of await ctx.repo.listDir('events')) {
        if (f.dir || !f.name.endsWith('.md') || f.name === 'README.md') continue;
        const text = await ctx.repo.readText(f.path);
        const stem = f.name.replace(/\.md$/, '');
        if (!stem || stem.startsWith('.')) continue; // "...md" would walk events/.. — the whole repo
        const title = (text.match(/^\s*#\s+(.+)$/m) || [])[1] || stem;
        const entries = [];
        for (const e of await ctx.repo.walk(`events/${stem}`, (x) => /\.(json|jsonl|md|txt)$/i.test(x.name))) {
          const rel = e.path.slice(`events/${stem}/`.length);
          const fileStem = e.name.replace(/\.[^.]+$/, '');
          let capsule = null;
          if (SEALED_DIRS.has(stem)) {
            const [letters, names] = await Promise.all([ctx.get('letters'), ctx.get('names')]);
            capsule = capsuleFor(stem, { rel }, { letterCount: letters.letters.length, names });
          }
          if (capsule && !capsule.open) {
            // Sealed: the file is not read, so its words can't reach the window.
            entries.push({ path: e.path, rel, group: '', author: capsule.owner, date: null, data: null, text: null, error: null, capsule });
            continue;
          }
          let data = null; let raw = null; let error = null;
          try {
            raw = await ctx.repo.readText(e.path);
            if (e.name.endsWith('.json')) data = JSON.parse(raw);
          } catch (err) { error = err.message; }
          entries.push({
            path: e.path,
            rel,
            group: rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : '',
            author: capsule ? capsule.owner : data && typeof data === 'object' ? (() => { const a = authorOf(data, fileStem); return typeof a === 'string' ? a : JSON.stringify(a); })() : fileStem,
            date: data && data.date ? (typeof data.date === 'string' ? data.date : JSON.stringify(data.date)) : null,
            data,
            text: data ? null : raw,
            error,
            capsule,
          });
        }
        const st = states[f.name] || null;
        list.push({
          id: stem,
          path: f.path,
          title,
          section: st?.section || '（一覧になし）',
          summary: st?.summary || firstParagraph(text).slice(0, 140),
          text,
          entries,
          participants: [...new Set(entries.map((e) => e.author))],
          capsules: SEALED_DIRS.has(stem),
          mtimeMs: f.mtimeMs,
        });
      }
      const order = ['開催中', 'アイデア募集中', '終了'];
      list.sort((a, b) => {
        const ia = order.indexOf(a.section); const ib = order.indexOf(b.section);
        return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib) || b.entries.length - a.entries.length || a.id.localeCompare(b.id);
      });
      return { events: list, readme };
    },
  },
};
