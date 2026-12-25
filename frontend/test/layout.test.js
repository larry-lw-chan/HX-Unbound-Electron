'use strict';

// The Electron app keeps the main process, preload scripts, renderer code and shared contracts in separate folders.
// The relative paths in those folders are what Electron loads, so the layout is part of the app's wiring.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.resolve(__dirname, '..');
const SRC = path.join(FRONTEND, 'src');
const manifest = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));

test('frontend source is split into main, preload, renderer and shared folders', () => {
  const entries = fs.readdirSync(SRC, { withFileTypes: true });
  assert.deepEqual(entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort(),
    ['main', 'preload', 'renderer', 'shared']);
  assert.deepEqual(entries.filter(entry => entry.isFile()).map(entry => entry.name), []);
  assert.equal(manifest.main, 'src/main/main.js');
  const mainEntries = fs.readdirSync(path.join(SRC, 'main'), { withFileTypes: true });
  assert.deepEqual(mainEntries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort(),
    ['ipc', 'services', 'workers']);
  assert.deepEqual(mainEntries.filter(entry => entry.isFile()).map(entry => entry.name).sort(),
    ['main.js', 'menu.js']);
  for (const file of [
    'main/main.js', 'main/menu.js', 'main/ipc/index.js', 'main/workers/README.md',
    'main/services/app-protocol.js', 'main/services/backend.js', 'main/services/desktop-log.js',
    'main/services/library.js', 'main/services/live.js', 'main/services/paths.js',
    'preload/preload.js', 'preload/key-preload.js', 'preload/bridge.js',
    'renderer/workbench.html', 'renderer/focus_view.html', 'renderer/key.html',
  ]) {
    assert.ok(fs.statSync(path.join(SRC, file)).isFile(), file);
  }
});

test('main and preload use the shared IPC channel names rather than private copies', () => {
  const { IPC_CHANNELS } = require('../src/shared/ipc');
  const channels = Object.values(IPC_CHANNELS);
  assert.equal(new Set(channels).size, channels.length);
  assert.ok(channels.every(channel => channel.startsWith('hx:')));

  const sources = ['main/ipc/index.js', 'preload/preload.js', 'preload/key-preload.js', 'preload/bridge.js']
    .map(file => fs.readFileSync(path.join(SRC, file), 'utf8').replace(/\/\/.*$/gm, ''));
  for (const source of sources) {
    assert.match(source, /require\('(?:\.\.\/)+shared\/ipc'\)/);
    assert.doesNotMatch(source, /['"]hx:/);
  }
  const main = fs.readFileSync(path.join(SRC, 'main', 'main.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.match(main, /require\('\.\/ipc'\)/);
  assert.doesNotMatch(main, /['"]hx:/);
});

test('the app icons and Electron preload paths use the new folders', () => {
  const paths = require('../src/main/services/paths');
  assert.equal(paths.repoRoot(), path.resolve(FRONTEND, '..'));
  for (const file of ['icon.png', 'icon.ico']) {
    assert.ok(fs.statSync(path.join(FRONTEND, 'resources', file)).isFile(), file);
  }
  const main = fs.readFileSync(path.join(SRC, 'main', 'main.js'), 'utf8');
  assert.match(main, /path\.join\(__dirname, '\.\.', 'preload', 'preload\.js'\)/);
  assert.match(main, /path\.join\(__dirname, '\.\.', 'preload', 'key-preload\.js'\)/);
  assert.match(main, /path\.join\(__dirname, '\.\.', 'renderer', 'key\.html'\)/);
});
