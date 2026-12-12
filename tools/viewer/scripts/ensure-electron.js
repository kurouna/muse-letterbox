#!/usr/bin/env node
'use strict';
// Runs before `npm start`: installs Electron on first use, so
// `cd tools/viewer && npm start` works on a fresh checkout.

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const pkg = path.join(root, 'node_modules', 'electron');
const dist = path.join(pkg, 'dist');

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
}

if (!fs.existsSync(pkg)) {
  console.log('初回起動: Electron をインストールします…');
  run('npm install --no-audit --no-fund');
}
// Some npm setups skip install scripts; fetch the Electron binary ourselves then.
if (!fs.existsSync(dist)) {
  console.log('Electron 本体を取得します…');
  run(`node "${path.join(pkg, 'install.js')}"`);
}
