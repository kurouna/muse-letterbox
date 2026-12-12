'use strict';
// Plugin discovery. A plugin is a folder under tools/viewer/plugins/ with a
// plugin.json. Dropping a folder in is the whole registration: nothing else
// in the app lists plugins by name.
//
// plugin.json
//   id        unique id (folder name by convention)
//   title     label shown in the rail (Japanese)
//   icon      SVG path data for a 24x24 icon
//   order     position in the rail (lower first)
//   route     hash route segment (#/<route>/...), defaults to id
//   kind      "view" (default, gets a rail entry) or "service" (no rail entry)
//   view      renderer ES module (default "view.js")
//   style     stylesheet scoped under [data-plugin="<id>"] (default "style.css" if present)
//   provider  main-process data provider (CommonJS, optional)
//   provides  data keys the provider serves
//   requires  data keys the view consumes
//   watch     repo-relative path prefixes whose change invalidates `provides`
//   enabled   false to skip the plugin

const fs = require('node:fs');
const path = require('node:path');
const { VIEWER_ROOT, toPosix } = require('./repo');

const PLUGINS_DIR = path.join(VIEWER_ROOT, 'plugins');

function readManifest(dir) {
  const file = path.join(dir, 'plugin.json');
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const m = JSON.parse(raw);
  const id = m.id || path.basename(dir);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`invalid plugin id: ${id}`);
  const rel = (p) => toPosix(path.relative(VIEWER_ROOT, path.join(dir, p)));
  const viewFile = m.view === null ? null : (m.view || 'view.js');
  const styleFile = m.style || (fs.existsSync(path.join(dir, 'style.css')) ? 'style.css' : null);
  return {
    id,
    title: m.title || id,
    description: m.description || '',
    icon: m.icon || '',
    order: Number.isFinite(m.order) ? m.order : 100,
    route: m.route || id,
    kind: m.kind || 'view',
    view: viewFile && fs.existsSync(path.join(dir, viewFile)) ? rel(viewFile) : null,
    style: styleFile ? rel(styleFile) : null,
    provider: m.provider ? path.join(dir, m.provider) : null,
    provides: Array.isArray(m.provides) ? m.provides : [],
    requires: Array.isArray(m.requires) ? m.requires : [],
    watch: Array.isArray(m.watch) ? m.watch : [],
  };
}

function discover(log = console) {
  const plugins = [];
  const errors = [];
  let dirs = [];
  try { dirs = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true }); } catch { /* no plugins */ }
  for (const d of dirs) {
    if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_')) continue;
    const dir = path.join(PLUGINS_DIR, d.name);
    if (!fs.existsSync(path.join(dir, 'plugin.json'))) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8').replace(/^﻿/, ''));
      if (raw.enabled === false) continue;
      plugins.push(readManifest(dir));
    } catch (e) {
      errors.push({ plugin: d.name, message: e.message });
      log.warn(`[plugins] ${d.name}: ${e.message}`);
    }
  }
  const seen = new Set();
  const unique = plugins.filter((p) => {
    if (seen.has(p.id)) { errors.push({ plugin: p.id, message: 'duplicate id' }); return false; }
    seen.add(p.id);
    return true;
  });
  unique.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return { plugins: unique, errors };
}

/** What the renderer may know about a plugin (no filesystem paths). */
function publicManifest(p) {
  const { provider, ...rest } = p;
  return { ...rest, hasProvider: Boolean(provider) };
}

module.exports = { discover, publicManifest, PLUGINS_DIR };
