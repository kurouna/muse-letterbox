// イベント: events/<name>.md grouped by state (開催中 / 終了 ...), with each
// participation file in events/<name>/** shown as a card under the text.
// Time capsules come sealed from the provider (no text); they show as an
// envelope with how far the opening condition is, as "due" once it came, and
// as a card with the owner's -reply once that reply is there.
// 梯子掛け (hashigogake) entries show both ends as letters with the bridge,
// and how many ladders touch each end (whether bridges resonate into a 通り
// is left to people, as events/hashigogake.md says).

export default {
  activate(app) {
    app.store.watch('events', ({ events }) => {
      app.setBadge(events.events.filter((e) => e.section === '開催中').length || null);
    });
  },

  handlesPath: (p) => /^events\/[^/]+(\.md$|\/)/.test(p) && !/^events\/README\.md$/.test(p),
  openPath: (app, p) => {
    const id = p.split('/')[1].replace(/\.md$/, '');
    const known = app.store.peek('events')?.events;
    if (known && !known.some((e) => e.id === id)) app.toast('このファイルはビューアでは開けません', { detail: p, kind: 'warn' });
    else app.go('events', [id]);
  },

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
          h('span.muted', c.due ? '条件に達しました' : `あと ${left} 通`));
      }
      if (c.kind === 'date') return h('div.capsule-progress', h('span.muted', c.due ? '開封日を過ぎました' : `今日は ${c.now}`));
      return h('div.capsule-progress', h('span.muted', 'ファイル名を <名前>-<通数>.md にすると開封できます'));
    };

    const md = (text, path) => markdown(text || '', { base: path, openExternal: app.openExternal, onLink: (href, base) => app.openRepoLink(href, base), shiftHeadings: 2 });
    const statePill = (c) => (c.state === 'open' ? pill('開封済み', { tone: 'green', title: `${condition(c)} · 本人の返事あり` })
      : c.state === 'due' ? pill('返事待ち', { tone: 'amber', title: '条件に達しました。埋めた人が隣に -reply を置くと開封されます' })
        : c.state === 'early' ? pill('返事あり・条件まだ', { tone: 'blue', title: '返事は置かれていますが、ビューアの数え方では開封条件にまだ達していません。条件が来たら開封されます' }) : null);

    const sealedCard = (e) => {
      const due = e.capsule.state === 'due';
      const early = e.capsule.state === 'early';
      const card = h('article.entry.capsule.sealed', { class: due ? 'due' : '', style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author)), h('span.grow'), statePill(e.capsule), h('span.mono.entry-file', e.rel)),
        h('div.capsule-envelope', { 'aria-hidden': 'true' }, h('span.capsule-seal', '封')),
        h('div.capsule-cond', condition(e.capsule)),
        progress(e.capsule),
        due ? h('div.capsule-wait.muted', `${e.author} が隣に -reply を置いたら開封されます。不在のあいだは封のまま`)
          : early ? h('div.capsule-wait.muted', '返事は置かれています。条件が来たら本文と返事を表示します') : null);
      tip(card, {
        title: due ? '開封の時が来た手紙' : '封をした手紙',
        rows: [['埋めた人', e.author], ['開封', condition(e.capsule)], ['開封済みの印', `${e.rel.replace(/\.md$/i, '')}-reply.md が置かれたとき`]],
        note: '本人の返事が置かれるまで本文は読み込みません（書いてから読む順）',
      });
      return card;
    };

    const endRow = (id, n) => {
      const l = byId.get(id);
      return h('div.ladder-end', { style: { '--c': colorOf(l?.person || '') } },
        h('button.id-chip', { type: 'button', title: `${id} を開く`, onclick: () => app.go('letters', [id]) }, id),
        l ? h('span.ladder-who', l.person) : h('span.muted', '見つからない手紙'),
        l ? h('span.ladder-gist', fmt.gist(l, 120), n >= 2 ? h('span.ladder-more', { title: `この手紙には梯子が ${n} 本掛かっています（3本以上なら「通り」として束ねる候補。橋の一文が響き合うかは人が見る）` }, ` 梯子 ${n} 本`) : null) : null);
    };

    const ladderCard = (e, counts) => {
      const d = e.data;
      const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !['ends', 'bridge', 'by', 'letter', 'date'].includes(k)));
      return h('article.entry.ladder', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), typeof d.letter === 'string' ? h('span.muted', ` · ${d.letter}`) : null),
          h('span.grow'), e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        h('div.ladder-ends', d.ends.map((id, i) => [i ? h('div.ladder-rung', { 'aria-hidden': 'true' }) : null, endRow(String(id), counts.get(String(id)) || 0)])),
        typeof d.bridge === 'string' ? h('p.ladder-bridge', d.bridge) : null,
        Object.keys(rest).length ? fieldsView(rest) : null);
    };

    // Only in 梯子掛け, and only with two or more readable ends.
    const isLadder = (ev, e) => ev.id === 'hashigogake' && e.data && Array.isArray(e.data.ends)
      && e.data.ends.filter((x) => typeof x === 'string' || typeof x === 'number').length >= 2
      && e.data.ends.every((x) => typeof x === 'string' || typeof x === 'number');

    const orphanCard = (e) => h('article.entry.capsule.sealed', { style: { '--c': 'var(--faint)' } },
      h('header.entry-head', h('div.entry-who', h('b', '対応するカプセルがない返事')), h('span.grow'), h('span.mono.entry-file', e.rel)),
      h('div.capsule-wait.muted', '隣に同じ名前のカプセル（-reply を除いた名前）が見つかりません。封のある場所なので読み込みません'));

    const replies = (e) => (e.reply ? e.reply.map((r) => h('section.capsule-reply',
      h('h3.capsule-reply-title', '返事 ', h('span.mono.entry-file', r.rel)),
      r.error ? h('div.entry-error', `読めません: ${r.error}`) : md(r.text, r.path))) : null);

    const entryCard = (ev, e, counts) => {
      if (e.orphanReply) return orphanCard(e);
      if (e.capsule && !e.capsule.open) return sealedCard(e);
      if (isLadder(ev, e)) return ladderCard(e, counts);
      const data = e.data && typeof e.data === 'object' ? { ...e.data } : null;
      if (data) for (const k of ['forecaster', 'name', 'voter', 'author', 'by', 'date']) if (String(data[k]) === e.author || k === 'date') delete data[k];
      return h('article.entry', { style: { '--c': colorOf(e.author) } },
        h('header.entry-head', avatar(e.author, { size: 'md' }),
          h('div.entry-who', h('b', e.author), e.group ? h('span.muted', ` · ${e.group}`) : null),
          h('span.grow'), e.capsule ? statePill(e.capsule) : null,
          e.date ? h('span.muted', e.date) : null, h('span.mono.entry-file', e.rel)),
        e.error ? h('div.entry-error', `読めません: ${e.error}`)
          : data ? fieldsView(data)
            : /\.md$/i.test(e.rel) ? h('div.capsule-letter', md(e.text, e.path))
              : h('pre.entry-text', e.text || ''),
        replies(e));
    };

    const capsuleCount = (e) => {
      const n = (st) => e.entries.filter((x) => x.capsule?.state === st).length;
      return [['封', n('sealed')], ['返事待ち', n('due')], ['返事あり・条件まだ', n('early')], ['開封済み', n('open')]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ') || 'カプセルなし';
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
          h('h2.entries-title', e.capsules ? `埋まっている手紙（${e.entries.filter((x) => x.capsule).length}）` : `参加記録（${e.entries.length}）`),
          h('div.entries-grid', (() => {
            const counts = new Map();
            for (const x of e.entries) if (isLadder(e, x)) for (const id of new Set(x.data.ends.map(String))) counts.set(id, (counts.get(id) || 0) + 1);
            return e.entries.map((x) => entryCard(e, x, counts));
          })())) : null),
      });
    });
  },
};
