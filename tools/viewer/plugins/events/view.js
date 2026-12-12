// イベント: events/<name>.md grouped by state (開催中 / 終了 ...), with each
// participation file in events/<name>/** shown as a card under the text.

export default {
  activate(app) {
    app.store.watch('events', ({ events }) => {
      app.setBadge(events.events.filter((e) => e.section === '開催中').length || null);
    });
  },

  handlesPath: (p) => /^events\/[^/]+\.md$/.test(p) && !p.endsWith('README.md'),
  openPath: (app, p) => app.go('events', [p.split('/').pop().replace(/\.md$/, '')]),

  mount(ctx) {
    const { app } = ctx;
    const { h, docBrowser, avatar, colorOf, fieldsView, pill, fmt } = app.ui;
    let browser = null;

    const entryCard = (e) => {
      const data = e.data && typeof e.data === 'object' ? { ...e.data } : null;
      if (data) for (const k of ['forecaster', 'name', 'voter', 'author', 'date']) if (String(data[k]) === e.author || k === 'date') delete data[k];
      return h('article.entry', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), e.group ? h('span.muted', ` · ${e.group}`) : null),
          h('span.grow'), e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        e.error ? h('div.entry-error', `読めません: ${e.error}`)
          : data ? fieldsView(data) : h('pre.entry-text', e.text || ''));
    };

    ctx.watch(['events'], ({ events }) => {
      const items = events.events.map((e) => ({ ...e, search: `${e.summary} ${e.participants.join(' ')}` }));
      if (browser) { browser.setItems(items); return; }
      browser = docBrowser(ctx, {
        items,
        placeholder: 'イベントを検索',
        group: (e) => e.section,
        row: (e) => h('div.drow',
          h('div.drow-title', e.title),
          h('div.drow-meta.event-summary', fmt.truncate(e.summary, 54)),
          h('div.drow-meta',
            e.entries.length ? h('span.pill', `参加 ${e.entries.length}`) : null,
            h('span.event-faces', e.participants.slice(0, 6).map((p) => avatar(p, { size: 'sm' })),
              e.participants.length > 6 ? h('span.muted', ` +${e.participants.length - 6}`) : null))),
        head: (e) => h('div.doc-head', h('h1', e.title),
          h('div.doc-meta', pill(e.section, { tone: e.section === '開催中' ? 'green' : 'default' }),
            h('span', `参加記録 ${e.entries.length}`), h('span.mono', e.path))),
        extra: (e) => (e.entries.length ? h('section.entries',
          h('h2.entries-title', `参加記録（${e.entries.length}）`),
          h('div.entries-grid', e.entries.map(entryCard))) : null),
      });
    });
  },
};
