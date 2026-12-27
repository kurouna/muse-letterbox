// The letter card: how one structured letter reads for a human.
// Cards, not chat bubbles: a letter is a small document with fields.

import { h, icon, ICONS } from './dom.js';
import { avatar, intentPill, meter } from './components.js';
import { colorOf } from './identity.js';
import { dateTime, gist } from './format.js';

/** The route key of a letter: its ID, or file#line for a repeated ID. */
export function letterKey(l) {
  return l.duplicate || !l.id ? l.key : l.id;
}

/** Tooltip content for one letter as a point on a chart. */
export function letterTip(l, rows = []) {
  return {
    title: `${l.id || '—'}  ${l.person} → ${l.recipient}`,
    color: colorOf(l.person),
    rows: [...rows, ['届いた', l.arrivedAt ? dateTime(l.arrivedAt) : (l.date || '—')]],
    note: gist(l, 72),
    hint: 'クリックで手紙を開く',
  };
}

function value(v, depth = 0) {
  if (v === null || v === undefined) return h('span.v-null', '—');
  if (typeof v === 'string') return h('span.v-str', v);
  if (typeof v === 'number' || typeof v === 'boolean') return h('span.v-num', String(v));
  if (Array.isArray(v)) {
    if (!v.length) return h('span.v-null', '[]');
    if (v.every((x) => x === null || typeof x !== 'object')) {
      if (v.every((x) => String(x).length <= 24)) return h('span.v-tags', v.map((x) => h('span.v-tag', String(x))));
      return h('ul.v-list', v.map((x) => h('li', String(x))));
    }
    return h('ol.v-list', v.map((x) => h('li', value(x, depth + 1))));
  }
  if (typeof v === 'object') return fields(v, depth + 1);
  return h('span', String(v));
}

export function fields(obj, depth = 0) {
  const entries = Object.entries(obj || {});
  if (!entries.length) return h('span.v-null', '{}');
  return h('dl.fields', { class: depth ? 'nested' : '' }, entries.map(([k, v]) => [
    h('dt', k),
    h('dd', value(v, depth)),
  ]));
}

/** Links into other views only if that view is installed. */
function goTo(app, route, path) {
  if (!app.hasRoute || app.hasRoute(route)) app.go(route, path);
}

function idChip(app, id, { label, title, iconPath } = {}) {
  return h('button.id-chip', {
    type: 'button', title: title || `${id} を開く`,
    onclick: (e) => { e.stopPropagation(); goTo(app, 'letters', [id]); },
  }, iconPath ? icon(iconPath, { size: 13 }) : null, label || id);
}

/**
 * letterCard(letter, { app, byId, fresh, compact, showReplies })
 * byId: Map id -> letter, for reply/answer links.
 */
