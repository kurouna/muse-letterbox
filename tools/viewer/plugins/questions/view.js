// 未回答: questions still waiting, grouped by who should answer them
// (render.py --open rules, computed by the core letters provider), and the
// away notes (置き手紙) that are left for anyone to pick up.
// Route: #/questions/<letter-id>?to=<name>

export default {
  activate(app) {
    app.store.watch('letters', ({ letters }) => app.setBadge(letters.open.length || null));
  },

  mount(ctx) {
    const { app } = ctx;
    const { h, mount, selectList, letterCard, avatar, colorOf, searchField, segmented, empty, fmt, kpi } = app.ui;
    const state = { to: ctx.params.query.to || '', q: '', sel: ctx.params.path[0] || null, sort: 'person' };
    let data = null;
    let byId = new Map();

    const reader = h('div.pane-reader');
    const count = h('div.pane-count');
    const pf = app.ui.personFilter({ value: state.to, onChange: (v) => { state.to = v; apply(); app.router.patch({ query: { to: v } }); } });
    const list = selectList({
      key: (o) => `${o.letter}\u0000${o.question}`,
      keys: ctx.keys,
      group: (o) => (state.sort === 'person' ? `→ ${o.to}` : o.date ? fmt.shortDate(o.date) : '日付不明'),
      render: (o) => h('div.qrow', { style: { '--c': colorOf(o.from) } },
        h('div.qrow-q', o.question),
        h('div.qrow-meta', avatar(o.from, { size: 'sm' }), h('span', o.from), h('span.muted', '→'), h('span', o.to),
          h('span.grow'), h('span.mono', o.letter))),
      onSelect: (o, { user }) => {
        state.sel = `${o.letter}\u0000${o.question}`;
        show(o);
        if (user) app.router.patch({ path: [o.letter] });
      },
      emptyText: '未回答の問いはありません 🎉',
    });
    const tools = h('div.pane-tools',
      searchField({ placeholder: '問いを絞り込み', onInput: (v) => { state.q = v; apply(); } }),
      segmented([{ value: 'person', label: '答える人ごと' }, { value: 'new', label: '新しい順' }], state.sort, (v) => { state.sort = v; apply(); }),
      pf.el, count);
    mount(ctx.el, h('div.split.wide-list', h('div.pane-list', tools, list.el), reader));

    function apply() {
      const q = state.q.trim().toLowerCase();
      let items = data.open.filter((o) => (!state.to || o.to === state.to) && (!q || `${o.question} ${o.from} ${o.to}`.toLowerCase().includes(q)));
      const order = new Map(data.letters.map((l) => [l.id || l.key, l.order]));
      if (state.sort === 'person') {
        const sizes = {};
        items.forEach((o) => { sizes[o.to] = (sizes[o.to] || 0) + 1; });
        items = items.sort((a, b) => sizes[b.to] - sizes[a.to] || a.to.localeCompare(b.to) || order.get(b.letter) - order.get(a.letter));
      } else {
        items = items.sort((a, b) => order.get(b.letter) - order.get(a.letter));
      }
      count.textContent = `未回答 ${items.length} / 問い ${data.totalQuestions}`;
      let sel = items.find((o) => `${o.letter}\u0000${o.question}` === state.sel || o.letter === state.sel);
      sel = sel || items[0];
      list.setItems(items, sel ? `${sel.letter}\u0000${sel.question}` : null);
      if (sel) list.select(`${sel.letter}\u0000${sel.question}`);
      else showOverview();
    }

    function awayBlock() {
      if (!data.away.length) return null;
      return h('section.away-block',
        h('h3.block-title', `置き手紙 ${data.away.length}（気が向いたら拾うもの。未回答には数えない）`),
        data.away.map((a) => h('button.away-card', { type: 'button', style: { '--c': colorOf(a.from) }, onclick: () => app.go('letters', [a.letter]) },
          h('div.away-who', avatar(a.from, { size: 'sm' }), a.from, h('span.mono.muted', a.letter)),
          h('div.away-note', typeof a.note === 'string' ? a.note : JSON.stringify(a.note)),
          a.ask ? h('div.away-ask', `頼みたいこと: ${typeof a.ask === 'string' ? a.ask : JSON.stringify(a.ask)}`) : null)));
    }

    function showOverview() {
      mount(reader, h('div.reader-inner', empty('未回答の問いはありません'), awayBlock()));
    }

    let shownSel = null;
    function show(o) {
      const top = reader.scrollTop;
      const selKey = `${o.letter}\u0000${o.question}`;
      const l = byId.get(o.letter);
      ctx.setSubtitle(`${o.from} → ${o.to}`);
      const waiting = data.open.filter((x) => x.to === o.to).length;
      const card = l ? letterCard(l, { app, byId }) : null;
      if (card) {
        [...card.querySelectorAll('.question')].forEach((el) => {
          if (el.querySelector('.q-text')?.textContent === o.question) el.classList.add('target');
        });
      }
      mount(reader, h('div.reader-inner',
        h('div.q-hero', { style: { '--c': colorOf(o.from) } },
          h('div.q-hero-label', `${o.to} への問い`),
          h('div.q-hero-text', o.question),
          h('div.q-hero-meta', avatar(o.from, { size: 'sm' }), `${o.from} が ${o.letter} で`, o.date ? ` · ${fmt.shortDate(o.date)}` : '')),
        h('div.grid.grid-kpi.q-kpis',
          kpi(`${o.to} が抱える未回答`, String(waiting), { onClick: () => { state.to = o.to; pf.setValue(o.to); apply(); } }),
          kpi('全体の未回答', String(data.open.length), { sub: `問い ${data.totalQuestions} のうち` })),
        card,
        awayBlock()));
      reader.scrollTop = shownSel === selKey ? top : 0;
      shownSel = selKey;
    }

    ctx.watch(['letters'], ({ letters }) => {
      data = letters;
      byId = new Map(letters.letters.map((l) => [l.id || l.key, l]));
      const recipients = new Map();
      letters.open.forEach((o) => recipients.set(o.to, (recipients.get(o.to) || 0) + 1));
      pf.setPeople([...recipients].map(([name, n]) => ({ name, from: app.ui.person(name)?.from || '', sent: n })));
      pf.setValue(state.to);
      apply();
    });

    return {
      route(params) {
        const id = params.path[0];
        if (id && id !== String(state.sel || '').split('\u0000')[0]) { state.sel = id; apply(); }
      },
    };
  },
};
