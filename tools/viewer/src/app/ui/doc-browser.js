// Master/detail browser for Markdown documents (announcements, garden,
// proposals, events...). The plugin supplies items and, optionally, how a
// row and the header of a document look and what goes below the text.
//
// docBrowser(ctx, {
//   items: [{ id, title, path, text, date, search }],
//   row(item) -> Node, head(item) -> Node, extra(item) -> Node,
//   group(item) -> string, tools: Node (above the list), emptyText,
// }) -> { setItems(items), select(id) }

import { h, mount, icon, ICONS } from './dom.js';
import { selectList } from './select-list.js';
import { searchField, empty } from './components.js';
import { markdown, splitTitle } from './markdown.js';
import { shortDate } from './format.js';

export function docBrowser(ctx, opts) {
  const { app } = ctx;
  let items = opts.items || [];
  let q = ctx.params.query.q || '';
  let selected = ctx.params.path[0] || null;
  const reader = h('div.pane-reader');
  const count = h('div.pane-count');

  const defaultRow = (it) => h('div.drow',
    h('div.drow-title', it.title),
    h('div.drow-meta', it.date ? h('span', shortDate(it.date)) : null, h('span.mono', it.path.split('/').pop())));

  const list = selectList({
    key: (it) => it.id,
    render: opts.row || defaultRow,
    group: opts.group,
    keys: ctx.keys,
    emptyText: opts.emptyText || '該当なし',
    onSelect: (it, { user }) => {
      selected = it.id;
      show(it);
      if (user) app.router.patch({ path: [it.id] });
    },
  });

  const tools = h('div.pane-tools',
    searchField({ placeholder: opts.placeholder || '絞り込み…', value: q, onInput: (v) => { q = v; apply(); app.router.patch({ query: { q: v } }); } }),
    opts.tools || null,
    count);
  mount(ctx.el, h('div.split', { class: opts.wide ? 'wide-list' : '' }, h('div.pane-list', tools, list.el), reader));

  function apply() {
    const needle = q.trim().toLowerCase();
    const filtered = items.filter((it) => (opts.filter ? opts.filter(it) : true)
      && (!needle || `${it.title}\n${it.search || ''}\n${it.text || ''}`.toLowerCase().includes(needle)));
    count.textContent = `${filtered.length} 件${filtered.length !== items.length ? ` / ${items.length}` : ''}`;
    const sel = filtered.some((it) => it.id === selected) ? selected : filtered[0]?.id;
    list.setItems(filtered, sel);
    if (sel) list.select(sel); else mount(reader, empty(opts.emptyText || '該当なし'));
  }

  let shownId = null;
  function show(it) {
    const top = reader.scrollTop;
    ctx.setSubtitle(it.title);
    const { body } = splitTitle(it.text || '');
    mount(reader, h('div.reader-inner.doc',
      opts.head ? opts.head(it) : h('div.doc-head', h('h1', it.title),
        h('div.doc-meta', it.date ? h('span', shortDate(it.date)) : null, h('span.mono', it.path))),
      opts.before ? opts.before(it) : null,
      markdown(body, { base: it.path, openExternal: app.openExternal, onLink: (href, base) => app.openRepoLink(href, base), shiftHeadings: 0 }),
      opts.extra ? opts.extra(it) : null,
      h('div.doc-foot', h('button.foot-link', { type: 'button', onclick: () => app.reveal(it.path) }, icon(ICONS.folder, { size: 13 }), ` ${it.path}`))));
    reader.scrollTop = shownId === it.id ? top : 0;
    shownId = it.id;
  }

  apply();
  return {
    setItems(next) { items = next; apply(); },
    refilter() { apply(); },
    select(id) { if (items.some((it) => it.id === id)) { selected = id; apply(); } },
    current: () => items.find((it) => it.id === selected),
  };
}