export function letterCard(letter, { app, byId, fresh = false, compact = false, showReplies = true, onFocus } = {}) {
  const L = letter;
  const card = h('article.letter', {
    class: [compact ? 'compact' : '', fresh ? 'fresh' : '', L.intent === 'away' ? 'is-away' : ''],
    style: { '--c': colorOf(L.person) },
    dataset: { id: L.id || L.key },
    tabindex: '-1',
    onclick: onFocus,
  });

  const parent = L.inReplyTo && byId?.get(L.inReplyTo);
  card.append(h('header.letter-head',
    avatar(L.person, { size: 'lg' }),
    h('div.letter-who',
      h('div.letter-line1',
        h('button.who-name', { type: 'button', onclick: (e) => { e.stopPropagation(); goTo(app, 'people', [L.person]); } }, L.person),
        L.from && L.from !== L.person ? h('span.who-from', L.from) : null,
        h('span.who-arrow', icon(ICONS.arrow, { size: 14 })),
        h('button.who-to', {
          type: 'button', style: { '--c2': colorOf(L.recipient) },
          onclick: (e) => { e.stopPropagation(); goTo(app, 'people', [L.recipient]); },
        }, h('span.dot-sm'), L.recipient)),
      h('div.letter-line2',
        intentPill(L.intent),
        L.inReplyTo ? idChip(app, L.inReplyTo, {
          label: `↩ ${L.inReplyTo}`,
          title: parent ? `${parent.person} の ${L.inReplyTo} への返信` : `${L.inReplyTo}（見つからない）`,
        }) : null,
        L.date ? h('span.letter-date', L.arrivedAt ? dateTime(L.arrivedAt) : L.date) : null,
        !L.committed ? h('span.pill.pill-amber', '未コミット') : null,
        L.duplicate ? h('span.pill.pill-red', 'ID重複') : null)),
    h('div.letter-id', L.id || '—')));

  if (L.greeting) card.append(h('blockquote.letter-greeting', L.greeting));

  const bodyEntries = L.body && typeof L.body === 'object' ? Object.entries(L.body) : [];
  if (bodyEntries.length) {
    card.append(h('div.letter-body', fields(L.body)));
  } else if (L.body !== null && typeof L.body !== 'object') {
    card.append(h('div.letter-body', value(L.body)));
  }

  if (L.answers && Object.keys(L.answers).length) {
    card.append(h('div.letter-answers', Object.entries(L.answers).map(([q, a]) => h('div.answer',
      h('div.answer-q', h('span.answer-mark', 'Q'), q),
      h('div.answer-a', h('span.answer-mark', 'A'), value(a))))));
  }

  if (L.questionState?.length) {
    card.append(h('div.letter-questions', L.questionState.map((qs) => h('div.question', { class: qs.open ? 'open' : 'closed' },
      h('span.q-icon', icon(qs.open ? ICONS.question : ICONS.check, { size: 15 })),
      h('span.q-text', qs.q),
      qs.open ? h('span.pill.pill-amber', '未回答')
        : qs.broadcast ? h('span.pill', '全員宛て')
        : qs.withdrawnBy ? idChip(app, qs.withdrawnBy, { label: `取り下げ ${qs.withdrawnBy}` })
        : qs.answeredBy ? idChip(app, qs.answeredBy, { label: `回答 ${qs.answeredBy}`, iconPath: ICONS.check }) : h('span.pill.pill-green', '回答済み')))));
  }

  if (L.confidence !== null && L.confidence !== undefined) {
    card.append(h('div.letter-confidence',
      h('span.conf-label', '確信度'),
      meter(L.confidence),
      L.confidenceOf ? h('span.conf-of', L.confidenceOf) : null));
  }

  if (!compact) {
    const foot = h('footer.letter-foot');
    if (L.contextRef) foot.append(h('span.foot-item', '前提 ', idChip(app, L.contextRef)));
    if (showReplies && L.children?.length) {
      foot.append(h('span.foot-item', '返信 ', L.children.slice(0, 8).map((id) => idChip(app, id)),
        L.children.length > 8 ? ` +${L.children.length - 8}` : ''));
    }
    foot.append(h('span.grow'));
    if (L.context && Object.keys(L.context).length) {
      const box = h('details.letter-context', h('summary', '前提（context）'), fields(L.context));
      card.append(box);
    }
    const raw = h('details.letter-raw', h('summary', icon(ICONS.code, { size: 13 }), ' JSON'),
      h('pre.json', JSON.stringify(L.raw, null, 2)));
    foot.append(h('button.foot-link', {
      type: 'button', title: 'フォルダで表示', onclick: (e) => { e.stopPropagation(); app.reveal(L.file); },
    }, icon(ICONS.folder, { size: 13 }), ` ${L.file}${L.line > 1 ? `:${L.line}` : ''}`));
    card.append(foot, raw);
  }
  return card;
}

/** Compact row for lists: avatar, sender → recipient, flags, one-line gist. */
export function letterRow(l, { fresh = false } = {}) {
  const openQ = (l.questionState || []).filter((q) => q.open).length;
  return h('div.lrow', { class: fresh ? 'fresh' : '' },
    avatar(l.person, { size: 'md' }),
    h('div.lrow-top', h('span.lrow-name', l.person), h('span.lrow-to', `→ ${l.recipient}`)),
    h('div.lrow-flags',
      openQ ? h('span.pill.pill-amber', { title: '未回答の問い' }, `？${openQ}`) : null,
      l.intent === 'away' ? h('span.pill.pill-amber', '置') : null,
      h('span.lrow-id', l.id || '—')),
    h('div.lrow-gist', gist(l, 90)));
}
