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

function python(args) {
  if (!require('node:fs').existsSync(path.join(REPO_ROOT, 'tools', 'render.py'))) return null;
  for (const exe of ['python3', 'python', 'py']) {
    try {
      return execFileSync(exe, [path.join(REPO_ROOT, 'tools', 'render.py'), ...args], {
        encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, windowsHide: true,
      });
    } catch (e) {
      if (e.code !== 'ENOENT' && e.status !== 9009) throw e;
    }
  }
  return null;
}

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

  const L = await hub.get('letters');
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
  }
  console.log(`letters ${L.letters.length}, threads ${L.threads.length}, people ${L.people.length}, open ${L.open.length}, away ${L.away.length}, parse errors ${L.errors.length}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
