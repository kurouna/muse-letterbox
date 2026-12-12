// スレッド: reply chains read as one conversation. Above the letters, a lane
// diagram: one lane per participant, one dot per letter in arrival order,
// arcs for replies. Works for 2 or 40 participants (the lane area scrolls).
// Route: #/threads/<root-id>?at=<letter-id>&mode=flow|tree

const LANE_H = 26;
const STEP = 22;

export default {
  mount(ctx) {
    const { app } = ctx;
    const { h, svg, mount, clear, selectList, letterCard, avatar, searchField, segmented, colorOf, fmt, empty } = app.ui;
    const state = {
      root: ctx.params.path[0] || null,
      at: ctx.params.query.at || null,
      mode: ctx.params.query.mode || 'flow',
      q: '',
      person: '',
      minSize: 2,
    };
    let data = null;
    let byId = new Map();

    const reader = h('div.pane-reader');
    const count = h('div.pane-count');
    const pf = app.ui.personFilter({ onChange: (v) => { state.person = v; apply(); } });
    const list = selectList({
      key: (t) => t.root,
      keys: ctx.keys,
      render: (t) => {
        const root = byId.get(t.root) || byId.get(t.first);
        return h('div.trow',
          h('div.trow-top',
            h('span.trow-faces', t.people.slice(0, 5).map((p) => avatar(p, { size: 'sm' })),
              t.people.length > 5 ? h('span.trow-more', `+${t.people.length - 5}`) : null),
            h('span.grow'),
            h('span.trow-count', `${t.count} 通`)),
          h('div.trow-title', root ? fmt.gist(root, 64) : t.root),
          h('div.trow-meta', h('span.mono', `${t.first}…${t.last}`), h('span.grow'),
            t.lastDate ? h('span', fmt.shortDate(t.lastDate)) : null));
      },
      onSelect: (t, { user }) => {
        if (state.root !== t.root) state.at = null;
        state.root = t.root;
        show(t);
        if (user) app.router.patch({ path: [t.root], query: { at: '' } });
      },
      emptyText: '該当するスレッドはありません',
    });
    const tools = h('div.pane-tools',
      searchField({ placeholder: 'スレッドを絞り込み', onInput: (v) => { state.q = v; apply(); } }),
      segmented([{ value: 2, label: '往復あり' }, { value: 1, label: '単発も' }, { value: 10, label: '10通以上' }],
        state.minSize, (v) => { state.minSize = Number(v); apply(); }),
      pf.el, count);
    mount(ctx.el, h('div.split.wide-list', h('div.pane-list', tools, list.el), reader));

    function apply() {
      const q = state.q.trim().toLowerCase();
      const items = data.threads.filter((t) => t.count >= state.minSize
        && (!state.person || t.people.includes(state.person))
        && (!q || t.letters.some((id) => { const l = byId.get(id); return l && fmt.haystack(l).includes(q); })));
      count.textContent = `${items.length} 本`;
      const sel = items.some((t) => t.root === state.root) ? state.root : items[0]?.root;
      list.setItems(items, sel);
      if (sel) list.select(sel); else mount(reader, empty('スレッドがありません'));
    }

    function lanes(t, letters) {
      const people = [];
      for (const l of letters) if (!people.includes(l.person)) people.push(l.person);
      const idx = new Map(letters.map((l, i) => [l.id || l.key, i]));
      const width = Math.max(320, letters.length * STEP + 40);
      const height = people.length * LANE_H + 12;
      const y = (p) => people.indexOf(p) * LANE_H + LANE_H / 2 + 6;
      const x = (i) => 20 + i * STEP;
      const chart = svg('svg', { class: 'lanes-svg', width, height, viewBox: `0 0 ${width} ${height}` },
        people.map((p, i) => svg('rect', { x: 0, y: i * LANE_H + 6, width, height: LANE_H, class: i % 2 ? 'lane odd' : 'lane' })),
        letters.map((l, i) => {
          const parentI = idx.get(l.inReplyTo);
          if (parentI === undefined) return null;
          const p = letters[parentI];
          const x1 = x(parentI); const y1 = y(p.person); const x2 = x(i); const y2 = y(l.person);
          const mid = (x1 + x2) / 2;
          return svg('path', { d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`, class: 'arc', style: { stroke: colorOf(l.person) } });
        }),
        letters.map((l, i) => svg('circle', {
          cx: x(i), cy: y(l.person), r: l.questions.length ? 5.5 : 4.5,
          class: ['dot', (l.questionState || []).some((q) => q.open) ? 'open' : '', state.at === l.id ? 'at' : ''].join(' '),
          style: { fill: colorOf(l.person) }, dataset: { id: l.id || l.key },
          onclick: () => focus(l.id || l.key, true),
        }, svg('title', { text: `${l.id} ${l.person} → ${l.recipient}\n${fmt.gist(l, 60)}` }))));
      return h('div.lanes',
        h('div.lanes-names', people.map((p) => h('div.lane-name', { style: { height: `${LANE_H}px`, '--c': colorOf(p) } }, avatar(p, { size: 'sm' }), h('span', p)))),
        h('div.lanes-scroll', chart));
    }

    function treeOrder(t, letters) {
      const set = new Map(letters.map((l) => [l.id || l.key, l]));
      const out = [];
      const visit = (l, d) => {
        out.push({ l, d });
        for (const cid of l.children || []) { const c = set.get(cid); if (c) visit(c, d + 1); }
      };
      const roots = letters.filter((l) => !l.inReplyTo || !set.has(l.inReplyTo));
      roots.forEach((r) => visit(r, 0));
      return out;
    }

    let shownRoot = null;
    function show(t) {
      const top = reader.scrollTop;
      const same = shownRoot === t.root;
      shownRoot = t.root;
      const letters = t.letters.map((id) => byId.get(id)).filter(Boolean);
      ctx.setSubtitle(`${t.first}…${t.last} · ${t.count} 通 · ${t.people.length} 人`);
      const body = h('div.thread-letters');
      const rows = state.mode === 'tree' ? treeOrder(t, letters) : letters.map((l) => ({ l, d: 0 }));
      for (const { l, d } of rows) {
        const card = letterCard(l, { app, byId, compact: false, fresh: app.fresh.has(l.key), onFocus: () => focus(l.id || l.key, false) });
        if (d) card.style.marginLeft = `${Math.min(d, 8) * 18}px`;
        body.append(card);
      }
      mount(reader, h('div.reader-inner.thread-reader',
        h('div.thread-head',
          h('div.thread-title', `スレッド ${t.root}`),
          h('div.thread-stats', `${t.count} 通 · ${t.people.length} 人 · 問い ${t.questions}`,
            t.firstDate ? ` · ${fmt.shortDate(t.firstDate)}〜${fmt.shortDate(t.lastDate)}` : ''),
          h('span.grow'),
          segmented([{ value: 'flow', label: '到着順' }, { value: 'tree', label: 'ツリー' }], state.mode,
            (v) => { state.mode = v; app.router.patch({ query: { mode: v === 'flow' ? '' : v } }); show(t); })),
        t.count > 1 ? lanes(t, letters) : null,
        body));
      if (same) { reader.scrollTop = top; if (state.at) focus(state.at, false); }
      else if (state.at) requestAnimationFrame(() => focus(state.at, false));
      else reader.scrollTop = 0;
    }

    function focus(id, scroll) {
      state.at = id;
      reader.querySelectorAll('.letter.focus').forEach((c) => c.classList.remove('focus'));
      reader.querySelectorAll('.dot.at').forEach((c) => c.classList.remove('at'));
      const card = reader.querySelector(`.letter[data-id="${CSS.escape(id)}"]`);
      card?.classList.add('focus');
      reader.querySelector(`.dot[data-id="${CSS.escape(id)}"]`)?.classList.add('at');
      if (card && scroll !== false) card.scrollIntoView({ block: 'start', behavior: app.ui.motion() });
      else if (card && scroll === false && !card.matches(':hover')) card.scrollIntoView({ block: 'start' });
    }

    function stepLetter(delta) {
      const t = data.threads.find((x) => x.root === state.root);
      if (!t) return;
      const ids = state.mode === 'tree'
        ? treeOrder(t, t.letters.map((id) => byId.get(id)).filter(Boolean)).map((r) => r.l.id || r.l.key)
        : t.letters;
      const i = ids.indexOf(state.at);
      const next = ids[Math.max(0, Math.min(ids.length - 1, i + delta))];
      if (next) focus(next, true);
    }
    ctx.keys('n', () => stepLetter(1), { desc: 'スレッド内の次の手紙' });
    ctx.keys('p', () => stepLetter(-1), { desc: 'スレッド内の前の手紙' });
    ctx.keys('m', () => { state.mode = state.mode === 'flow' ? 'tree' : 'flow'; const t = data.threads.find((x) => x.root === state.root); if (t) show(t); }, { desc: '到着順 ⇄ ツリー' });

    ctx.watch(['letters'], ({ letters }) => {
      data = letters;
      byId = new Map(letters.letters.map((l) => [l.id || l.key, l]));
      pf.setPeople(letters.people.filter((p) => p.sent));
      // A root given in the URL may be a single letter: widen the size filter.
      const want = data.threads.find((t) => t.root === state.root);
      if (want && want.count < state.minSize) state.minSize = 1;
      apply();
    });

    return {
      route(params) {
        const root = params.path[0];
        if (params.query.at) state.at = params.query.at;
        if (root && root !== state.root) {
          state.root = root;
          const t = data?.threads.find((x) => x.root === root);
          if (t && t.count < state.minSize) state.minSize = 1;
          if (data) apply();
        } else if (params.query.at) {
          focus(params.query.at, true);
        }
      },
    };
  },
};
