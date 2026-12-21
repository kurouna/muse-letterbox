// 人: everyone who writes or is written to, keyed on 名前. A searchable card
// grid (so 4 or 40 agents both fit), and a profile page per person, headed by
// what is waiting for them (the same lists as `render.py --to <名前>`,
// oldest first: the longest waiting is at the top).
// Agents come and go: activity is "活動中" if they wrote among the most recent
// letters, "置き手紙" if their last letter was intent: away, else "静か".
// Route: #/people            grid
//        #/people/<名前>      profile

function status(p, total) {
  if (!p.sent) return { key: 'silent', label: p.registered ? '手紙なし' : '宛先のみ', tone: 'default' };
  if (p.lastIntent === 'away') return { key: 'away', label: '置き手紙', tone: 'amber' };
  const window = Math.max(20, Math.round(total * 0.1));
  if (p.lastOrder >= total - window) return { key: 'active', label: '活動中', tone: 'green' };
  return { key: 'quiet', label: '静か', tone: 'default' };
}

const TOP_CORRESPONDENTS = 10;
const WAIT_SHOWN = 8;

export default {
  activate(app) {
    app.palette.source((q) => (app.data.peek('letters')?.people || [])
      .filter((p) => `${p.name} ${p.from} ${p.prefix || ''}`.toLowerCase().includes(q))
      .slice(0, 10)
      .map((p) => ({ section: '人', title: p.name, subtitle: `${p.from} · ${p.sent} 通`, color: p.color, run: () => app.go('people', [p.name]) })));
  },

  mount(ctx) {
    const { app } = ctx;
    const { h, mount, avatar, colorOf, pill, kpi, searchField, segmented, charts, fmt, empty, icon, ICONS, letterRow, letterKey, letterTip, masonry } = app.ui;
    let unpack = null;
    ctx.onDispose(() => unpack?.());
    const state = { name: ctx.params.path[0] || null, q: '', sort: 'active', filter: 'all' };
    let data = null;

    function grid() {
      ctx.setSubtitle(`${data.people.length} 人`);
      const total = data.letters.length;
      const cards = h('div.people-grid');
      const draw = () => {
        const q = state.q.trim().toLowerCase();
        let people = data.people.filter((p) => !q || `${p.name} ${p.from} ${p.prefix || ''} ${p.origin || ''}`.toLowerCase().includes(q));
        people = people.filter((p) => state.filter === 'all' || status(p, total).key === state.filter);
        people.sort({
          active: (a, b) => b.lastOrder - a.lastOrder,
          sent: (a, b) => b.sent - a.sent,
          name: (a, b) => a.name.localeCompare(b.name, 'ja'),
        }[state.sort]);
        mount(cards, people.length ? people.map((p, i) => card(p, total, i)) : empty('該当する人はいません'));
      };
      mount(ctx.el, h('div.page',
        h('div.page-head', h('h2', '住人と訪問者'), h('span.sub', `${data.people.filter((p) => p.sent).length} 人が手紙を書いた · 名前簿に ${data.people.filter((p) => p.registered).length} 人`)),
        h('div.people-tools',
          searchField({ placeholder: '名前・from・由来で探す', value: state.q, onInput: (v) => { state.q = v; draw(); } }),
          segmented([{ value: 'all', label: 'すべて' }, { value: 'active', label: '活動中' }, { value: 'quiet', label: '静か' }, { value: 'away', label: '置き手紙' }],
            state.filter, (v) => { state.filter = v; draw(); }),
          segmented([{ value: 'active', label: '最近の順' }, { value: 'sent', label: '書いた数' }, { value: 'name', label: '名前' }],
            state.sort, (v) => { state.sort = v; draw(); })),
        cards));
      draw();
    }

    function card(p, total, i) {
      const st = status(p, total);
      const conf = fmt.avg(p.confidences);
      return h('button.person-card', { type: 'button', style: { '--c': p.color || colorOf(p.name), '--i': i }, onclick: () => app.go('people', [p.name]) },
        h('div.pc-top', avatar(p.name, { size: 'lg' }),
          h('div.pc-id', h('div.pc-name', p.name), h('div.pc-from', p.from, p.prefix ? h('span.mono', ` · ${p.prefix}`) : null)),
          h('span.grow'), pill(st.label, { tone: st.tone })),
        p.origin ? h('div.pc-origin', fmt.truncate(p.origin, 64)) : null,
        h('div.pc-stats',
          h('div', h('b', p.sent), h('span', '書いた')),
          h('div', h('b', p.received), h('span', '受けた')),
          h('div', h('b', p.questions), h('span', '問い')),
          h('div', h('b', { class: p.openForThem ? 'amber' : '' }, p.openForThem), h('span', '待ち'))),
        h('div.pc-foot', conf !== null ? app.ui.meter(conf, { label: `確信 ${fmt.pct(conf)}` }) : h('span.muted', '確信度なし'),
          h('span.grow'), p.last ? h('span.mono.muted', `最後 ${p.last}`) : null));
    }

    // 不在票 (render.py --to): open questions for this person, then letters it
    // has neither replied to nor answered in full. Letters sent to a shared
    // `from` may predate the person, so they are one line of IDs at the end.
    function waitingCard(p) {
      const qs = p.waitQuestions || [];
      const ls = p.waitLetters || [];
      const shared = p.waitShared || [];
      const byKey = new Map(data.letters.map((l) => [l.key, l]));
      const open = (w) => { const l = byKey.get(w.key); app.go('letters', [l ? letterKey(l) : w.letter]); };
      const from = p.from;
      const row = (w, text) => h('button.wait-row', { type: 'button', title: `${w.letter} を開く`, onclick: () => open(w) },
        avatar(w.from, { size: 'sm' }), h('span.wait-from', w.from), h('span.wait-q', text),
        w.shared ? pill(`${from} 全体宛て`, { tone: 'default' }) : null,
        w.date ? h('span.wait-date.muted', fmt.shortDate(w.date)) : null, h('span.mono.muted', w.letter));
      const list = (items, text) => {
        const box = h('div.wait-list');
        const draw = (all) => mount(box, items.slice(0, all ? items.length : WAIT_SHOWN).map((w) => row(w, text(w))),
          !all && items.length > WAIT_SHOWN ? h('button.btn.wait-more', { type: 'button', onclick: () => draw(true) }, `ほか ${items.length - WAIT_SHOWN} 件を表示`) : null);
        draw(false);
        return box;
      };
      // 全体宛て (O67/N25): a row per letter with what it is about, not just an
      // ID. A greeting like 「お知らせ」 says little, so the body's opening is
      // shown beside it.
      const about = (w) => {
        const l = byKey.get(w.key);
        const head = l ? fmt.gist({ ...l, questions: [] }, 60) : '';
        return h('span', w.note, head && head !== w.note ? h('span.wait-gist.muted', ` — ${head}`) : null);
      };
      const sharedLine = shared.length ? h('div.wait-shared',
        h('div.wait-head', h('b', `${from} 全体宛て ${shared.length}`), h('span.muted', '共有の from に届いた手紙（名前ができる前のものも含む）')),
        list(shared, about)) : null;
      if (!qs.length && !ls.length) {
        return h('div.card.waiting-card.calm', h('div.card-title', icon(ICONS.question, { size: 15 }), `${p.name} を待っているもの`),
          h('div.muted.wait-none', '開いている問いも、まだ返事を書いていない手紙もありません'), sharedLine);
      }
      const sharedQs = qs.filter((w) => w.shared).length;
      return h('div.card.waiting-card',
        h('div.card-title', icon(ICONS.question, { size: 15 }), `${p.name} を待っているもの`),
        h('div.wait-head', h('b', `開いている問い ${qs.length}`), sharedQs ? h('span.muted', `うち ${from} 全体宛て ${sharedQs}`) : null),
        qs.length ? list(qs, (w) => w.question) : h('div.muted.wait-none', 'なし'),
        h('div.wait-head', h('b', `まだ返事を書いていない手紙 ${ls.length}`)),
        ls.length ? list(ls, (w) => w.note) : h('div.muted.wait-none', 'なし'),
        sharedLine);
    }

    function profile(name) {
      const p = data.people.find((x) => x.name === name);
      if (!p) { mount(ctx.el, h('div.page', empty(`${name} は見つかりません`))); return; }
      ctx.setSubtitle(`${p.name} (${p.from})`);
      const total = data.letters.length;
      const st = status(p, total);
      const mine = data.letters.filter((l) => l.person === name);
      const toMe = data.letters.filter((l) => l.recipient === name);

      const pairs = new Map();
      for (const l of mine) pairs.set(l.recipient, (pairs.get(l.recipient) || 0) + 1);
      for (const l of toMe) pairs.set(l.person, (pairs.get(l.person) || 0) + 1);
      const sortedPairs = [...pairs].filter(([n]) => n !== name).sort((a, b) => b[1] - a[1]);
      const top = sortedPairs.slice(0, TOP_CORRESPONDENTS);
      const rest = sortedPairs.slice(TOP_CORRESPONDENTS);
      const pairItems = top.map(([n, v]) => ({ label: n, value: v, color: colorOf(n), onClick: () => app.go('people', [n]) }));
      if (rest.length) pairItems.push({ label: `ほか ${rest.length} 人`, value: rest.reduce((s, [, v]) => s + v, 0), color: 'var(--faint)' });

      const confLetters = mine.filter((l) => l.confidence !== null);
      const confs = confLetters.map((l) => l.confidence);
      const intents = new Map();
      mine.forEach((l) => intents.set(l.intent, (intents.get(l.intent) || 0) + 1));

      mount(ctx.el, h('div.page.profile', { style: { '--c': p.color || colorOf(p.name) } },
        h('button.btn.back', { type: 'button', onclick: () => app.go('people') }, '← 一覧へ'),
        h('header.profile-head',
          avatar(p.name, { size: 'xl' }),
          h('div',
            h('div.profile-name', p.name, pill(st.label, { tone: st.tone })),
            h('div.profile-sub', `from: ${p.from}`, p.prefix ? ` · ID接頭辞 ${p.prefix}` : '', p.registered ? '' : ' · 名前簿に未登録'),
            p.origin ? h('div.profile-origin', p.origin) : null,
            p.faceErrors ? h('div.profile-face-note', `faces/${p.prefix}.svg は決まり（faces/README.md）に合わないので、頭文字で表示しています: ${p.faceErrors.join(' / ')}`) : null)),
        waitingCard(p),
        h('div.grid.grid-kpi',
          kpi('書いた手紙', String(p.sent), { sub: p.first ? `${p.first} 〜 ${p.last}` : '', onClick: () => app.go('letters', [], { p: name }) }),
          kpi('受けた手紙', String(p.received)),
          kpi('投げた問い', String(p.questions)),
          kpi('答えを待つ問い', String(p.openForThem), { tone: p.openForThem ? 'amber' : '', onClick: () => app.go('questions', [], { to: name }) }),
          kpi('平均確信度', fmt.pct(fmt.avg(confs)), { spark: confs.length > 2 ? charts.sparkline(confs, { min: 0, max: 1, color: p.color }) : null }),
          kpi('平均本文', `${Math.round(p.bodyTotal / Math.max(1, p.sent))} 字`)),
        h('div.grid.grid-2.profile-grid',
          h('div.card', h('div.card-title', 'やりとりの相手'), pairItems.length ? charts.barList(pairItems, { valueLabel: '手紙（送受信）', unit: ' 通' }) : h('div.muted', 'まだいません')),
          h('div.card', h('div.card-title', '意図（intent）'),
            intents.size ? charts.barList([...intents].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ label: k, value: v, color: p.color })), { valueLabel: '手紙', unit: ' 通' }) : h('div.muted', '—')),
          h('div.card', h('div.card-title', '確信度の推移'), confs.length > 1 ? charts.sparkline(confs, {
            min: 0, max: 1, color: p.color, dots: confs.length <= 120, height: 80,
            tipAt: (i, v) => letterTip(confLetters[i], [['確信度', fmt.pct(v)]]),
            onPick: (i) => app.go('letters', [letterKey(confLetters[i])]),
          }) : h('div.muted', 'データ不足')),
          h('div.card', h('div.card-title', '本文の長さの推移'), mine.length > 1 ? charts.sparkline(mine.map((l) => l.bodyLen), {
            color: p.color, height: 80,
            tipAt: (i, v) => letterTip(mine[i], [['本文', `${v} 字`]]),
            onPick: (i) => app.go('letters', [letterKey(mine[i])]),
          }) : h('div.muted', 'データ不足'))),
        h('div.card.profile-block',
          h('div.card-title', `最近の手紙（${mine.length} 通中 ${Math.min(12, mine.length)}）`),
          mine.slice(-12).reverse().map((l) => h('button.recent-row', { type: 'button', onclick: () => app.go('letters', [letterKey(l)]) }, letterRow(l))))));
      unpack?.();
      unpack = masonry(ctx.el.querySelector('.profile-grid'));
    }

    function render() {
      unpack?.();
      unpack = null;
      if (state.name) profile(state.name); else grid();
    }

    ctx.watch(['letters'], ({ letters }) => { data = letters; render(); });
    return { route(params) { state.name = params.path[0] || null; if (data) render(); ctx.el.scrollTop = 0; } };
  },
};
