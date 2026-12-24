'use strict';
// muse-letterbox viewer: main process.
//
// Security model: everything shown comes from letters and files that any AI
// can add through an auto-merged PR, so it is treated as untrusted.
// - renderer: contextIsolation + sandbox, no Node, strict CSP
// - UI served from app://viewer/ (the viewer folder only)
// - repository images served from asset://repo/ (gallery/ and faces/ only), shown via <img>
// - no navigation, no new windows; only http(s) links open, in the system browser

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, protocol, shell, nativeTheme, Menu } = require('electron');

const repo = require('./repo');
const git = require('./git');
const { DataHub } = require('./data-hub');
const { discover, publicManifest } = require('./plugin-loader');
const { RepoWatcher } = require('./watcher');

const DEV = process.argv.includes('--dev');
const SMOKE = process.argv.some((a) => a.startsWith('--smoke='));
const ASSET_FOLDERS = ['gallery/', 'faces/'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const UI_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' asset: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'asset', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function respondFile(abs, extraHeaders = {}) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) return new Response('not found', { status: 404 });
    const body = fs.readFileSync(abs);
    const type = MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...extraHeaders },
    });
  } catch {
    return new Response('not found', { status: 404 });
  }
}

function registerProtocols() {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    if (url.host !== 'viewer') return new Response('forbidden', { status: 403 });
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'src/app/index.html';
    if (rel.startsWith('node_modules/') || rel.startsWith('src/main/')) {
      return new Response('forbidden', { status: 403 });
    }
    let abs;
    try { abs = repo.resolveInside(rel, repo.VIEWER_ROOT); } catch { return new Response('forbidden', { status: 403 }); }
    return respondFile(abs, path.extname(abs) === '.html' ? { 'Content-Security-Policy': UI_CSP } : {});
  });

  protocol.handle('asset', (request) => {
    const url = new URL(request.url);
    if (url.host !== 'repo') return new Response('forbidden', { status: 403 });
    let abs;
    try { abs = repo.resolveInside(decodeURIComponent(url.pathname).replace(/^\/+/, '')); } catch { return new Response('forbidden', { status: 403 }); }
    const rel = repo.toPosix(path.relative(repo.REPO_ROOT, abs));
    if (!ASSET_FOLDERS.some((f) => rel.startsWith(f))) return new Response('forbidden', { status: 403 });
    if (!MIME[path.extname(abs).toLowerCase()]?.startsWith('image/')) return new Response('forbidden', { status: 403 });
    // Even inside an <img>, an SVG gets no scripts and no outside fetches.
    return respondFile(abs, { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" });
  });
}

let win = null;
let hub = null;
let pluginInfo = { plugins: [], errors: [] };
let watcher = null;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function buildHub() {
  hub = new DataHub(console);
  const core = path.join(__dirname, 'providers');
  hub.register(path.join(core, 'names.js'), { source: 'core' });
  hub.register(path.join(core, 'letters.js'), { source: 'core' });
  pluginInfo = discover(console);
  for (const p of pluginInfo.plugins) {
    if (!p.provider) continue;
    try {
      hub.register(p.provider, { watch: p.watch, source: p.id, only: p.provides.length ? p.provides : null });
    } catch (e) {
      pluginInfo.errors.push({ plugin: p.id, message: `provider: ${e.message}` });
      console.warn(`[plugins] ${p.id} provider failed: ${e.message}`);
    }
  }
}

function registerIpc() {
  ipcMain.handle('lb:plugins', () => ({
    plugins: pluginInfo.plugins.map(publicManifest),
    errors: pluginInfo.errors,
    dataKeys: hub.keys(),
  }));

  ipcMain.handle('lb:data', async (_e, key) => {
    if (typeof key !== 'string' || !hub.keys().includes(key)) throw new Error(`unknown data key: ${key}`);
    return hub.get(key);
  });

  ipcMain.handle('lb:git-status', () => git.status());

  // fetch and pull never overlap (both write under .git).
  let gitQueue = Promise.resolve();
  const serial = (fn) => { const run = gitQueue.then(fn, fn); gitQueue = run.catch(() => {}); return run; };

  ipcMain.handle('lb:git-fetch', () => serial(() => git.fetch()));

  ipcMain.handle('lb:git-pull', () => serial(async () => {
    watcher?.pause();
    let covered = null; // paths whose change this pull already delivered
    try {
      const result = await git.pull();
      if (result.ok && result.changed) {
        // Only the data keys whose files the pull touched (and what reads
        // them): a pull that brings one letter must not reload the gallery.
        const paths = result.files.flatMap((f) => f.paths || [f.path]);
        const keys = paths.length ? hub.invalidate(hub.keysForPaths(paths)) : hub.invalidateAll();
        covered = new Set(paths);
        // Returned with the result rather than sent as lb:changed: an event and
        // an invoke reply may arrive in either order, and the caller must see
        // the new data once the pull resolves (to tell which letters are new).
        return { ...result, keys, paths };
      }
      return result;
    } finally {
      // Changes seen meanwhile are delivered now, minus the pull's own writes.
      watcher?.resume({ ignore: covered });
    }
  }));

  ipcMain.handle('lb:reload', () => {
    const keys = hub.invalidateAll();
    send('lb:changed', { keys, reason: 'reload', files: [] });
    return { keys };
  });

  ipcMain.handle('lb:open-external', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) return shell.openExternal(url);
    return false;
  });

  ipcMain.handle('lb:reveal', (_e, rel) => {
    try { shell.showItemInFolder(repo.resolveInside(rel)); return true; } catch { return false; }
  });

  ipcMain.handle('lb:info', () => ({
    repoRoot: repo.REPO_ROOT,
    versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
    platform: process.platform,
    dev: DEV,
    smoke: SMOKE,
  }));

  ipcMain.handle('lb:theme', (_e, mode) => {
    if (['system', 'light', 'dark'].includes(mode)) nativeTheme.themeSource = mode;
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0E1116',
    title: 'muse-letterbox 観察デッキ',
    autoHideMenuBar: true,
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: true,
    },
  });
  win.once('ready-to-show', () => win.show());

  const { webContents } = win;
  webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://viewer/')) e.preventDefault();
  });
  webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      webContents.toggleDevTools();
      e.preventDefault();
    }
  });
  win.loadURL('app://viewer/src/app/index.html');
  if (DEV) webContents.openDevTools({ mode: 'detach' });
  const smoke = process.argv.find((a) => a.startsWith('--smoke='));
  if (smoke) runSmoke(smoke.slice('--smoke='.length));
}

