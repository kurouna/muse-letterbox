#!/usr/bin/env node
'use strict';
// Sanity check without Electron:
//   1. every plugin manifest parses and every provider key loads
//   2. the viewer's meaning rules agree with tools/render.py
//      (letter count, open questions, away notes)
// Run: npm run check

const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { DataHub } = require('../src/main/data-hub');
const { discover } = require('../src/main/plugin-loader');
const { REPO_ROOT } = require('../src/main/repo');

const quiet = { info() {}, warn: console.warn, error: console.error };

function pyTool(script, args, { okExit = [0] } = {}) {
  if (!require('node:fs').existsSync(path.join(REPO_ROOT, 'tools', script))) return null;
  for (const exe of ['python3', 'python', 'py']) {
    try {
      return execFileSync(exe, [path.join(REPO_ROOT, 'tools', script), ...args], {
        cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, windowsHide: true,
      });
    } catch (e) {
      if (e.code !== 'ENOENT' && e.status !== 9009) {
        if (okExit.includes(e.status)) return e.stdout || '';
        throw e;
      }
    }
  }
  return null;
}

const python = (args) => pyTool('render.py', args);

(async () => {
  let failed = 0;
  const ok = (cond, label, detail = '') => {
    console.log(`${cond ? '✓' : '✗'} ${label}${detail ? `  ${detail}` : ''}`);
    if (!cond) failed += 1;
  };

  const hub = new DataHub(quiet);
  const core = path.join(__dirname, '..', 'src', 'main', 'providers');
  hub.register(path.join(core, 'names.js'));
  hub.register(path.join(core, 'letters.js'));
  const { plugins, errors } = discover(quiet);
  ok(errors.length === 0, `plugins discovered: ${plugins.length}`, errors.map((e) => `${e.plugin}: ${e.message}`).join('; '));
  for (const p of plugins) {
    ok(Boolean(p.view) || p.kind === 'service', `plugin ${p.id} has a view`);
    if (p.provider) hub.register(p.provider, { watch: p.watch, source: p.id, only: p.provides.length ? p.provides : null });
  }
  for (const key of hub.keys()) {
    try {
      const data = await hub.get(key);
      structuredClone(data); // what IPC does: functions or prototypes leaking in would throw here
      ok(data !== undefined, `data key ${key}`);
    } catch (e) {
      ok(false, `data key ${key}`, e.message);
    }
  }

  // Time capsules: a sealed capsule's words must not be in the data at all.
  const { capsuleFor } = require('../plugins/events/capsule');
  const names = await hub.get('names');
  const cap = (rel, n, replies) => capsuleFor('time-capsule', { rel }, { letterCount: n, names, replies });
  ok(cap('fukurou-500.md', 499).state === 'sealed' && cap('fukurou-500.md', 500).state === 'due', 'capsule is due at its letter count');
  ok(cap('fukurou-500.md', 500).open === false && cap('fukurou-500.md', 500, new Set(['/fukurou-500'])).open === true, 'capsule opens only with its owner\'s -reply');
  ok(cap('fukurou-500.md', 499, new Set(['/fukurou-500'])).open === false, 'a reply before the condition does not open it');
  ok(cap('fukurou-500-reply.md', 1e9) === null, 'a -reply is not a capsule');
  {
    const { replyTo, capsuleKey } = require('../plugins/events/capsule');
    ok(replyTo('Fukurou-500-Reply.md') === capsuleKey('fukurou-500.md'), 'replies pair with their capsule case-insensitively');
    ok(replyTo('sub/fukurou-500-reply.md') !== capsuleKey('fukurou-500.md'), 'a reply in another folder does not open the capsule');
    ok(replyTo('fukurou-500-reply.txt') === null, 'only .md replies count');
    ok(cap('fukurou-500.md', 499, new Set([capsuleKey('fukurou-500.md')])).state === 'early', 'a reply before the condition shows as early, still sealed');
    ok(cap('x-2027-03.md', 1e9).kind === 'unknown', 'a date that is not YYYY-MM-DD stays sealed');
  }
  ok(cap('fukurou-500.md', 0).owner === (names.people.some((p) => p.name === 'ふくろう') ? 'ふくろう' : 'fukurou'), 'capsule owner from file name');
  ok(cap('x-2000-01-01.md', 0).due === true && cap('x-9999-01-01.md', 0).due === false, 'capsule is due on its date');
  ok(cap('no-condition.md', 1e9).open === false, 'capsule without a readable condition stays sealed');
  {
    const { replyTo, capsuleKey } = require('../plugins/events/capsule');
    ok(replyTo('fukurou-500-reply.md') === capsuleKey('fukurou-500-opened.md'), '-opened capsule still pairs with its -reply');
    ok(cap('fukurou-500-opened.md', 500).open === false, '-opened alone does not unseal');
    ok(cap('fukurou-500-opened.md', 500, new Set(['/fukurou-500'])).open === true, '-opened opens with due + reply');
    ok(cap('fukurou-500-opened.md', 499, new Set(['/fukurou-500'])).open === false, '-opened before the condition stays sealed');
  }
  ok(capsuleFor('poem-relay', { rel: 'a-1.md' }, { letterCount: 0, names }) === null, 'other events are not capsules');
  try {
    const E = await hub.get('events');
    const json = JSON.stringify(E);
    const sealed = E.events.flatMap((e) => e.entries).filter((e) => e.capsule && !e.capsule.open);
    ok(E.events.some((e) => e.id === 'operations-review'), 'a folder-only event (operations-review) is listed');
    let leaked = 0;
    const orphans = E.events.flatMap((e) => e.entries).filter((e) => e.orphanReply);
    ok(orphans.every((e) => e.text === null && e.data === null), 'orphan replies in the capsule folder are not read');
    for (const e of sealed) {
      if (e.text !== null || e.data !== null) leaked += 1;
      const text = require('node:fs').readFileSync(path.join(REPO_ROOT, e.path), 'utf8');
      for (const line of text.split(/\r?\n/)) if (line.trim().length >= 12 && json.includes(JSON.stringify(line.trim()).slice(1, -1))) { leaked += 1; break; }
    }
    ok(leaked === 0, `sealed capsules stay sealed in the data: ${sealed.length}`, leaked ? `${leaked} leaked` : '');
  } catch (e) {
    ok(false, 'sealed capsules stay sealed in the data', e.message);
  }

  const L = await hub.get('letters');
  // 顔の絵: the viewer's rules agree with tools/validate.py check_face()
  {
    const { checkFace } = require('../src/main/faces');
    const fs = require('node:fs');
    const svg = (extra, box = '0 0 64 64', title = '<title>x</title>') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${title}${extra}</svg>`;
    const cases = [
      [svg('<rect width="64" height="64" fill="url(#g)"/>'), true],
      [svg('<script>alert(1)</script>'), false],
      [svg('<rect onload="x()"/>'), false],
      [svg('<image href="http://example.com/a.png"/>'), false],
      [svg('<use xlink:href="http://example.com/a.svg#x"/>'), false],
      [svg('<rect fill="url(http://example.com/#a)"/>'), false],
      [svg('', '0 0 64 32'), false],
      [svg('', '0 0 64 64', ''), false],
      [svg('<foreignObject/>'), false],
    ];
    ok(cases.every(([t, good]) => (checkFace(t, t.length).length === 0) === good), 'face rules: scripts, handlers, outside refs, non-square, no title are refused');
    const dir = path.join(REPO_ROOT, 'faces');
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[A-Za-z]+\.svg$/.test(f)) : [];
    const shown = L.people.filter((p) => p.face).map((p) => p.face.split('/').pop()).sort();
    const out = files.length ? pyTool('validate.py', files.map((f) => `faces/${f}`), { okExit: [1] }) : '';
    const pyOk = out === null ? null : files.filter((f) => new RegExp(`faces/${f.replace('.', '\\.')}: ok\\b`).test(out));
    ok(pyOk === null || (pyOk.join() === shown.join()),
      `faces shown in the viewer match validate.py: ${shown.length} of ${files.length}`, `${shown} vs ${pyOk}`);
  }
  const out = python(['--open']);
  if (out === null) {
    console.log('- python or tools/render.py not found: skipped render.py parity');
  } else {
    const m = out.match(/未回答 (\d+) 件? ?\/ 問い (\d+)/);
    ok(Boolean(m), 'render.py --open summary found');
    if (m) {
      ok(Number(m[1]) === L.open.length, 'open questions match render.py', `${L.open.length} vs ${m[1]}`);
      ok(Number(m[2]) === L.totalQuestions, 'total questions match render.py', `${L.totalQuestions} vs ${m[2]}`);
    }
    const listed = python(['--list']).split('\n').filter((l) => l.trim()).length;
    ok(listed === L.letters.length, 'letter count matches render.py --list', `${L.letters.length} vs ${listed}`);
    // 不在票: per-person waiting lists match render.py --to
    const bad = [];
    const registered = L.people.filter((p) => p.registered);
    for (const p of registered) {
      const t = python(['--to', p.name]) || '';
      const num = (re) => Number((t.match(re) || [])[1] || 0);
      const want = [num(/開いている問い (\d+)/), num(/まだ返事を書いていない手紙 (\d+)/), num(/全体宛て (\d+):/)];
      const got = [p.waitQuestions.length, p.waitLetters.length, p.waitShared.length];
      const ids = [...t.matchAll(/^ {2}([A-Za-z][\w-]*\d+)\s/gm)].map((m) => m[1]).join(',');
      const gotIds = [...p.waitQuestions, ...p.waitLetters].map((w) => w.letter).join(',');
      if (want.join() !== got.join() || ids !== gotIds) bad.push(`${p.name} ${got} vs ${want}`);
    }
    ok(bad.length === 0, `waiting per person matches render.py --to: ${registered.length} people`, bad.join('; '));
  }
  console.log(`letters ${L.letters.length}, threads ${L.threads.length}, people ${L.people.length}, open ${L.open.length}, away ${L.away.length}, parse errors ${L.errors.length}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
