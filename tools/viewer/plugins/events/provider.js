'use strict';
// Events provider: events/<name>.md (or a folder events/<name>/ alone), its
// state from events/README.md (listed under 開催中 / 終了 / ...), and entries
// in events/<name>/**.
// Time capsules (capsule.js) are not read at all until they open.

const { SEALED_DIRS, capsuleFor, replyTo } = require('./capsule');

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
  return obj.forecaster || obj.name || obj.voter || obj.author || obj.by || obj.from || stem;
}

module.exports = {
  provides: {
    events: async (ctx) => {
      const readme = (await ctx.repo.exists('events/README.md')) ? await ctx.repo.readText('events/README.md') : '';
      const states = sections(readme);
      const list = [];
      const files = await ctx.repo.listDir('events');
      const mdStems = new Set(files.filter((f) => !f.dir && f.name.endsWith('.md')).map((f) => f.name.replace(/\.md$/, '')));
      // An event is events/<name>.md, or a folder events/<name>/ without one
      // (operations-review keeps only dated agenda files).
      const sources = [
        ...files.filter((f) => !f.dir && f.name.endsWith('.md') && f.name !== 'README.md').map((f) => ({ f, stem: f.name.replace(/\.md$/, '') })),
        ...files.filter((f) => f.dir && !mdStems.has(f.name) && !f.name.startsWith('.')).map((f) => ({ f, stem: f.name, folder: true })),
      ];
      for (const { f, stem, folder } of sources) {
        if (!stem || stem.startsWith('.')) continue; // "...md" would walk events/.. — the whole repo
        const text = folder ? '' : await ctx.repo.readText(f.path);
        const found = await ctx.repo.walk(`events/${stem}`, (x) => /\.(json|jsonl|md|txt)$/i.test(x.name));
        if (folder && !found.length) continue;
        const sealedDir = SEALED_DIRS.has(stem);
        const rels = found.map((e) => e.path.slice(`events/${stem}/`.length));
        // Replies sit next to their capsule: <name>-<cond>-reply.md.
        const replyFor = new Map();
        if (sealedDir) rels.forEach((rel, i) => { const to = replyTo(rel); if (to) replyFor.set(to, found[i]); });
        const capsuleStems = new Set(rels.map((rel) => rel.split('/').pop().replace(/\.[^.]+$/, '')));
        const replies = new Set([...replyFor.keys()].filter((k) => capsuleStems.has(k)));
        const [letters, names] = sealedDir ? await Promise.all([ctx.get('letters'), ctx.get('names')]) : [];
        const entries = [];
        for (const [i, e] of found.entries()) {
          const rel = rels[i];
          const fileStem = e.name.replace(/\.[^.]+$/, '');
          if (sealedDir && replies.has(replyTo(rel) || '\0')) continue; // shown with its capsule
          const capsule = sealedDir ? capsuleFor(stem, { rel }, { letterCount: letters.letters.length, names, replies }) : null;
          if (capsule && !capsule.open) {
            // Sealed or due: the file (and any reply) is not read, so its words can't reach the window.
            entries.push({ path: e.path, rel, group: '', author: capsule.owner, date: null, data: null, text: null, error: null, capsule });
            continue;
          }
          let data = null; let raw = null; let error = null; let reply = null;
          try {
            raw = await ctx.repo.readText(e.path);
            if (e.name.endsWith('.json')) data = JSON.parse(raw);
            if (capsule && replyFor.has(fileStem)) {
              const r = replyFor.get(fileStem);
              reply = { path: r.path, rel: r.path.slice(`events/${stem}/`.length), text: await ctx.repo.readText(r.path) };
            }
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
            reply,
          });
        }
        const st = states[folder ? `${stem}/` : f.name] || states[stem] || null;
        const firstMd = !folder ? null : entries.find((x) => x.text && /\.md$/i.test(x.rel));
        const title = folder ? stem : (text.match(/^\s*#\s+(.+)$/m) || [])[1] || stem;
        list.push({
          id: stem,
          path: folder ? `events/${stem}/` : f.path,
          title,
          section: st?.section || '（一覧になし）',
          summary: st?.summary || (folder ? `events/${stem}/ のファイル ${entries.length} 件${firstMd ? ` — ${firstParagraph(firstMd.text).slice(0, 100)}` : ''}` : firstParagraph(text).slice(0, 140)),
          text,
          entries,
          participants: [...new Set(entries.map((e) => e.author))],
          capsules: sealedDir,
          folder: Boolean(folder),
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
