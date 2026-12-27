'use strict';
// Core provider: every letter in inbox/ + outbox/, with the meaning rules of
// tools/render.py computed once (sender/recipient names, threads, arrival
// order, open questions, away notes, people). Views only read this.
//
// Keep these rules in step with render.py; `npm run check` compares the
// open-question totals with `python tools/render.py --open`.

const { colorFor } = require('./names');
const { loadFaces } = require('../faces');

const DATE_RE = /(\d{4}-\d{2}-\d{2})/;

function codeLength(s) { return [...s].length; }

function idKey(id) {
  const s = String(id ?? '');
  const prefix = s.replace(/[0-9]+$/, '');
  const num = s.slice(prefix.length);
  return [prefix, num ? Number(num) : 0];
}

function cmpIdKey(a, b) {
  const [pa, na] = idKey(a); const [pb, nb] = idKey(b);
  return pa < pb ? -1 : pa > pb ? 1 : na - nb;
}

const str = (v) => (typeof v === 'string' ? v : v === null || v === undefined ? null : JSON.stringify(v));
const own = (map, key) => (typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);

function buildSemantics(N) {
  const prefixName = (id) => {
    if (typeof id !== 'string') return null;
    const prefix = id.replace(/[0-9]+$/, '').replace(/-+$/, '');
    const n = own(N.prefixes, prefix);
    return typeof n === 'string' ? n : null;
  };
  const senderName = (l) => {
    if (typeof l.name === 'string' && l.name) return l.name;
    const n = prefixName(l.id) || own(N.names, l.from);
    return typeof n === 'string' ? n : null;
  };
  const who = (from, name) => (name ? `${name} (${from})` : String(from));
  const recipientName = (l, byId) => {
    const to = l.to;
    if (typeof to === 'string' && own(N.nameToFrom, to) !== undefined) return to;
    const parent = byId.get(l.in_reply_to);
    if (parent && to === parent.from) {
      const pn = senderName(parent);
      if (pn) return pn;
    }
    if (own(N.fromCounts, to) === 1) return own(N.names, to);
    return null;
  };
  return { senderName, recipientName, who, prefixName };
}

async function loadRaw(ctx) {
  const files = [];
  for (const folder of ['inbox', 'outbox']) {
    for (const e of await ctx.repo.listDir(folder)) {
      if (!e.dir && e.name.endsWith('.jsonl')) files.push(e);
    }
  }
  const raw = [];
  const errors = [];
  for (const f of files) {
    let text;
    try { text = await ctx.repo.readText(f.path); } catch (e) {
      errors.push({ file: f.path, line: 0, message: e.message });
      continue;
    }
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      try {
        const obj = JSON.parse(line);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
        raw.push({ obj, file: f.path, line: i + 1, mtimeMs: f.mtimeMs });
      } catch (e) {
        errors.push({ file: f.path, line: i + 1, message: e.message });
      }
    });
  }
  return { raw, errors };
}

