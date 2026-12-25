'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const FRONTEND = path.resolve(__dirname, '..');
const RENDERER = path.join(FRONTEND, 'src', 'renderer');
const manifest = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'));
const rootManifest = JSON.parse(fs.readFileSync(path.join(FRONTEND, '..', 'package.json'), 'utf8'));

test('the renderer is a React 19 application built with Vite', () => {
  assert.match(manifest.dependencies.react, /^19\./);
  assert.match(manifest.dependencies['react-dom'], /^19\./);
  assert.equal(manifest.scripts.build, 'vite build');
  assert.match(manifest.scripts.start, /npm run build && electron \./);
  assert.ok(manifest.devDependencies.vite);
  assert.ok(manifest.devDependencies['@vitejs/plugin-react']);
  assert.equal(rootManifest.scripts['build:renderer'], 'npm --prefix frontend run build');
  assert.ok(rootManifest.build.extraResources.some(entry => entry.from === 'build/renderer' && entry.to === 'renderer'));
});

test('both pages mount a React root and leave the controller logic in modules', () => {
  const workbench = fs.readFileSync(path.join(RENDERER, 'workbench.html'), 'utf8');
  const focus = fs.readFileSync(path.join(RENDERER, 'focus_view.html'), 'utf8');
  for (const html of [workbench, focus]) {
    assert.match(html, /<div class="app[^"]*" id="app"><\/div>/);
    assert.match(html, /<script type="module" src="\.\/(?:workbench|focus)\/main\.jsx"><\/script>/);
    assert.ok(!html.includes('<style>'));
    assert.ok(!html.includes('const $ = id => document.getElementById(id)'));
  }
  for (const name of ['workbench', 'focus']) {
    const main = fs.readFileSync(path.join(RENDERER, name, 'main.jsx'), 'utf8');
    assert.match(main, /createRoot\(document\.getElementById\('app'\)\)/);
    assert.match(main, /flushSync\(\(\) => root\.render/);
  }
  for (const name of ['workbench', 'focus']) {
    assert.ok(fs.statSync(path.join(RENDERER, name)).isDirectory());
  }
});

test('the UI is split into React components and styles stay in CSS files', () => {
  const components = [
    'workbench/WorkbenchPage.jsx',
    'workbench/components/WorkbenchHeader.jsx',
    'workbench/components/WorkbenchSide.jsx',
    'workbench/components/WorkbenchBoard.jsx',
    'workbench/components/WorkbenchInspector.jsx',
    'workbench/components/WorkbenchTool.jsx',
    'workbench/components/WorkbenchView.jsx',
    'workbench/components/WorkbenchFirmwareNote.jsx',
    'focus/FocusPage.jsx',
    'focus/components/FocusHeader.jsx',
    'focus/components/FocusStage.jsx',
    'focus/components/FocusLookPanel.jsx',
    'focus/components/FocusPicker.jsx',
    'focus/components/FocusFloorPreview.jsx',
    'focus/components/FocusDeck.jsx',
  ];
  for (const name of components) {
    const source = fs.readFileSync(path.join(RENDERER, name), 'utf8');
    assert.match(source, /export default function /, name);
    assert.ok(!source.includes('<style'), name);
    assert.ok(!/\bconst STYLE\s*=/.test(source), name);
  }
  for (const name of ['workbench.css', 'focus_view.css', 'demo-tone.css', 'live-banner.css', 'floor_packs.css']) {
    assert.ok(fs.statSync(path.join(RENDERER, name)).isFile(), name);
  }
  const floorPacks = fs.readFileSync(path.join(RENDERER, 'floor_packs.js'), 'utf8');
  assert.ok(!floorPacks.includes('const STYLE = `'));
});
