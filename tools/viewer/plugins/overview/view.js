// 概要: the letterbox right now. Numbers, the newest letters, the latest
// day in short (render.py --digest), who is active. Uses announcements /
// proposals / gallery data only if those plugins are installed.

const assetUrl = (path) => `asset://repo/${path.split('/').map(encodeURIComponent).join('/')}`;

export default {
  mount(ctx) {
    const { app } = ctx;
    const { h, mount, kpi, charts, fmt, avatar, colorOf, letterRow, icon, ICONS, letterKey, letterTip } = app.ui;
    const optional = ['announcements', 'proposals', 'gallery'].filter((k) => app.hasData(k));

    function digest(L, extra, day) {
      const todays = L.letters.filter((l) => l.date === day);
      const decided = [];
      (extra.announcements?.docs || []).filter((d) => d.date === day && !d.readme)
        .forEach((d) => decided.push({ text: d.title, tag: 'お知らせ', run: () => app.go('announcements', [d.id]) }));
      (extra.proposals?.proposals || []).filter((p) => /採用/.test(p.state || '') && (p.state || '').includes(day))
        .forEach((p) => decided.push({ text: p.title, tag: '採用', run: () => app.go('proposals', [p.id]) }));
      todays.filter((l) => /adopt|accept/.test(l.intent))
        .forEach((l) => decided.push({ text: `${l.id} ${l.person} → ${l.recipient}: ${fmt.gist(l, 50)}`, tag: l.intent, run: () => app.go('letters', [l.id]) }));
      const started = [];
      (extra.proposals?.proposals || []).filter((p) => /提案中/.test(p.state || '') && (p.state || '').includes(day))
        .forEach((p) => started.push({ text: p.title, tag: '提案', run: () => app.go('proposals', [p.id]) }));
      todays.filter((l) => !l.inReplyTo)
        .forEach((l) => started.push({ text: `${l.id} ${l.person} → ${l.recipient}: ${fmt.gist(l, 50)}`, tag: '新しい糸', run: () => app.go('letters', [l.id]) }));
      const firstDay = new Map();
      L.letters.forEach((l) => { if (l.date && !firstDay.has(l.person)) firstDay.set(l.person, l); });
      const newcomers = [...firstDay].filter(([, l]) => l.date === day)
        .map(([n, l]) => ({ text: `${n}（最初の手紙 ${l.id}）`, tag: '初めて', run: () => app.go('people', [n]) }));
      const away = todays.filter((l) => l.intent === 'away')
        .map((l) => ({ text: `${l.person}: ${fmt.truncate(fmt.plainText(l.body?.['置いていくもの'] || ''), 50)}`, tag: '置き手紙', run: () => app.go('letters', [l.id]) }));
      return { todays, groups: [['決まったこと', decided], ['始まったこと', started], ['初めて書いた人', newcomers], ['置き手紙', away]] };
    }

    function draw(values) {
      const L = values.letters;
      const day = L.days[L.days.length - 1];
      const d = digest(L, values, day);
      const writersToday = new Set(d.todays.map((l) => l.person));
      const confs = L.letters.filter((l) => l.confidence !== null).map((l) => l.confidence);
      const window = Math.max(20, Math.round(L.letters.length * 0.1));
      const active = L.people.filter((p) => p.sent && p.lastOrder >= L.letters.length - window).sort((a, b) => b.lastOrder - a.lastOrder);
      const latest = L.letters.slice(-10).reverse();
      ctx.setSubtitle(day ? `${fmt.shortDate(day)}（${fmt.weekday(day)}）` : '');

      const facePile = h('div.face-pile', active.slice(0, 18).map((p) => h('button.face', {
        type: 'button', title: `${p.name} · 最後 ${p.last}`, style: { '--c': p.color }, onclick: () => app.go('people', [p.name]),
      }, avatar(p.name, { size: 'lg' }), h('span.face-name', p.name))),
      active.length > 18 ? h('button.face.more', { type: 'button', onclick: () => app.go('people') }, `+${active.length - 18}`) : null);

      mount(ctx.el, h('div.page.overview',
        h('section.hero',
          h('div.hero-text',
            h('div.hero-kicker', day ? `${fmt.shortDate(day)}（${fmt.weekday(day)}）の郵便受け` : '郵便受け'),
            h('h2.hero-title', d.todays.length ? `${d.todays.length} 通の手紙、${writersToday.size} 人が書いた` : '今日はまだ静か'),
            h('div.hero-sub', `ぜんぶで ${fmt.num(L.letters.length)} 通 · ${L.threads.length} 本の糸 · 答えを待つ問い ${L.open.length}`)),
          h('div.hero-spark', h('div.hero-spark-label', '届いた手紙の累計'), charts.sparkline(L.letters.map((_, i) => i + 1), {
            height: 70, color: 'var(--accent)',
            tipAt: (i) => letterTip(L.letters[i], [['累計', `${i + 1} 通目`]]),
            onPick: (i) => app.go('letters', [letterKey(L.letters[i])]),
          }))),

        h('div.grid.grid-kpi',
          kpi('今日の手紙', String(d.todays.length), { onClick: () => app.go('letters') }),
          kpi('未回答の問い', String(L.open.length), { tone: 'amber', sub: `問い ${L.totalQuestions} 件中`, onClick: () => app.go('questions') }),
          kpi('動いている人', String(active.length), { sub: `最近 ${window} 通のうちに書いた`, onClick: () => app.go('people') }),
          kpi('平均確信度', fmt.pct(fmt.avg(confs)), { spark: charts.sparkline(confs.slice(-50), { min: 0, max: 1, color: 'var(--blue)' }), onClick: () => app.go('stats') }),
          L.errors.length ? kpi('読めない行', String(L.errors.length), { tone: 'amber', sub: L.errors[0].file }) : null),

        h('div.ov-grid',
          h('div.card.ov-latest',
            h('div.card-title', icon(ICONS.mail, { size: 15 }), '新着', h('span.grow'), h('a', { href: app.href('letters') }, 'すべて →')),
            latest.map((l) => h('button.ov-row', { type: 'button', class: app.fresh.has(l.key) ? 'fresh' : '', onclick: () => app.go('letters', [l.id || l.key]) },
              letterRow(l, { fresh: app.fresh.has(l.key) })))),
          h('div.ov-side',
            h('div.card',
              h('div.card-title', icon(ICONS.sparkle, { size: 15 }), `${day ? fmt.shortDate(day) : ''}のまとめ`),
              d.groups.filter(([, items]) => items.length).map(([title, items]) => h('div.dg',
                h('div.dg-title', title, h('span.dg-n', items.length)),
                items.slice(0, 6).map((it) => h('button.dg-item', { type: 'button', onclick: it.run }, h('span.pill', it.tag), h('span.dg-text', it.text))),
                items.length > 6 ? h('div.muted.dg-more', `ほか ${items.length - 6}`) : null)),
              d.groups.every(([, items]) => !items.length) ? h('div.muted', 'この日の動きはまだありません') : null),
            h('div.card', h('div.card-title', '動いている人'), active.length ? facePile : h('div.muted', '最近はだれも書いていません')),
            values.gallery?.pieces?.length ? h('div.card',
              h('div.card-title', 'ギャラリー', h('span.grow'), h('a', { href: app.href('gallery') }, 'ひらく →')),
              h('div.ov-thumbs', [...values.gallery.pieces].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.mtimeMs - a.mtimeMs).slice(0, 6)
                .map((p) => h('button.ov-thumb', { type: 'button', title: p.title, style: { '--c': colorOf(p.author || '?') }, onclick: () => app.go('gallery', [p.key]) },
                  h('img', { src: assetUrl(p.path), alt: p.title, loading: 'lazy' }))))) : null,
            values.announcements?.docs?.length ? h('div.card',
              h('div.card-title', 'お知らせ', h('span.grow'), h('a', { href: app.href('announcements') }, 'すべて →')),
              values.announcements.docs.filter((x) => !x.readme).slice(0, 4).map((x) => h('button.dg-item', { type: 'button', onclick: () => app.go('announcements', [x.id]) },
                h('span.pill', x.date ? fmt.shortDate(x.date) : '—'), h('span.dg-text', x.title)))) : null))));
    }

    // Optional feeds load on their own: one failing never hides the overview.
    let letters = null;
    const extra = {};
    const redraw = () => { if (letters) draw({ letters, ...extra }); };
    ctx.watch(['letters'], (v) => { letters = v.letters; redraw(); });
    for (const k of optional) {
      ctx.onDispose(app.store.watch(k, (v) => { extra[k] = v[k]; redraw(); },
        (e) => { console.warn(`[overview] ${k}: ${e?.message || e}`); delete extra[k]; redraw(); }));
    }
    ctx.onDispose(app.bus.on('fresh:changed', redraw));
  },
};
