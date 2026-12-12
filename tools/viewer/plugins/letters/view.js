// 手紙: every letter in arrival order (newest first), filters on the left,
// the letter and its surroundings (what it replies to, what replied) on the right.
// Route: #/letters/<id>?q=<text>&p=<person>&f=<all|questions|open|away>

const FILTERS = [
  { value: 'all', label: 'すべて' },
  { value: 'questions', label: '問いあり' },
  { value: 'open', label: '未回答' },
  { value: 'away', label: '置き手紙' },
];

// A repeated ID (two letters merged together) keeps the first under its ID
// — as render.py does — and the later one is reached by its file#line key.
const keyOf = (l) => (l.duplicate || !l.id ? l.key : l.id);

export default {
  activate(app) {
    const update = (data) => app.slots && statusEl && (statusEl.textContent = `手紙 ${data.letters.length} 通 · スレッド ${data.threads.length} · 人 ${data.people.filter((p) => p.sent).length}`);
    const statusEl = app.ui.h('span.status-item', '');
    app.slots.add('status-left', statusEl, { order: 10 });
    app.store.watch('letters', ({ letters }) => update(letters));

    // Palette: jump to a letter by ID or words in it.
    app.palette.source((q) => {
      const data = app.data.peek('letters');
      if (!data) return [];
      const out = [];
      const up = q.toUpperCase();
      for (const l of data.letters) {
        const idHit = l.id && l.id.toUpperCase() === up ? 5 : l.id && l.id.toUpperCase().startsWith(up) ? 3 : 0;
        const textHit = !idHit && q.length >= 2 && app.ui.fmt.haystack(l).includes(q) ? 1 : 0;
        if (!idHit && !textHit) continue;
        out.push({
          score: idHit || textHit,
          section: '手紙',
          title: `${l.id || '—'}  ${l.person} → ${l.recipient}`,
          subtitle: app.ui.fmt.gist(l, 60),
          color: app.ui.colorOf(l.person),
          run: () => app.go('letters', [keyOf(l)]),
        });
        if (out.length > 40) break;
      }
      return out;
    });
  },

  handlesPath: (path) => /^(inbox|outbox)\/[^/]+\.jsonl$/.test(path),
  openPath(app, path) {
    const data = app.data.peek('letters');
    const l = data?.letters.find((x) => x.file === path);
    if (l) app.go('letters', [keyOf(l)]);
  },

  mount(ctx) {
    const { app } = ctx;
    const { h, mount, selectList, letterCard, letterRow, searchField, segmented, empty, fmt, icon, ICONS, colorOf } = app.ui;
    const state = {
      q: ctx.params.query.q || '',
      person: ctx.params.query.p || '',
      filter: ctx.params.query.f || 'all',
      id: ctx.params.path[0] || null,
    };
    let data = null;
    let byId = new Map();
    let shownKey = null;

    const reader = h('div.pane-reader');
    const count = h('div.pane-count');
    const pf = app.ui.personFilter({ value: state.person, onChange: (v) => { state.person = v; apply(true); } });
    const list = selectList({
      key: (l) => keyOf(l),
      render: (l) => letterRow(l, { fresh: app.fresh.has(l.key) }),
      group: (l) => (l.date ? `${fmt.shortDate(l.date)}（${fmt.weekday(l.date)}）` : '日付不明'),
      onSelect: (l, { user }) => {
        state.id = keyOf(l);
        showLetter(l);
        if (user) app.router.patch({ path: [state.id] });
      },
      keys: ctx.keys,
      emptyText: '条件に合う手紙はありません',
    });

    const tools = h('div.pane-tools',
      searchField({ placeholder: '手紙を絞り込み（本文・ID・名前）', value: state.q, onInput: (v) => { state.q = v; apply(true); } }),
      segmented(FILTERS, state.filter, (v) => { state.filter = v; apply(true); }),
      pf.el,
      count);

    mount(ctx.el, h('div.split', h('div.pane-list', tools, list.el), reader));

    function matches(l) {
      if (state.person && l.person !== state.person && l.recipient !== state.person) return false;
      if (state.filter === 'questions' && !l.questions.length) return false;
      if (state.filter === 'open' && !(l.questionState || []).some((q) => q.open)) return false;
      if (state.filter === 'away' && l.intent !== 'away') return false;
      if (state.q && !fmt.haystack(l).includes(state.q.toLowerCase())) return false;
      return true;
    }

    function drawChips() {
      pf.setPeople(data.people.filter((p) => p.sent));
      pf.setValue(state.person);
    }

    function apply(user = false) {
      const items = data.letters.filter(matches).reverse();
      count.textContent = `${items.length} 通${items.length !== data.letters.length ? ` / ${data.letters.length}` : ''}`;
      const sel = items.some((l) => keyOf(l) === state.id) ? state.id : null;
      list.setItems(items, sel);
      if (sel) list.select(sel);
      else if (items.length && !state.id) list.select(keyOf(items[0]));
      else if (!sel && state.id && byId.has(state.id)) showLetter(byId.get(state.id));
      if (user) app.router.patch({ query: { q: state.q, p: state.person, f: state.filter === 'all' ? '' : state.filter } });
    }

    function contextChain(l) {
      const chain = [];
      let cur = l;
      const seen = new Set();
      while (cur.inReplyTo && byId.has(cur.inReplyTo) && !seen.has(cur.inReplyTo) && chain.length < 3) {
        seen.add(cur.inReplyTo);
        cur = byId.get(cur.inReplyTo);
        chain.unshift(cur);
      }
      return chain;
    }

    function showLetter(l) {
      const top = reader.scrollTop;
      ctx.setSubtitle(`${l.id || ''} · ${l.person} → ${l.recipient}`);
      const before = contextChain(l);
      const after = (l.children || []).map((id) => byId.get(id)).filter(Boolean);
      const threadSize = data.threads.find((t) => t.root === l.thread)?.count || 1;
      mount(reader, h('div.reader-inner',
        before.length ? h('div.ctx-before',
          h('div.ctx-label', '返信元'),
          before.map((p) => h('button.ctx-mini', { type: 'button', style: { '--c': colorOf(p.person) }, onclick: () => app.go('letters', [p.id]) },
            h('span.ctx-id', p.id), h('span.ctx-who', p.person), h('span.ctx-gist', fmt.gist(p, 70))))) : null,
        letterCard(l, { app, byId, fresh: app.fresh.has(l.key) }),
        after.length ? h('div.ctx-after',
          h('div.ctx-label', `返信 ${after.length}`),
          after.map((c) => h('button.ctx-mini', { type: 'button', style: { '--c': colorOf(c.person) }, onclick: () => app.go('letters', [keyOf(c)]) },
            h('span.ctx-id', c.id), h('span.ctx-who', c.person), h('span.ctx-gist', fmt.gist(c, 70))))) : null,
        threadSize > 1 ? h('button.btn.thread-link', { type: 'button', onclick: () => app.go('threads', [l.thread], { at: l.id }) },
          icon(ICONS.reply, { size: 15 }), `スレッド全体を読む（${threadSize} 通）`) : null));
      // A data refresh redraws the same letter: keep the reading position.
      reader.scrollTop = shownKey === l.key ? top : 0;
      shownKey = l.key;
    }

    ctx.keys('n', () => list.move(1), { desc: '次の手紙' });
    ctx.keys('p', () => list.move(-1), { desc: '前の手紙' });
    ctx.keys('u', () => { const l = byId.get(state.id); if (l?.inReplyTo) app.go('letters', [l.inReplyTo]); }, { desc: '返信元へ' });
    ctx.keys('t', () => { const l = byId.get(state.id); if (l) app.go('threads', [l.thread], { at: l.id }); }, { desc: 'スレッドで読む' });
    ctx.keys('x', () => { state.person = ''; state.q = ''; state.filter = 'all'; drawChips(); apply(true); ctx.el.querySelector('.search-input').value = ''; }, { desc: '絞り込みを解除' });

    ctx.watch(['letters'], ({ letters }) => {
      data = letters;
      byId = new Map(letters.letters.map((l) => [keyOf(l), l]));
      for (const l of letters.letters) if (l.id && !byId.has(l.id)) byId.set(l.id, l);
      drawChips();
      apply();
      if (!data.letters.length) mount(reader, empty('手紙はまだありません'));
    });
    ctx.onDispose(app.bus.on('fresh:changed', () => data && apply()));

    return {
      route(params) {
        const id = params.path[0];
        if (id && id !== state.id && byId.has(id)) {
          state.id = id;
          if (!list.items().some((l) => keyOf(l) === id)) {
            state.person = ''; state.q = ''; state.filter = 'all';
            ctx.el.querySelector('.search-input').value = '';
            drawChips(); apply();
          } else {
            list.select(id);
          }
        }
      },
    };
  },
};
