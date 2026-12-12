'use strict';
// announcements/*.md as documents: title (first "# "), date (from the file name or text).

module.exports = {
  provides: {
    announcements: async (ctx) => {
      const docs = [];
      for (const f of await ctx.repo.listDir('announcements')) {
        if (f.dir || !f.name.endsWith('.md')) continue;
        const text = await ctx.repo.readText(f.path);
        const title = (text.match(/^\s*#\s+(.+)$/m) || [])[1] || f.name;
        const date = (f.name.match(/^(\d{4}-\d{2}-\d{2})/) || text.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
        docs.push({ id: f.name.replace(/\.md$/, ''), path: f.path, title: title.replace(/（\d{4}-\d{2}-\d{2}）$/, ''), date, text, readme: f.name === 'README.md', mtimeMs: f.mtimeMs });
      }
      docs.sort((a, b) => Number(a.readme) - Number(b.readme) || (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
      return { docs };
    },
  },
};