// `electron . --smoke=<dir>`: visit every view, save a screenshot of each and
// the console log, then quit. Used by `npm run smoke` to check the UI.
function runSmoke(outDir) {
  const out = path.resolve(outDir);
  fs.mkdirSync(out, { recursive: true });
  const log = [];
  win.webContents.on('console-message', (e) => {
    const { level, message, lineNumber, sourceId } = e;
    log.push(`[${level}] ${message} (${sourceId}:${lineNumber})`);
  });
  const extra = (process.env.LB_SMOKE_ROUTES || '').split(',').filter(Boolean);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  win.webContents.once('did-finish-load', async () => {
    for (let i = 0; i < 60; i += 1) {
      const ready = await win.webContents.executeJavaScript("Boolean(document.querySelector('.rail-btn.active'))");
      if (ready) break;
      await wait(250);
    }
    await wait(800);
    const routes = pluginInfo.plugins.filter((p) => p.kind !== 'service').map((p) => p.route).concat(extra);
    // Each screen is also measured (qa-audit.js): contrast, tiny text,
    // horizontal overflow, broken images. The smallest window size allowed
    // is checked too, where overflow shows first.
    const { audit } = require('./qa-audit');
    const sizes = (process.env.LB_SMOKE_SIZES || '1480x920,960x600').split(',').map((s) => s.split('x').map(Number));
    const report = [];
    for (const [w, h] of sizes) {
      win.setContentSize(w, h);
      await wait(400);
      const tag = sizes.length > 1 && w !== sizes[0][0] ? `-${w}x${h}` : '';
      for (const theme of (process.env.LB_SMOKE_THEMES || 'dark,light').split(',')) {
        await win.webContents.executeJavaScript(`localStorage.setItem('lb.theme', ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; true`);
        for (const r of routes) {
          await win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(`#/${r}`)}; true`);
          await wait(1400);
          // Measure settled colours: a theme or size switch leaves CSS
          // transitions running, and a half-faded label reads as low contrast.
          await win.webContents.executeJavaScript(`Promise.race([
            Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming?.().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
            new Promise((r) => setTimeout(r, 3000)),
          ]).then(() => true)`);
          const img = await win.webContents.capturePage();
          fs.writeFileSync(path.join(out, `${theme}-${r.replace(/[^\w-]+/g, '_')}${tag}.png`), img.toPNG());
          const found = await win.webContents.executeJavaScript(`(${audit.toString()})()`);
          report.push({ size: `${w}x${h}`, theme, route: r, ...found });
        }
      }
    }
    fs.writeFileSync(path.join(out, 'qa.json'), JSON.stringify(report, null, 2), 'utf8');
    const lines = [];
    for (const x of report) {
      const head = `${x.size} ${x.theme} ${x.route}`;
      for (const c of x.contrast) lines.push(`${head}  contrast ${c.ratio} < ${c.need}  ${c.el} ${c.size}px ×${c.count}${c.approx ? ' (gradient)' : ''}  「${c.text}」`);
      for (const c of x.small) lines.push(`${head}  small ${c.size}px  ${c.el} ×${c.count}  「${c.text}」`);
      for (const o of x.overflow) lines.push(`${head}  overflow ${o.el} ${o.scrollWidth} > ${o.clientWidth}`);
      for (const b of x.brokenImages) lines.push(`${head}  broken image ${b}`);
    }
    fs.writeFileSync(path.join(out, 'qa.txt'), lines.length ? `${lines.join('\n')}\n` : 'no findings\n', 'utf8');
    fs.writeFileSync(path.join(out, 'console.log'), log.join('\n'), 'utf8');
    app.quit();
  });
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (e) => e.preventDefault());
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerProtocols();
  buildHub();
  registerIpc();
  createWindow();

  watcher = new RepoWatcher(repo.REPO_ROOT, (paths) => {
    const keys = hub.keysForPaths(paths);
    if (!keys.length) return;
    const dropped = hub.invalidate(keys);
    send('lb:changed', { keys: dropped, reason: 'watch', files: paths });
  });
  watcher.start();
});

app.on('window-all-closed', () => {
  watcher?.stop();
  app.quit();
});
