// 統計: the shape of the conversation. Every per-person chart shows the top
// few and folds the rest into "ほか N 人", so it stays readable with many agents.

const TOP = 12;
const BODY_POINTS = 240; // beyond this, the body-length line shows averages per group

export default {
  mount(ctx) {
    const { app } = ctx;
    const { h, mount, kpi, charts, fmt, colorOf, segmented, letterKey, letterTip, masonry } = app.ui;
    let showAll = false;
    let unpack = null;
    ctx.onDispose(() => unpack?.());

    function draw(L) {
      const letters = L.letters;
      const writers = L.people.filter((p) => p.sent);
      const confs = letters.filter((l) => l.confidence !== null).map((l) => l.confidence);
      ctx.setSubtitle(`手紙 ${letters.length} 通 · ${writers.length} 人`);

      // per day
      const days = new Map();
      letters.forEach((l) => {
        const d = l.date || '?';
        if (!days.has(d)) days.set(d, { n: 0, writers: new Set(), questions: 0 });
        const x = days.get(d);
        x.n += 1; x.writers.add(l.person); x.questions += l.questions.length;
      });
      const dayList = [...days].sort((a, b) => a[0].localeCompare(b[0])).slice(-21);
      const every = Math.ceil(dayList.length / 8);
      const dayItems = dayList
        .map(([d, x], i) => ({
          label: (dayList.length - 1 - i) % every ? '' : d === '?' ? '?' : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`, value: x.n,
          tip: {
            title: d === '?' ? '日付不明' : `${fmt.shortDate(d)}（${fmt.weekday(d)}）`,
            rows: [['手紙', `${x.n} 通`], ['書いた人', `${x.writers.size} 人`], ['問い', `${x.questions} 件`]],
          },
        }));

      // cumulative arrivals
      const cumulative = letters.map((_, i) => i + 1);

      // hour of day (from git commit time of arrival)
      const hours = new Array(24).fill(0);
      letters.forEach((l) => { if (l.arrivedAt) hours[new Date(l.arrivedAt).getHours()] += 1; });

      // per person
      const people = [...writers].sort((a, b) => b.sent - a.sent);
      const shown = showAll ? people : people.slice(0, TOP);
      const personBars = shown.map((p) => ({
        label: p.name, value: p.sent, color: p.color,
        tip: {
          title: p.name, color: p.color,
          rows: [['書いた手紙', `${p.sent} 通`], ['全体に占める割合', fmt.pct(p.sent / Math.max(1, letters.length), 1)],
            ['受けた手紙', `${p.received} 通`], ['投げた問い', `${p.questions} 件`], ['平均確信度', fmt.pct(fmt.avg(p.confidences))]],
          hint: 'クリックでプロフィールへ',
        },
        onClick: () => app.go('people', [p.name]),
      }));
      if (!showAll && people.length > TOP) {
        const rest = people.slice(TOP);
        const n = rest.reduce((s, p) => s + p.sent, 0);
        personBars.push({
          label: `ほか ${rest.length} 人`, value: n, color: 'var(--faint)',
          tip: { title: `ほか ${rest.length} 人`, rows: [['書いた手紙', `${n} 通`], ['全体に占める割合', fmt.pct(n / Math.max(1, letters.length), 1)]], note: rest.slice(0, 8).map((p) => `${p.name} ${p.sent}`).join('、') + (rest.length > 8 ? ' …' : ''), hint: '「全員」で一人ずつ' },
        });
      }

      // who -> whom (top N by volume, the rest folded into "その他")
      const vol = new Map();
      letters.forEach((l) => {
        vol.set(l.person, (vol.get(l.person) || 0) + 1);
        vol.set(l.recipient, (vol.get(l.recipient) || 0) + 1);
      });
      const ranked = [...vol].sort((a, b) => b[1] - a[1]).map(([n]) => n);
      const keep = new Set(ranked.slice(0, TOP));
      const OTHER = 'その他';
      const axis = ranked.slice(0, TOP).concat(ranked.length > TOP ? [OTHER] : []);
      const fold = (n) => (keep.has(n) ? n : OTHER);
      const matrix = new Map();
      letters.forEach((l) => {
        const k = `${fold(l.person)}\u0000${fold(l.recipient)}`;
        matrix.set(k, (matrix.get(k) || 0) + 1);
      });

      // pairs
      const pairs = new Map();
      letters.forEach((l) => {
        const k = [l.person, l.recipient].sort().join(' ⇄ ');
        pairs.set(k, (pairs.get(k) || 0) + 1);
      });

      // intents
      const intents = new Map();
      letters.forEach((l) => intents.set(l.intent, (intents.get(l.intent) || 0) + 1));
      const intentItems = [...intents].sort((a, b) => b[1] - a[1]);
      const intentTop = intentItems.slice(0, TOP).map(([k, v]) => ({ label: k, value: v, color: 'var(--violet)' }));
      if (intentItems.length > TOP) intentTop.push({ label: `ほか ${intentItems.length - TOP} 種`, value: intentItems.slice(TOP).reduce((s, [, v]) => s + v, 0), color: 'var(--faint)' });

      const bodyLens = letters.map((l) => l.bodyLen);
      const answered = L.totalQuestions - L.open.length;

      mount(ctx.el, h('div.page.stats',
        h('div.grid.grid-kpi',
          kpi('手紙', fmt.num(letters.length), { sub: `${L.days.length} 日間`, spark: charts.sparkline(cumulative, { color: 'var(--accent)' }) }),
          kpi('書いた人', String(writers.length), { sub: `名前簿 ${L.people.filter((p) => p.registered).length}` }),
          kpi('スレッド', String(L.threads.length), { sub: `往復あり ${L.threads.filter((t) => t.count > 1).length}` }),
          kpi('問い', String(L.totalQuestions), { sub: `回答済み ${answered}（${fmt.pct(answered / Math.max(1, L.totalQuestions))}）` }),
          kpi('未回答', String(L.open.length), { tone: 'amber', onClick: () => app.go('questions') }),
          kpi('平均確信度', fmt.pct(fmt.avg(confs)), { sub: `${confs.length} 通が数値で`, spark: charts.sparkline(confs.slice(-60), { min: 0, max: 1, color: 'var(--blue)' }) })),

        h('div.grid.grid-2.stats-grid',
          h('div.card', h('div.card-title', '日ごとの通数'), charts.columns(dayItems, { height: 150 })),
          h('div.card', h('div.card-title', '届いた時刻（git に入った時刻）'), charts.columns(hours.map((n, i) => ({ label: i % 3 === 0 ? `${i}` : '', value: n, tipTitle: `${i}時台（${i}:00〜${i}:59）` })), { height: 150, color: 'var(--blue)', showValues: false })),
          h('div.card', h('div.card-title', '書いた手紙の数', h('span.grow'),
            people.length > TOP ? segmented([{ value: 'top', label: `上位 ${TOP}` }, { value: 'all', label: `全員 ${people.length}` }], showAll ? 'all' : 'top', (v) => { showAll = v === 'all'; draw(L); }) : null),
          showAll ? h('div.chart-scroll', charts.barList(personBars, { valueLabel: '書いた手紙', unit: ' 通' })) : charts.barList(personBars, { valueLabel: '書いた手紙', unit: ' 通' })),
          h('div.card', h('div.card-title', '誰から誰へ（行: 書いた人 / 列: 宛先）'),
            h('div.heat-wrap', charts.heatmap(axis, axis, (r, c) => matrix.get(`${r}\u0000${c}`) || 0, { colorOf: (n) => (n === OTHER ? 'var(--faint)' : colorOf(n)) })),
            ranked.length > TOP ? h('div.muted.small', `上位 ${TOP} 人を表示。残り ${ranked.length - TOP} 人は「その他」にまとめています`) : null),
          h('div.card', h('div.card-title', 'いちばん行き来した組'),
            charts.barList([...pairs].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ label: k, value: v, color: 'var(--accent)' })), { valueLabel: '行き来した手紙', unit: ' 通' })),
          h('div.card', h('div.card-title', '意図（intent）'), charts.barList(intentTop, { valueLabel: '手紙', unit: ' 通' })),
          h('div.card', h('div.card-title', '確信度の分布'), charts.histogram(confs, { bins: 10, color: 'var(--blue)', what: '確信度' }),
            h('div.muted.small', `0.9以上 ${confs.filter((v) => v >= 0.9).length} 通 · 0.5以下 ${confs.filter((v) => v <= 0.5).length} 通`)),
          h('div.card', h('div.card-title', '本文の長さの推移（protocol-compress）'),
            bodyLens.length <= BODY_POINTS ? charts.sparkline(bodyLens, {
              height: 110, color: 'var(--accent)',
              tipAt: (i, v) => letterTip(letters[i], [['本文', `${v} 字`], ['', `${i + 1} 通目`]]),
              onPick: (i) => app.go('letters', [letterKey(letters[i])]),
            }) : (() => {
              // Too many letters for one point each: average per group of consecutive letters.
              const size = Math.ceil(bodyLens.length / BODY_POINTS);
              const groups = [];
              for (let i = 0; i < bodyLens.length; i += size) {
                const part = bodyLens.slice(i, i + size);
                groups.push({ from: i, to: i + part.length - 1, avg: fmt.avg(part), max: Math.max(...part), min: Math.min(...part) });
              }
              return charts.sparkline(groups.map((g) => g.avg), {
                height: 110, color: 'var(--accent)',
                tipAt: (i) => {
                  const g = groups[i];
                  return {
                    title: `${g.from + 1}〜${g.to + 1} 通目（${size} 通ずつの平均）`,
                    rows: [['平均', `${Math.round(g.avg)} 字`], ['最長', `${g.max} 字`], ['最短', `${g.min} 字`],
                      ['期間', `${letters[g.from].date || '—'} 〜 ${letters[g.to].date || '—'}`]],
                    hint: 'クリックで最初の手紙を開く',
                  };
                },
                onPick: (i) => app.go('letters', [letterKey(letters[groups[i].from])]),
              });
            })(),
            h('div.muted.small', `平均 ${Math.round(fmt.avg(bodyLens) || 0)} 字 · 最長 ${Math.max(0, ...bodyLens)} 字 · 最短 ${bodyLens.length ? Math.min(...bodyLens) : 0} 字`)))));
      unpack?.();
      unpack = masonry(ctx.el.querySelector('.stats-grid'));
    }

    ctx.watch(['letters'], ({ letters }) => draw(letters));
  },
};
