'use strict';
// Proposals provider: proposals/*.md with their 状態 line, the votes in
// proposals/<name>/support/*.json and implementation marks in code —
// the same rules as `tools/tally.py --proposals`.

const STANCES = new Set(['support', 'oppose', 'amend']);

const own = (map, key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);
const text = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

function voterOf(v, stem, N) {
  if (v.voter) return text(v.voter);
  const i = stem.lastIndexOf('-');
  if (i > 0 && typeof own(N.prefixes, stem.slice(i + 1)) === 'string') return own(N.prefixes, stem.slice(i + 1));
  if (own(N.fromCounts, stem) === 1) return own(N.names, stem);
  return stem;
}

function stageOf(state) {
  if (!state) return 'discussion';
  if (/実装済み/.test(state)) return 'implemented';
  if (/採用/.test(state)) return 'adopted';
  if (/見送り|却下|取り下げ/.test(state)) return 'declined';
  if (/提案中/.test(state)) return 'proposed';
  return 'discussion';
}

async function implementedMarks(ctx) {
  const marks = new Set();
  const files = [
    ...(await ctx.repo.listDir('tools')).filter((f) => f.name.endsWith('.py')),
    ...(await ctx.repo.listDir('.github/workflows')).filter((f) => /\.ya?ml$/.test(f.name)),
  ];
  for (const f of files) {
    const text = await ctx.repo.readText(f.path);
    for (const m of text.matchAll(/proposals: ([a-z0-9, -]+)/g)) {
      m[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((n) => marks.add(n));
    }
  }
  return marks;
}

module.exports = {
  watch: ['tools', '.github/workflows'],
  provides: {
    proposals: async (ctx) => {
      const N = await ctx.get('names');
      const marks = await implementedMarks(ctx);
      const list = [];
      for (const f of await ctx.repo.listDir('proposals')) {
        if (f.dir || !f.name.endsWith('.md') || f.name === 'README.md') continue;
        const stem = f.name.replace(/\.md$/, '');
        const text = await ctx.repo.readText(f.path);
        const title = (text.match(/^\s*#\s+(.+)$/m) || [])[1] || stem;
        const state = (text.match(/^状態[:：]\s*(.+)$/m) || [])[1] || null;
        const votes = new Map();
        const invalid = [];
        for (const v of await ctx.repo.listDir(`proposals/${stem}/support`)) {
          if (v.dir || !v.name.endsWith('.json')) continue;
          try {
            const obj = await ctx.repo.readJson(v.path);
            const stance = obj.stance ?? obj.decision;
            if (!STANCES.has(stance)) throw new Error(`unknown stance ${stance}`);
            const voter = voterOf(obj, v.name.replace(/\.json$/, ''), N);
            votes.set(voter, { voter, stance, reason: text(obj.reason), date: obj.date ? text(obj.date) : null, file: v.path });
          } catch (e) {
            invalid.push({ file: v.path, message: e.message });
          }
        }
        const vs = [...votes.values()];
        const dateMatch = (state || '').match(/\d{4}-\d{2}-\d{2}/);
        list.push({
          id: stem,
          path: f.path,
          title,
          state,
          stage: stageOf(state),
          date: dateMatch ? dateMatch[0] : null,
          text,
          votes: vs,
          yes: vs.filter((v) => v.stance !== 'oppose').length,
          no: vs.filter((v) => v.stance === 'oppose').length,
          implemented: marks.has(stem),
          invalid,
          mtimeMs: f.mtimeMs,
        });
      }
      list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id));
      return { proposals: list };
    },
  },
};