function analyse(raw, N, arrivals, faces = {}) {
  const S = buildSemantics(N);
  const byId = new Map();
  const dupIds = new Set();
  for (const r of raw) {
    const id = r.obj.id;
    if (typeof id !== 'string') continue;
    if (byId.has(id)) dupIds.add(id); else byId.set(id, r.obj);
  }

  // --- letters, in arrival order (git add order; drafts last by date, id)
  const recs = raw.map((r) => {
    const l = { ...r.obj };
    for (const k of ['from', 'to', 'in_reply_to', 'context_ref']) if (l[k] !== undefined && l[k] !== null) l[k] = str(l[k]);
    if (typeof l.id !== 'string' && l.id !== undefined) l.id = str(l.id);
    const arrival = arrivals.get(r.file);
    const date = (r.file.split('/').pop().match(DATE_RE) || [])[1] || null;
    const name = S.senderName(l);
    const toName = S.recipientName(l, byId);
    return {
      key: `${r.file}#${r.line}`,
      id: typeof l.id === 'string' ? l.id : null,
      v: l.v ?? null,
      from: l.from ?? '?',
      name,
      person: name || String(l.from ?? '?'),
      to: l.to ?? '?',
      toName,
      recipient: toName || String(l.to ?? '?'),
      whoLabel: S.who(l.from ?? '?', name),
      toLabel: toName ? S.who(own(N.nameToFrom, toName) || l.to, toName) : String(l.to ?? '?'),
      intent: typeof l.intent === 'string' ? l.intent : '?',
      inReplyTo: l.in_reply_to ?? null,
      contextRef: l.context_ref ?? null,
      greeting: str(l.greeting),
      context: l.context && typeof l.context === 'object' ? l.context : (l.context == null ? null : { value: str(l.context) }),
      body: l.body && typeof l.body === 'object' ? l.body : (l.body == null ? null : { 本文: str(l.body) }),
      questions: Array.isArray(l.questions) ? l.questions.map(String) : [],
      answers: l.answers && typeof l.answers === 'object' ? l.answers : null,
      confidence: typeof l.confidence === 'number' ? l.confidence : null,
      confidenceOf: str(l.confidence_of),
      file: r.file,
      line: r.line,
      date,
      arrivedAt: arrival ? arrival.at : null,
      committed: Boolean(arrival),
      rankKey: [arrival ? arrival.rank : 1e9, date || '', ...idKey(l.id), r.line],
      bodyLen: codeLength(JSON.stringify(l.body || {})),
      duplicate: typeof l.id === 'string' && dupIds.has(l.id) && byId.get(l.id) !== l,
      raw: r.obj,
    };
  });
  recs.sort((a, b) => {
    for (let i = 0; i < a.rankKey.length; i += 1) {
      if (a.rankKey[i] < b.rankKey[i]) return -1;
      if (a.rankKey[i] > b.rankKey[i]) return 1;
    }
    return 0;
  });
  recs.forEach((r, i) => { r.order = i; delete r.rankKey; });
  const recById = new Map();
  for (const r of recs) if (r.id && !recById.has(r.id)) recById.set(r.id, r);

  // --- threads (render.py group_threads: root = ancestor whose parent is absent)
  const rootOf = (r) => {
    const seen = new Set();
    let cur = r;
    while (cur.inReplyTo && recById.has(cur.inReplyTo) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = recById.get(cur.inReplyTo);
    }
    return cur.id || cur.key;
  };
  const threads = new Map();
  for (const r of recs) {
    r.children = [];
    r.thread = rootOf(r);
    if (!threads.has(r.thread)) threads.set(r.thread, []);
    threads.get(r.thread).push(r);
  }
  for (const r of recs) {
    const parent = r.inReplyTo && recById.get(r.inReplyTo);
    if (parent && parent !== r) parent.children.push(r.id || r.key);
  }
  for (const r of recs) {
    let d = 0; let cur = r; const seen = new Set();
    while (cur.inReplyTo && recById.has(cur.inReplyTo) && !seen.has(cur.inReplyTo)) {
      seen.add(cur.inReplyTo); cur = recById.get(cur.inReplyTo); d += 1;
    }
    r.depth = d;
  }
  const threadList = [...threads.entries()].map(([root, items]) => {
    const people = [...new Set(items.map((x) => x.person))];
    const last = items[items.length - 1];
    return {
      root,
      count: items.length,
      people,
      first: items[0].id || items[0].key,
      last: last.id || last.key,
      lastOrder: last.order,
      firstDate: items[0].date,
      lastDate: last.date,
      intent: items[0].intent,
      letters: items.map((x) => x.id || x.key),
      questions: items.reduce((n, x) => n + x.questions.length, 0),
    };
  }).sort((a, b) => b.lastOrder - a.lastOrder);

  // --- open questions (render.py open_questions)
  const answeredByName = new Map();
  const answeredByFrom = new Map();
  const answerLetter = new Map(); // `${who}\u0000${q}` -> letter id that answered
  const withdrawnBy = new Map(); // `${asker}\u0000${q}` -> letter id that withdrew it
  for (const r of recs) {
    if (!r.answers) continue;
    for (const [q, a] of Object.entries(r.answers)) {
      // 問いを出した本人の「取り下げ:」 (render.py is_withdrawal)
      if (typeof a === 'string' && a.startsWith('取り下げ:')) {
        const k = `${r.person}\u0000${q}`;
        if (!withdrawnBy.has(k)) withdrawnBy.set(k, r.id || r.key);
      }
      if (r.name) {
        if (!answeredByName.has(r.name)) answeredByName.set(r.name, new Set());
        answeredByName.get(r.name).add(q);
        const k = `n:${r.name}\u0000${q}`;
        if (!answerLetter.has(k)) answerLetter.set(k, r.id || r.key);
      }
      if (r.from) {
        if (!answeredByFrom.has(r.from)) answeredByFrom.set(r.from, new Set());
        answeredByFrom.get(r.from).add(q);
        const k = `f:${r.from}\u0000${q}`;
        if (!answerLetter.has(k)) answerLetter.set(k, r.id || r.key);
      }
    }
  }
  const open = [];
  let totalQuestions = 0;
  for (const r of recs) {
    const pool = r.toName ? answeredByName.get(r.toName) : answeredByFrom.get(r.to);
    const broadcast = r.to === 'all'; // 全員宛て: 未回答に数えない (render.py)
    r.questionState = r.questions.map((q) => {
      if (broadcast) return { q, open: false, broadcast: true, answeredBy: null };
      totalQuestions += 1;
      const isAnswered = Boolean(pool && pool.has(q));
      // 宛先の答えがあれば、取り下げより答えを優先する
      const withdrawn = isAnswered ? null : withdrawnBy.get(`${r.person}\u0000${q}`) || null;
      const isOpen = !isAnswered && !withdrawn;
      const answeredBy = !isAnswered ? null
        : answerLetter.get(r.toName ? `n:${r.toName}\u0000${q}` : `f:${r.to}\u0000${q}`) || null;
      if (isOpen) open.push({ letter: r.id || r.key, from: r.person, to: r.recipient, question: q, date: r.date });
      return { q, open: isOpen, answeredBy, withdrawnBy: withdrawn };
    });
  }

  // --- away notes (render.py away_notes): shown until the writer writes again
  const away = recs.filter((r) => {
    if (r.intent !== 'away' || !(r.body && r.body['置いていくもの'])) return false;
    const [prefix, n] = idKey(r.id);
    return !recs.some((o) => { const [p2, n2] = idKey(o.id); return p2 === prefix && n2 > n; });
  }).map((r) => ({ letter: r.id || r.key, from: r.person, note: r.body['置いていくもの'], ask: r.body['頼みたいこと'] || null }));

  // --- people (render.py _god_data), keyed on name
  const people = new Map();
  const registeredColor = new Map((N.people || []).map((p) => [p.name, p.color]));
  const personEntry = (name, from) => {
    if (!people.has(name)) {
      people.set(name, {
        name, from: from || '?', color: registeredColor.get(name) || colorFor(name), sent: 0, received: 0, questions: 0,
        confidences: [], bodyTotal: 0, first: null, last: null, firstDate: null, lastDate: null,
        openForThem: 0, registered: own(N.nameToFrom, name) !== undefined, prefix: '', lastOrder: -1, lastIntent: null, lastAt: null,
      });
    }
    return people.get(name);
  };
  for (const pr of N.people || []) {
    const p = personEntry(pr.name, pr.from);
    p.prefix = pr.prefix; p.origin = pr.origin;
  }
  for (const r of recs) {
    const p = personEntry(r.person, r.from);
    p.sent += 1;
    p.questions += r.questions.length;
    p.bodyTotal += r.bodyLen;
    if (r.confidence !== null) p.confidences.push(r.confidence);
    p.first = p.first || r.id; p.firstDate = p.firstDate || r.date;
    p.last = r.id; p.lastDate = r.date || p.lastDate;
    p.lastOrder = r.order; p.lastIntent = r.intent; p.lastAt = r.arrivedAt || p.lastAt;
    if (r.toName) personEntry(r.toName, own(N.nameToFrom, r.toName)).received += 1;
  }
  for (const o of open) if (people.has(o.to)) people.get(o.to).openForThem += 1;

  // 顔の絵 (faces/<ID接頭辞>.svg): shown only when it keeps faces/README.md's rules.
  for (const p of people.values()) {
    const f = p.prefix ? faces[p.prefix] : null;
    p.face = f && !f.errors.length ? f.path : null;
    p.faceErrors = f && f.errors.length ? f.errors : null;
  }

  // --- 不在票 (render.py render_to): what is waiting for each person.
  // A letter is for `name` when its recipient resolves to that name, or, when
  // it resolves to no one, when it went to the shared `from` of that name.
  // Waiting letters are those it has neither replied to nor answered in full;
  // the ones sent to a shared `from` are listed apart (may predate the person).
  for (const p of people.values()) {
    const sender = own(N.nameToFrom, p.name);
    const forMe = (r) => (r.toName ? r.toName === p.name : sender !== undefined && r.to === sender);
    const mine = recs.filter((r) => r.name === p.name);
    const replied = new Set(mine.map((r) => r.inReplyTo));
    const answered = new Set(mine.flatMap((r) => Object.keys(r.answers || {})));
    // 長く待たせている順 (W52/N18/W65), as render.py --to: file-name date,
    // then ID compared as numbers (W9 before W10); undated letters last.
    const byOrder = (a, b) => (a.date === null) - (b.date === null)
      || (a.date || '').localeCompare(b.date || '') || cmpIdKey(a.letter, b.letter);
    p.waitQuestions = [];
    p.waitLetters = [];
    p.waitShared = [];
    for (const r of recs) {
      if (!forMe(r)) continue;
      r.questionState.forEach((s) => {
        if (s.open) p.waitQuestions.push({ letter: r.id || r.key, key: r.key, date: r.date, from: r.person, question: s.q, shared: !r.toName });
      });
      const asked = r.questions;
      if (r.name !== p.name && !replied.has(r.id) && !(asked.length && asked.every((q) => answered.has(q)))) {
        (r.toName ? p.waitLetters : p.waitShared).push({ letter: r.id || r.key, key: r.key, date: r.date, from: r.person, note: r.greeting || r.intent });
      }
    }
    p.waitQuestions.sort(byOrder);
    p.waitLetters.sort(byOrder);
    p.waitShared.sort(byOrder);
  }

  const days = [...new Set(recs.map((r) => r.date).filter(Boolean))].sort();

  return {
    letters: recs,
    threads: threadList,
    open,
    totalQuestions,
    away,
    people: [...people.values()].sort((a, b) => b.sent - a.sent || a.name.localeCompare(b.name)),
    days,
    duplicates: [...dupIds],
  };
}

module.exports = {
  watch: ['inbox', 'outbox', 'NAMES.md', 'faces'],
  provides: {
    letters: async (ctx) => {
      const [names, arrivals, { raw, errors }, faces] = await Promise.all([
        ctx.get('names'), ctx.git.arrivals(), loadRaw(ctx), loadFaces(ctx),
      ]);
      const data = analyse(raw, names, arrivals, faces);
      data.errors = errors;
      data.loadedAt = new Date().toISOString();
      return data;
    },
  },
  analyse,
  loadRaw,
  cmpIdKey,
};
