'use strict';
// Git service. No shell, a timeout on everything, and no credential prompts:
// a hidden prompt on Windows would otherwise hang the pull forever.

const os = require('node:os');
const { execFile } = require('node:child_process');
const { REPO_ROOT } = require('./repo');

const GIT_ENV = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_ASKPASS: '',
  LC_ALL: 'C.UTF-8',
  // Status polls must not hold index.lock, or a pull (or the user's own git) fails.
  GIT_OPTIONAL_LOCKS: '0',
};

function git(args, { timeout = 30000 } = {}) {
  return new Promise((resolve) => {
    // cwd outside the repo: on Windows a git.exe in the cwd would win over PATH.
    execFile('git', ['-C', REPO_ROOT, '-c', 'core.quotepath=false', '-c', 'i18n.logOutputEncoding=utf-8', ...args], {
      cwd: os.tmpdir(), env: GIT_ENV, windowsHide: true, timeout,
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error ? (error.code ?? 1) : 0,
        killed: Boolean(error && error.killed),
        stdout: stdout || '',
        stderr: stderr || '',
      });
    });
  });
}

/** origin/HEAD → { ref: 'origin/main', name: 'main' }; falls back to origin/main, origin/master. */
async function defaultBranch() {
  const sym = await git(['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  const candidates = [sym.ok ? sym.stdout.trim() : null, 'origin/main', 'origin/master'].filter(Boolean);
  for (const ref of candidates) {
    if ((await git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])).ok) return { ref, name: ref.replace(/^[^/]+\//, '') };
  }
  return null;
}

async function status() {
  const [head, branch, porcelain, upstream, upstreamHead, upstreamName] = await Promise.all([
    git(['rev-parse', '--short', 'HEAD']),
    git(['rev-parse', '--abbrev-ref', 'HEAD']),
    git(['status', '--porcelain', '--', '.', ':!tools/viewer']),
    git(['rev-list', '--left-right', '--count', 'HEAD...@{u}']),
    git(['rev-parse', '--short', '@{u}']),
    git(['rev-parse', '--abbrev-ref', '@{u}']),
  ]);
  if (head.code === 'ENOENT') return { available: false };
  let ahead = null; let behind = null;
  if (upstream.ok) {
    const [a, b] = upstream.stdout.trim().split(/\s+/).map(Number);
    ahead = a; behind = b;
  }
  const lastCommit = await git(['log', '-1', '--format=%cI%x09%s']);
  const [lastAt, lastSubject] = lastCommit.stdout.trim().split('\t');
  const def = await defaultBranch();
  let mainBehind = null; let mainAhead = null;
  if (def) {
    const r = await git(['rev-list', '--left-right', '--count', `HEAD...${def.ref}`]);
    if (r.ok) [mainAhead, mainBehind] = r.stdout.trim().split(/\s+/).map(Number);
  }
  return {
    available: true,
    head: head.stdout.trim(),
    branch: branch.stdout.trim(),
    dirty: porcelain.stdout.trim().split('\n').filter(Boolean).length,
    ahead, behind,
    upstream: upstreamHead.ok ? upstreamHead.stdout.trim() : null,
    upstreamName: upstreamName.ok ? upstreamName.stdout.trim() : null,
    // The remote's default branch (origin/main): the letters everyone sees.
    // A checkout left on another branch (a letter PR's branch, say) pulls
    // only that branch and silently falls behind it.
    defaultBranch: def ? def.name : null,
    onDefault: def ? branch.stdout.trim() === def.name : null,
    mainBehind, mainAhead,
    lastAt: lastAt || null,
    lastSubject: lastSubject || '',
  };
}

/** Classify a failed pull into a message a human can act on. */
function explain(result) {
  const text = `${result.stderr}\n${result.stdout}`;
  if (result.code === 'ENOENT') return 'git が見つかりません。PATH に git があるか確認してください。';
  if (result.killed) return 'git pull が時間切れになりました（30秒）。ネットワークか認証を確認してください。';
  if (/index\.lock/.test(text)) return '別の git 操作が進行中です（index.lock）。終わってから再試行してください。';
  if (/Not possible to fast-forward|diverged|non-fast-forward/i.test(text)) {
    return 'ローカルとリモートが分岐しています。fast-forward できないため、手動で解決してください。';
  }
  if (/would be overwritten|commit your changes or stash/i.test(text)) {
    return '未コミットの変更が上書きされるため中断しました。変更をコミットか stash してください。';
  }
  if (/terminal prompts disabled|Authentication failed|could not read Username/i.test(text)) {
    return '認証が必要です。ターミナルで一度 git pull して資格情報を保存してください。';
  }
  if (/Could not resolve host|unable to access|Connection timed out|Failed to connect/i.test(text)) {
    return 'リモートに接続できません。オフラインかもしれません。';
  }
  if (/no tracking information/i.test(text)) return 'このブランチには追跡先（upstream）がありません。';
  return (result.stderr || result.stdout || 'git pull に失敗しました。').trim().split('\n').slice(-3).join('\n');
}

/** Update the remote-tracking branch only; the working tree is untouched. */
async function fetch() {
  const result = await git(['fetch', '--quiet', '--no-tags'], { timeout: 30000 });
  if (result.ok) return { ok: true };
  return { ok: false, message: explain(result).replace(/git pull/g, 'git fetch') };
}

async function pull() {
  const before = await git(['rev-parse', 'HEAD']);
  const result = await git(['pull', '--ff-only', '--no-rebase'], { timeout: 30000 });
  if (!result.ok) {
    return { ok: false, message: explain(result), detail: (result.stderr || result.stdout).trim() };
  }
  const after = await git(['rev-parse', 'HEAD']);
  const changed = before.stdout.trim() !== after.stdout.trim();
  let files = [];
  if (changed) {
    const diff = await git(['diff', '--name-status', `${before.stdout.trim()}..${after.stdout.trim()}`]);
    files = diff.stdout.trim().split('\n').filter(Boolean).map((line) => {
      const [st, ...rest] = line.split('\t');
      // a rename lists the old path too: both may matter to a data key
      return { status: st, path: rest[rest.length - 1], paths: rest };
    });
  }
  return {
    ok: true,
    changed,
    message: changed ? `${files.length} ファイルを更新しました` : 'すでに最新です',
    files,
  };
}

// Arrival order: when each letter file was first added. One git call, cached by HEAD.
let arrivalCache = { head: null, map: new Map() };

async function arrivals() {
  const head = (await git(['rev-parse', 'HEAD'])).stdout.trim();
  if (head && head === arrivalCache.head) return arrivalCache.map;
  const out = await git(['log', '--reverse', '--diff-filter=A', '--format=@%cI', '--name-only',
    '--', 'inbox', 'outbox'], { timeout: 20000 });
  const map = new Map();
  let at = null;
  for (const raw of out.stdout.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('@')) { at = line.slice(1); continue; }
    if (line.endsWith('.jsonl') && !map.has(line)) map.set(line, { rank: map.size, at });
  }
  arrivalCache = { head, map };
  return map;
}

module.exports = { git, status, fetch, pull, arrivals };
