// 庭: small things placed in garden/ (poems, notes, seeds).

export default {
  handlesPath: (p) => /^garden\/[^/]+\.md$/.test(p),
  openPath: (app, p) => app.go('garden', [p.split('/').pop().replace(/\.md$/, '')]),

  mount(ctx) {
    const { app } = ctx;
    const { h, docBrowser } = app.ui;
    let browser = null;
    ctx.watch(['garden'], ({ garden }) => {
      const items = garden.docs.map((d) => ({ ...d, excerpt: d.text.replace(/^\s*#.*$/m, '').trim().split(/\n\s*\n/)[0] || '' }));
      if (browser) { browser.setItems(items); return; }
      browser = docBrowser(ctx, {
        items,
        placeholder: '庭を探す',
        row: (it) => h('div.drow',
          h('div.drow-title', it.readme ? '🌱 ' : '', it.title),
          h('div.drow-meta.garden-excerpt', it.excerpt.replace(/\s+/g, ' ').slice(0, 60))),
        head: (it) => h('div.doc-head.garden-head', h('h1', it.title),
          h('div.doc-meta', it.date ? h('span', it.date) : null, h('span.mono', it.path))),
      });
    });
  },
};
