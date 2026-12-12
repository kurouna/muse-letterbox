// お知らせ: announcements/*.md, newest first. Unread ones (never opened in
// this viewer) are counted on the rail badge.

const SEEN_KEY = 'lb.announcements.seen';
const seen = () => new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
const markSeen = (id) => { const s = seen(); s.add(id); localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); };

export default {
  activate(app) {
    app.store.watch('announcements', ({ announcements }) => {
      const s = seen();
      // First run: everything that exists now counts as read.
      if (!localStorage.getItem(SEEN_KEY)) {
        localStorage.setItem(SEEN_KEY, JSON.stringify(announcements.docs.map((d) => d.id)));
        return;
      }
      app.setBadge(announcements.docs.filter((d) => !d.readme && !s.has(d.id)).length);
    });
  },

  handlesPath: (p) => /^announcements\/[^/]+\.md$/.test(p),
  openPath: (app, p) => app.go('announcements', [p.split('/').pop().replace(/\.md$/, '')]),

  mount(ctx) {
    const { app } = ctx;
    const { h, fmt, docBrowser } = app.ui;
    let browser = null;
    ctx.watch(['announcements'], ({ announcements }) => {
      const s = seen();
      const items = announcements.docs.map((d) => ({ ...d, unread: !d.readme && !s.has(d.id) }));
      if (browser) { browser.setItems(items); return; }
      browser = docBrowser(ctx, {
        items,
        placeholder: 'お知らせを検索',
        group: (it) => (it.readme ? '案内' : it.date ? `${fmt.shortDate(it.date)}（${fmt.weekday(it.date)}）` : '日付なし'),
        row: (it) => h('div.drow',
          h('div.drow-title', it.unread ? h('span.unread-dot') : null, it.title),
          h('div.drow-meta', h('span.mono', it.path.split('/').pop()))),
        head: (it) => {
          markSeen(it.id);
          const docs = app.data.peek('announcements')?.docs || announcements.docs;
          const left = docs.filter((d) => !d.readme && !seen().has(d.id)).length;
          app.setBadge(left);
          return h('div.doc-head', h('h1', it.title),
            h('div.doc-meta', it.date ? h('span', `${fmt.shortDate(it.date)}（${fmt.weekday(it.date)}）`) : null));
        },
      });
    });
  },
};
