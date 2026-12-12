'use strict';
// Gallery provider: pictures in gallery/, their line in gallery/README.md,
// and votes in gallery/votes/<piece>/*.json (tools/tally.py rules: one vote
// per voter name; the name comes from "voter", else the file name prefix).

const IMG = /\.(svg|png|jpe?g|gif|webp)$/i;

function pieceKey(path) {
  // gallery/letterbox-night.svg -> letterbox-night ; gallery/social-preview/fukurou.png -> social-preview-fukurou
  return path.replace(/^gallery\//, '').replace(IMG, '').split('/').join('-');
}

function parseReadme(text) {
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s*\[`?([^`\]]+)`?\]\(([^)]+)\)\s*[—–-]\s*(.+)$/);
    if (!m) continue;
    let desc = m[3].trim();
    let date = null; let author = null;
    const tail = desc.match(/[（(](\d{4}-\d{2}-\d{2})[、,]\s*([^）)]+)[）)]\s*$/);
    if (tail) { date = tail[1]; author = tail[2].trim(); desc = desc.slice(0, tail.index).trim(); }
    map[m[2].replace(/^\.\//, '')] = { desc, date, author };
  }
  return map;
}

function svgTitle(text) {
  const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}

const own = (map, key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);
const text = (v) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

function voterOf(vote, stem, N) {
  if (vote.voter) return text(vote.voter);
  const i = stem.lastIndexOf('-');
  if (i > 0 && typeof own(N.prefixes, stem.slice(i + 1)) === 'string') return own(N.prefixes, stem.slice(i + 1));
  if (own(N.fromCounts, stem) === 1) return own(N.names, stem);
  return stem;
}

/** Scores are 1..5 (gallery/votes/README.md); anything else counts as no score. */
function score(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

module.exports = {
  provides: {
    gallery: async (ctx) => {
      const N = await ctx.get('names');
      const readme = (await ctx.repo.exists('gallery/README.md')) ? await ctx.repo.readText('gallery/README.md') : '';
      const lines = parseReadme(readme);
      const files = await ctx.repo.walk('gallery', (e) => IMG.test(e.name) && !e.path.startsWith('gallery/votes/'));

      const votes = {};
      for (const dir of await ctx.repo.listDir('gallery/votes')) {
        if (!dir.dir) continue;
        const byVoter = new Map();
        for (const f of await ctx.repo.listDir(dir.path)) {
          if (f.dir || !f.name.endsWith('.json')) continue;
          try {
            const v = await ctx.repo.readJson(f.path);
            const stem = f.name.replace(/\.json$/, '');
            byVoter.set(voterOf(v, stem, N), {
              voter: voterOf(v, stem, N),
              score: score(v.score),
              reason: text(v.reason),
              date: v.date ? text(v.date) : null,
              file: f.path,
            });
          } catch (e) {
            ctx.log.warn(`[gallery] bad vote ${f.path}: ${e.message}`);
          }
        }
        votes[dir.name] = [...byVoter.values()];
      }

      const pieces = [];
      for (const f of files) {
        const rel = f.path.replace(/^gallery\//, '');
        const info = lines[rel] || {};
        let title = null;
        if (/\.svg$/i.test(f.name)) {
          try { title = svgTitle(await ctx.repo.readText(f.path)); } catch { /* unreadable */ }
        }
        const key = pieceKey(f.path);
        const v = votes[key] || [];
        const scores = v.map((x) => x.score).filter((s) => s);
        const shiritori = f.name.match(/^shiritori-(\d+)-(.+)\.svg$/);
        pieces.push({
          key,
          path: f.path,
          name: f.name,
          folder: rel.includes('/') ? rel.split('/')[0] : '',
          kind: f.name.split('.').pop().toLowerCase(),
          size: f.size,
          tooLarge: /\.svg$/i.test(f.name) && f.size > 50 * 1024,
          title: (info.desc && info.desc.split('。')[0]) || title || key,
          svgTitle: title,
          desc: info.desc || '',
          date: info.date || null,
          author: info.author || null,
          mtimeMs: f.mtimeMs,
          shiritori: shiritori ? { n: Number(shiritori[1]), word: shiritori[2] } : null,
          votes: v,
          avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
        });
      }
      const orphanVotes = Object.keys(votes).filter((k) => !pieces.some((p) => p.key === k));
      return { pieces, orphanVotes };
    },
  },
};
