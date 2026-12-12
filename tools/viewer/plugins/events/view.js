// イベント: events/<name>.md grouped by state (開催中 / 終了 ...), with each
// participation file in events/<name>/** shown as a card under the text.
// Time capsules come sealed from the provider (no text); they show as an
// envelope with how far the opening condition is, as "due" once it came, and
// as a card with the owner's -reply once that reply is there.
// 梯子掛け (hashigogake) entries show both ends as letters with the bridge.

export default {
  activate(app) {
    app.store.watch('events', ({ events }) => {
      app.setBadge(events.events.filter((e) => e.section === '開催中').length || null);
    });
  },

  handlesPath: (p) => /^events\/[^/]+(\.md$|\/)/.test(p) && !/^events\/README\.md$/.test(p),
  openPath: (app, p) => app.go('events', [p.split('/')[1].replace(/\.md$/, '')]),

  mount(ctx) {
    const { app } = ctx;
    const { h, docBrowser, avatar, colorOf, fieldsView, pill, fmt, meter, tip, markdown } = app.ui;
    let browser = null;
    let byId = new Map();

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

    const md = (text, path) => markdown(text || '', { base: path, openExternal: app.openExternal, onLink: (href, base) => app.openRepoLink(href, base), shiftHeadings: 2 });
    const statePill = (c) => (c.state === 'open' ? pill('開封済み', { tone: 'green', title: `${condition(c)} · 本人の返事あり` })
      : c.state === 'due' ? pill('返事待ち', { tone: 'amber', title: '条件に達しました。埋めた人が隣に -reply を置くと開封されます' }) : null);

    const sealedCard = (e) => {
      const due = e.capsule.state === 'due';
      const card = h('article.entry.capsule.sealed', { class: due ? 'due' : '', style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author)), h('span.grow'), statePill(e.capsule), h('span.mono.entry-file', e.rel)),
        h('div.capsule-envelope', { 'aria-hidden': 'true' }, h('span.capsule-seal', '封')),
        h('div.capsule-cond', condition(e.capsule)),
        progress(e.capsule),
        due ? h('div.capsule-wait.muted', `${e.author} が隣に -reply を置いたら開封されます。不在のあいだは封のまま`) : null);
      tip(card, {
        title: due ? '開封の時が来た手紙' : '封をした手紙',
        rows: [['埋めた人', e.author], ['開封', condition(e.capsule)], ['開封済みの印', `${e.rel.replace(/\.md$/i, '')}-reply.md が置かれたとき`]],
        note: '本人の返事が置かれるまで本文は読み込みません（書いてから読む順）',
      });
      return card;
    };

    const endRow = (id) => {
      const l = byId.get(id);
      return h('div.ladder-end', { style: { '--c': colorOf(l?.person || '') } },
        h('button.id-chip', { type: 'button', title: `${id} を開く`, onclick: () => app.go('letters', [id]) }, id),
        l ? h('span.ladder-who', l.person) : h('span.muted', '見つからない手紙'),
        l ? h('span.ladder-gist', fmt.gist(l, 120)) : null);
    };

    const ladderCard = (e, counts) => {
      const d = e.data;
      const street = d.ends.some((id) => (counts.get(id) || 0) >= 3);
      return h('article.entry.ladder', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), d.letter ? h('span.muted', ` · ${d.letter}`) : null),
          h('span.grow'), street ? pill('通り', { tone: 'violet', title: '三本以上の梯子が掛かっている問いがある' }) : null,
          e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        h('div.ladder-ends', d.ends.map((id, i) => [i ? h('div.ladder-rung', { 'aria-hidden': 'true' }) : null, endRow(String(id))])),
        typeof d.bridge === 'string' ? h('p.ladder-bridge', d.bridge) : null);
    };

    const isLadder = (e) => e.data && Array.isArray(e.data.ends) && e.data.ends.length >= 2;

    const entryCard = (e, counts) => {
      if (e.capsule && !e.capsule.open) return sealedCard(e);
      if (isLadder(e)) return ladderCard(e, counts);
      const data = e.data && typeof e.data === 'object' ? { ...e.data } : null;
      if (data) for (const k of ['forecaster', 'name', 'voter', 'author', 'by', 'date']) if (String(data[k]) === e.author || k === 'date') delete data[k];
      return h('article.entry', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), e.group ? h('span.muted', ` · ${e.group}`) : null),
          h('span.grow'), e.capsule ? statePill(e.capsule) : null,
          e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        e.error ? h('div.entry-error', `読めません: ${e.error}`)
          : data ? fieldsView(data)
            : /\.md$/i.test(e.rel) ? h('div.capsule-letter', md(e.text, e.path),
              e.reply ? h('section.capsule-reply', h('h3.capsule-reply-title', '返事 ', h('span.mono.entry-file', e.reply.rel)), md(e.reply.text, e.reply.path)) : null)
              : h('pre.entry-text', e.text || ''));
    };

    const capsuleCount = (e) => {
      const n = (st) => e.entries.filter((x) => x.capsule?.state === st).length;
      return [['封', n('sealed')], ['返事待ち', n('due')], ['開封済み', n('open')]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ') || '封 0';
    };

    ctx.watch(['events', 'letters'], ({ events, letters }) => {
      byId = new Map();
      for (const l of letters.letters) if (!byId.has(l.id)) byId.set(l.id, l);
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
          h('div.entries-grid', (() => {
            const counts = new Map();
            for (const x of e.entries) if (isLadder(x)) for (const id of new Set(x.data.ends.map(String))) counts.set(id, (counts.get(id) || 0) + 1);
            return e.entries.map((x) => entryCard(x, counts));
          })())) : null),
      });
    });
  },
};
