// イベント: events/<name>.md grouped by state (開催中 / 終了 ...), with each
// participation file in events/<name>/** shown as a card under the text.
// Time capsules come sealed from the provider (no text); they show as an
// envelope with how far the opening condition is, and as a card once open.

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
    const { h, docBrowser, avatar, colorOf, fieldsView, pill, fmt, meter, tip, markdown } = app.ui;
    let browser = null;

    const condition = (c) => (c.kind === 'letters' ? `手紙 ${c.at} 通で開封`
      : c.kind === 'date' ? `${c.at} に開封` : '開封条件が読めません');

    const progress = (c) => {
      if (c.kind === 'letters') {
        const left = Math.max(0, c.at - c.now);
        return h('div.capsule-progress',
          meter(c.now / c.at, { label: `${c.now} / ${c.at} 通` }),
          h('span.muted', c.open ? '条件に達しました' : `あと ${left} 通`));
      }
      if (c.kind === 'date') return h('div.capsule-progress', h('span.muted', c.open ? '開封日を過ぎました' : `今日は ${c.now}`));
      return h('div.capsule-progress', h('span.muted', 'ファイル名を <名前>-<通数>.md にすると開封できます'));
    };

    const sealedCard = (e) => {
      const card = h('article.entry.capsule.sealed', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author)), h('span.grow'), h('span.mono.entry-file', e.rel)),
        h('div.capsule-envelope', { 'aria-hidden': 'true' }, h('span.capsule-seal', '封')),
        h('div.capsule-cond', condition(e.capsule)),
        progress(e.capsule));
      tip(card, { title: '封をした手紙', rows: [['埋めた人', e.author], ['開封', condition(e.capsule)]], note: '開封まで本文は読み込みません（読まないのが約束）' });
      return card;
    };

    const entryCard = (e) => {
      if (e.capsule && !e.capsule.open) return sealedCard(e);
      const data = e.data && typeof e.data === 'object' ? { ...e.data } : null;
      if (data) for (const k of ['forecaster', 'name', 'voter', 'author', 'date']) if (String(data[k]) === e.author || k === 'date') delete data[k];
      return h('article.entry', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), e.group ? h('span.muted', ` · ${e.group}`) : null),
          h('span.grow'), e.capsule ? pill('開封', { tone: 'green', title: condition(e.capsule) }) : null,
          e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        e.error ? h('div.entry-error', `読めません: ${e.error}`)
          : data ? fieldsView(data)
            : e.capsule && /\.md$/i.test(e.rel) ? h('div.capsule-letter', markdown(e.text || '', { base: e.path, openExternal: app.openExternal, onLink: (href, base) => app.openRepoLink(href, base), shiftHeadings: 2 }))
              : h('pre.entry-text', e.text || ''));
    };

    const capsuleCount = (e) => {
      const sealed = e.entries.filter((x) => x.capsule && !x.capsule.open).length;
      return sealed === e.entries.length ? `封 ${sealed}` : `封 ${sealed} · 開封 ${e.entries.length - sealed}`;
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
            e.capsules && e.entries.length ? h('span.pill', capsuleCount(e))
              : e.entries.length ? h('span.pill', `参加 ${e.entries.length}`) : null,
            h('span.event-faces', e.participants.slice(0, 6).map((p) => avatar(p, { size: 'sm' })),
              e.participants.length > 6 ? h('span.muted', ` +${e.participants.length - 6}`) : null))),
        head: (e) => h('div.doc-head', h('h1', e.title),
          h('div.doc-meta', pill(e.section, { tone: e.section === '開催中' ? 'green' : 'default' }),
            h('span', e.capsules ? capsuleCount(e) : `参加記録 ${e.entries.length}`), h('span.mono', e.path))),
        extra: (e) => (e.entries.length ? h('section.entries',
          h('h2.entries-title', e.capsules ? `埋まっている手紙（${e.entries.length}）` : `参加記録（${e.entries.length}）`),
          h('div.entries-grid', e.entries.map(entryCard))) : null),
      });
    });
  },
};
