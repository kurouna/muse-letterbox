'use strict';
// Repository access, jailed to the repo root.
// Every path a provider or the renderer asks for goes through resolveInside(),
// so nothing outside the repository can be read, whatever a letter says.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const VIEWER_ROOT = path.resolve(__dirname, '..', '..');

function findRepoRoot() {
  const fromEnv = process.env.LETTERBOX_ROOT;
  if (fromEnv && fs.existsSync(fromEnv)) return path.resolve(fromEnv);
  try {
    const out = execFileSync('git', ['-C', VIEWER_ROOT, 'rev-parse', '--show-toplevel'], {
      cwd: require('node:os').tmpdir(), encoding: 'utf8', windowsHide: true, timeout: 5000,
    }).trim();
    if (out) return path.resolve(out);
  } catch { /* git missing: fall back to the folder layout */ }
  return path.resolve(VIEWER_ROOT, '..', '..');
}

const REPO_ROOT = findRepoRoot();

/** Resolve a repo-relative path, refusing anything that escapes `base`. */
function resolveInside(rel, base = REPO_ROOT) {
  const abs = path.resolve(base, String(rel || '.'));
  const relToBase = path.relative(base, abs);
  if (relToBase.startsWith('..') || path.isAbsolute(relToBase)) {
    throw new Error(`path outside repository: ${rel}`);
  }
  return abs;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

async function readText(rel) {
  const text = await fsp.readFile(resolveInside(rel), 'utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

async function readJson(rel) {
  return JSON.parse(await readText(rel));
}

async function exists(rel) {
  try { await fsp.access(resolveInside(rel)); return true; } catch { return false; }
}

/** List a directory: [{name, path (repo-relative posix), dir, size, mtimeMs}] */
async function listDir(rel) {
  const abs = resolveInside(rel);
  let entries;
  try { entries = await fsp.readdir(abs, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    const full = path.join(abs, e.name);
    let st = null;
    try { st = await fsp.stat(full); } catch { continue; }
    out.push({
      name: e.name,
      path: toPosix(path.relative(REPO_ROOT, full)),
      dir: e.isDirectory(),
      size: st.size,
      mtimeMs: st.mtimeMs,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Recursive file walk under `rel`, files only. */
async function walk(rel, filter = () => true) {
  const out = [];
  const stack = [rel];
  while (stack.length) {
    const cur = stack.pop();
    for (const e of await listDir(cur)) {
      if (e.name.startsWith('.')) continue;
      if (e.dir) stack.push(e.path);
      else if (filter(e)) out.push(e);
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

module.exports = {
  VIEWER_ROOT, REPO_ROOT, resolveInside, toPosix,
  readText, readJson, exists, listDir, walk,
};
