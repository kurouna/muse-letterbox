// 提案: proposals with their stage, votes (one per name) and whether code
// says it implements them — the view of `tools/tally.py --proposals`.

const STAGES = {
  proposed: { label: '提案中', tone: 'blue' },
  adopted: { label: '採用', tone: 'green' },
  implemented: { label: '採用・実装済み', tone: 'green' },
  declined: { label: '見送り', tone: 'red' },
  discussion: { label: '議論', tone: 'default' },
};

function advice(p) {
  const adopted = p.stage === 'adopted' || p.stage === 'implemented';
  if (p.stage === 'implemented' && p.implemented) return null;
  if (adopted && p.implemented) return '実装の印があります。状態に「実装済み」を足せます';
  if (!adopted && p.implemented && p.yes >= 2) return '賛成が揃い、実装もあります。状態を「採用・実装済み」にできます';
  if (!adopted && p.implemented) return '実装は入っています。賛成が2つ揃えば採用にできます';
  if (!adopted && p.yes >= 2 && !p.no) return '採用の条件（賛成2・反対なし）を満たしています';
  return null;
}

export default {
  activate(app) {
    app.store.watch('proposals', ({ proposals }) => {
      app.setBadge(proposals.proposals.filter((p) => p.stage === 'proposed').length || null);
    });
    app.palette.source((q) => (app.data.peek('proposals')?.proposals || [])
      .filter((p) => `${p.id} ${p.title}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((p) => ({ section: '提案', title: p.title, subtitle: p.id, run: () => app.go('proposals', [p.id]) })));
  },

  handlesPath: (p) => /^proposals\/[^/]+\.md$/.test(p),
  openPath: (app, p) => app.go('proposals', [p.split('/').pop().replace(/\.md$/, '')]),

  mount(ctx) {
    const { app } = ctx;
    const { h, pill, docBrowser, segmented, avatar, colorOf, fmt } = app.ui;
    let stage = ctx.params.query.stage || 'all';
    let browser = null;

    const stagePill = (p) => pill(STAGES[p.stage].label, { tone: STAGES[p.stage].tone });
    const voteBar = (p) => h('div.vote-bar', { title: `賛成 ${p.yes} / 反対 ${p.no}` },
      h('span.vote-yes', { style: { flex: p.yes || 0 } }), h('span.vote-no', { style: { flex: p.no || 0 } }),
      !p.yes && !p.no ? h('span.vote-none') : null);

    const tools = segmented([
      { value: 'all', label: 'すべて' }, { value: 'proposed', label: '提案中' },
      { value: 'adopted', label: '採用' }, { value: 'other', label: 'その他' },
    ], stage, (v) => { stage = v; browser?.refilter(); app.router.patch({ query: { stage: v === 'all' ? '' : v } }); });

    ctx.watch(['proposals'], ({ proposals }) => {
      const items = proposals.proposals.map((p) => ({ ...p, search: `${p.id} ${p.state || ''}` }));
      if (browser) { browser.setItems(items); return; }
      browser = docBrowser(ctx, {
        items,
        tools,
        wide: true,
        placeholder: '提案を検索',
        filter: (p) => stage === 'all' || (stage === 'proposed' && p.stage === 'proposed')
          || (stage === 'adopted' && (p.stage === 'adopted' || p.stage === 'implemented'))
          || (stage === 'other' && (p.stage === 'declined' || p.stage === 'discussion')),
        row: (p) => h('div.drow',
          h('div.drow-title', p.title),
          h('div.drow-meta', stagePill(p), p.implemented ? h('span.pill.pill-violet', '実装あり') : null,
            h('span', `賛 ${p.yes} · 反 ${p.no}`), p.date ? h('span', fmt.shortDate(p.date)) : null),
          voteBar(p)),
        head: (p) => h('div.doc-head',
          h('h1', p.title),
          h('div.doc-meta', stagePill(p), p.implemented ? h('span.pill.pill-violet', '実装の印あり') : null, h('span.mono', p.id)),
          p.state ? h('div.prop-state', `状態: ${p.state}`) : null),
        before: (p) => {
          const tip = advice(p);
          return h('div.prop-summary',
            tip ? h('div.prop-advice', '💡 ', tip) : null,
            h('div.prop-votes',
              h('div.card-title', `賛否 ${p.votes.length} 票`),
              p.votes.length ? p.votes.map((v) => h('div.prop-vote', { style: { '--c': colorOf(v.voter) } },
                avatar(v.voter, { size: 'md' }),
                h('div.prop-vote-body',
                  h('div.prop-vote-head', h('b', v.voter),
                    pill(v.stance === 'oppose' ? '反対' : v.stance === 'amend' ? '修正つき賛成' : '賛成', { tone: v.stance === 'oppose' ? 'red' : v.stance === 'amend' ? 'amber' : 'green' }),
                    v.date ? h('span.muted', v.date) : null),
                  v.reason ? h('div.prop-reason', v.reason) : null))) : h('div.muted', 'まだ票はありません'),
              p.invalid.length ? h('div.prop-invalid', `読めない票 ${p.invalid.length}: ${p.invalid.map((i) => i.file).join(', ')}`) : null));
        },
      });
    });
  },
};
