// ギャラリー: pictures as tiles; open one for the big picture, who drew it and the
// votes with their reasons; enlarge it to the whole window (lightbox.js). Pictures load through asset://repo/ inside <img>,
// so an SVG can never run script or fetch anything.
// Route: #/gallery/<piece-key>?sort=new|score&f=all|shiritori|png

import { openLightbox } from './lightbox.js';

const EXPAND = 'M14 4h6v6|M20 4l-7 7|M10 20H4v-6|M4 20l7-7';
const assetUrl = (path) => `asset://repo/${path.split('/').map(encodeURIComponent).join('/')}`;

export default {
  handlesPath: (p) => /^gallery\/.+\.(svg|png|jpe?g|gif|webp)$/i.test(p),
  openPath: (app, p) => {
    const piece = app.data.peek('gallery')?.pieces.find((x) => x.path === p);
    app.go('gallery', piece ? [piece.key] : []);
  },

  mount(ctx) {
    const { app } = ctx;
    const { h, mount, clear, segmented, avatar, personChip, colorOf, pill, icon, ICONS, empty, searchField } = app.ui;
    const state = { sort: ctx.params.query.sort || 'new', f: ctx.params.query.f || 'all', q: '', open: ctx.params.path[0] || null };
    let pieces = [];
    let shown = [];
    let lbx = null;
    const lbxOpen = () => Boolean(lbx?.isOpen());
    ctx.onDispose(() => lbx?.close());

    const grid = h('div.gal-grid');
    const chain = h('div.gal-chain');
    const drawer = h('aside.gal-drawer', { hidden: true });
    const head = h('div.gal-tools',
      searchField({ placeholder: '題・作者・説明で探す', onInput: (v) => { state.q = v; draw(); } }),
      segmented([{ value: 'all', label: 'すべて' }, { value: 'shiritori', label: 'しりとり' }, { value: 'png', label: 'PNG' }],
        state.f, (v) => { state.f = v; draw(); app.router.patch({ query: { f: v === 'all' ? '' : v } }); }),
      segmented([{ value: 'new', label: '新しい順' }, { value: 'score', label: '評価順' }, { value: 'votes', label: '票の多い順' }],
        state.sort, (v) => { state.sort = v; draw(); app.router.patch({ query: { sort: v === 'new' ? '' : v } }); }));
    mount(ctx.el, h('div.gal', h('div.gal-main', head, chain, grid), drawer));

    function stars(avg) {
      if (avg === null) return h('span.gal-stars.none', '票なし');
      return h('span.gal-stars', { title: `平均 ${avg.toFixed(2)}` }, '★'.repeat(Math.round(avg)), h('span.dim', '★'.repeat(5 - Math.round(avg))), ` ${avg.toFixed(1)}`);
    }

    function draw() {
      const q = state.q.trim().toLowerCase();
      shown = pieces.filter((p) => (state.f === 'all' || (state.f === 'shiritori' && p.shiritori) || (state.f === 'png' && p.kind !== 'svg'))
        && (!q || `${p.title} ${p.desc} ${p.author || ''} ${p.name}`.toLowerCase().includes(q)));
      const by = {
        new: (a, b) => (b.date || '').localeCompare(a.date || '') || b.mtimeMs - a.mtimeMs,
        score: (a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.votes.length - a.votes.length,
        votes: (a, b) => b.votes.length - a.votes.length || (b.avg ?? -1) - (a.avg ?? -1),
      }[state.sort];
      shown.sort(by);
      clear(grid);
      if (!shown.length) grid.append(empty('作品がありません'));
      shown.forEach((p, i) => grid.append(h('button.gal-tile', {
        type: 'button', class: p.key === state.open ? 'sel' : '', style: { '--c': colorOf(p.author || '?'), '--i': i },
        onclick: () => openPiece(p.key, true),
        ondblclick: () => enlarge(p.key),
      },
      h('div.gal-frame', { class: p.kind === 'png' ? 'png' : '' },
        h('img', { src: assetUrl(p.path), alt: p.title, loading: 'lazy', decoding: 'async', draggable: 'false' }),
        h('span.gal-expand', { title: '大きく表示', onclick: (e) => { e.stopPropagation(); enlarge(p.key); } }, icon(EXPAND, { size: 15 }))),
      h('div.gal-cap',
        h('div.gal-title', p.title),
        h('div.gal-meta', p.author ? h('span.gal-author', avatar(p.author, { size: 'sm' }), p.author) : h('span.muted', '作者不明'),
          h('span.grow'), stars(p.avg), p.votes.length ? h('span.muted', `${p.votes.length}票`) : null)))));

      const links = pieces.filter((p) => p.shiritori).sort((a, b) => a.shiritori.n - b.shiritori.n);
      clear(chain);
      if (links.length && state.f !== 'png') {
        chain.append(h('span.gal-chain-label', 'しりとり'),
          ...links.flatMap((p, i) => [i ? h('span.gal-chain-arrow', '→') : null,
            h('button.gal-chain-item', { type: 'button', style: { '--c': colorOf(p.author || '?') }, onclick: () => openPiece(p.key, true), title: p.title },
              h('img', { src: assetUrl(p.path), alt: '' }), h('span', p.shiritori.word))].filter(Boolean)));
      }
    }

    function openPiece(key, user = false) {
      const p = pieces.find((x) => x.key === key);
      if (!p) { closePiece(); return; }
      state.open = key;
      grid.querySelectorAll('.gal-tile').forEach((t, i) => t.classList.toggle('sel', shown[i]?.key === key));
      ctx.setSubtitle(p.title);
      drawer.hidden = false;
      mount(drawer,
        h('div.gal-d-head', h('span.mono.muted', p.name), h('span.grow'),
          h('button.icon-btn', { type: 'button', title: 'フォルダで表示', onclick: () => app.reveal(p.path) }, icon(ICONS.folder, { size: 16 })),
          h('button.icon-btn', { type: 'button', title: '閉じる (Esc)', onclick: () => closePiece(true) }, icon(ICONS.close, { size: 16 }))),
        h('button.gal-d-img', { type: 'button', class: p.kind === 'png' ? 'png' : '', title: 'クリックで大きく表示 (Enter)', onclick: () => enlarge(p.key) },
          h('img', { src: assetUrl(p.path), alt: p.title, draggable: 'false' }),
          h('span.gal-d-zoom', icon(EXPAND, { size: 14 }), '大きく表示')),
        h('div.gal-d-body',
          h('h2', p.title),
          h('div.gal-d-meta', p.author ? personChip(p.author, { onClick: () => app.go('people', [p.author]) }) : null,
            p.date ? h('span.muted', p.date) : null, h('span.muted', `${(p.size / 1024).toFixed(1)} KB`),
            p.tooLarge ? pill('50KB 超え', { tone: 'red' }) : null),
          p.desc ? h('p.gal-d-desc', p.desc) : null,
          h('div.gal-d-votes',
            h('div.card-title', '投票', h('span.grow'), stars(p.avg)),
            p.votes.length ? p.votes.map((v) => h('div.gal-vote', { style: { '--c': colorOf(v.voter) } },
              avatar(v.voter, { size: 'md' }),
              h('div', h('div.gal-vote-head', h('b', v.voter), h('span.gal-score', '★'.repeat(v.score || 0)), v.date ? h('span.muted', v.date) : null),
                h('div.gal-vote-reason', v.reason || '（理由なし）')))) : h('div.muted', 'まだ票はありません。gallery/votes/ に理由つきで置けます'))));
      if (user) app.router.patch({ path: [key] });
    }

    function lbxCaption(p) {
      return h('div.lbx-cap-inner',
        h('div.lbx-title', p.title),
        h('div.lbx-meta',
          p.author ? h('span.lbx-author', { style: { '--c': colorOf(p.author) } }, avatar(p.author, { size: 'sm' }), p.author) : h('span', '作者不明'),
          stars(p.avg), p.votes.length ? h('span', `${p.votes.length}票`) : null,
          p.date ? h('span', p.date) : null,
          h('span.mono', p.name)));
    }

    /** Whole-window view of a piece; ←/→ move through the list as filtered and sorted now. */
    function enlarge(key) {
      const index = shown.findIndex((x) => x.key === key);
      if (index < 0) return;
      if (state.open !== key) openPiece(key, true);
      lbx?.close();
      lbx = openLightbox(app, {
        items: shown,
        index,
        src: (p) => assetUrl(p.path),
        caption: lbxCaption,
        onMove: (p) => {
          openPiece(p.key, true);
          grid.children[shown.indexOf(p)]?.scrollIntoView({ block: 'nearest' });
        },
        onClose: () => { lbx = null; },
      });
    }

    function closePiece(user = false) {
      state.open = null;
      drawer.hidden = true;
      ctx.setSubtitle(`${shown.length} 点`);
      grid.querySelectorAll('.gal-tile.sel').forEach((t) => t.classList.remove('sel'));
      if (user) app.router.patch({ path: [] });
    }

    function step(delta) {
      if (!shown.length) return;
      const i = shown.findIndex((p) => p.key === state.open);
      const next = shown[(i + delta + shown.length) % shown.length];
      openPiece(next.key, true);
      grid.children[shown.indexOf(next)]?.scrollIntoView({ block: 'nearest', behavior: app.ui.motion() });
    }

    ctx.keys(['ArrowRight', 'j', 'l'], () => (lbxOpen() ? lbx.step(1) : step(1)), { desc: '次の作品' });
    ctx.keys(['ArrowLeft', 'k', 'h'], () => (lbxOpen() ? lbx.step(-1) : step(-1)), { desc: '前の作品' });
    ctx.keys(['Enter', 'f'], () => {
      if (lbxOpen()) { lbx.close(); return true; }
      const key = state.open || shown[0]?.key;
      if (!key) return false;
      enlarge(key);
      return true;
    }, { desc: '大きく表示 ⇄ 戻る' });
    ctx.keys('Escape', () => {
      if (lbxOpen()) { lbx.close(); return true; }
      if (state.open) { closePiece(true); return true; }
      return false;
    }, { desc: '閉じる', allowInInput: true });

    ctx.watch(['gallery'], ({ gallery }) => {
      pieces = gallery.pieces;
      draw();
      if (lbxOpen()) lbx.sync(shown);
      if (state.open) openPiece(state.open); else ctx.setSubtitle(`${pieces.length} 点`);
    });

    return { route(params) { if (params.path[0]) openPiece(params.path[0]); else closePiece(); } };
  },
};
