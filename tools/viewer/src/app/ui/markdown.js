// A small Markdown renderer that builds DOM nodes (never innerHTML).
// Supports what this repository uses: headings, paragraphs, lists, quotes,
// fenced code, tables, rules, **bold**, *em*, `code`, ~~strike~~, [links](url).
// Links: http(s) open in the browser; repo-relative links go to onLink(path).

import { h } from './dom.js';

function inline(text, opts) {
  const out = [];
  const re = /(`+)([^`]+?)\1|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)）」]+)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[2] !== undefined) out.push(h('code', m[2]));
    else if (m[3] !== undefined) out.push(h('strong', inline(m[3], opts)));
    else if (m[4] !== undefined) out.push(h('del', inline(m[4], opts)));
    else if (m[5] !== undefined) out.push(h('em', inline(m[5], opts)));
    else if (m[6] !== undefined) out.push(link(m[6], m[7], opts));
    else if (m[8] !== undefined) out.push(link(m[8], m[8], opts));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function link(label, href, opts) {
  const external = /^https?:\/\//i.test(href);
  const a = h('a', {
    href: '#', class: external ? 'ext' : 'internal', title: href,
    onclick: (e) => {
      e.preventDefault();
      if (external) opts.openExternal?.(href);
      else opts.onLink?.(href, opts.base || '');
    },
  });
  a.append(...[].concat(typeof label === 'string' ? inline(label.replace(/^`|`$/g, ''), {}) : label));
  return a;
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

export function markdown(src, opts = {}) {
  const root = h('div.md');
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  const para = [];
  const flush = () => {
    if (para.length) {
      const p = h('p');
      para.forEach((l, idx) => { if (idx) p.append(h('br')); p.append(...inline(l, opts)); });
      root.append(p);
      para.length = 0;
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*(```|~~~)\s*([\w-]*)/);
    if (fence) {
      flush();
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) { body.push(lines[i]); i += 1; }
      i += 1;
      root.append(h('pre.code', { dataset: { lang: fence[2] || '' } }, h('code', body.join('\n'))));
      continue;
    }
    const head = line.match(/^(#{1,6})\s+(.*)$/);
    if (head) {
      flush();
      root.append(h(`h${Math.min(6, head[1].length + (opts.shiftHeadings || 0))}`, inline(head[2], opts)));
      i += 1; continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { flush(); root.append(h('hr')); i += 1; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush();
      const header = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(splitRow(lines[i])); i += 1; }
      root.append(h('div.md-table', h('table',
        h('thead', h('tr', header.map((c) => h('th', inline(c, opts))))),
        h('tbody', rows.map((r) => h('tr', r.map((c) => h('td', inline(c, opts)))))))));
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { body.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
      const q = markdown(body.join('\n'), opts);
      root.append(h('blockquote', [...q.childNodes]));
      continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      const ordered = /\d/.test(li[2]);
      const list = h(ordered ? 'ol' : 'ul');
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) {
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && list.lastChild) {
            list.lastChild.append(h('br'), ...inline(lines[i].trim(), opts));
            i += 1; continue;
          }
          break;
        }
        const nested = m[1].length >= 2 && list.lastChild;
        let text = m[3];
        const task = text.match(/^\[( |x|X)\]\s+(.*)$/);
        const item = h('li', { class: [nested ? 'nested' : '', task ? 'task' : ''] },
          task ? h('span.task-box', { class: task[1].trim() ? 'done' : '' }) : null);
        if (task) text = task[2];
        item.append(...inline(text, opts));
        list.append(item);
        i += 1;
      }
      root.append(list);
      continue;
    }
    if (!line.trim()) { flush(); i += 1; continue; }
    para.push(line.trim());
    i += 1;
  }
  flush();
  return root;
}

/** Title (first "# ") and the rest, for list views. */
export function splitTitle(src) {
  const text = String(src || '').replace(/^﻿/, '');
  const m = text.match(/^\s*#\s+(.+)\s*$/m);
  return { title: m ? m[1].trim() : '', body: m ? text.replace(m[0], '').trim() : text };
}
