'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('the renderer is a React 19 application built with Vite', async () => {
  assert.match(manifest.dependencies.react, /^19\./);
  assert.match(manifest.dependencies['react-dom'], /^19\./);
  assert.equal(manifest.scripts.build, 'vite build');
  assert.match(manifest.scripts.start, /npm run build && electron \./);
  assert.ok(manifest.devDependencies.vite);
  assert.ok(manifest.devDependencies['@vitejs/plugin-react']);
  assert.equal(manifest.scripts['build:renderer'], 'npm run build');
  assert.ok(manifest.build.extraResources.some(entry => entry.from === 'build/renderer' && entry.to === 'renderer'));

  const floorPacks = await import(pathToFileURL(path.join(RENDERER, 'floor_packs', 'index.js')).href);
  assert.deepEqual(Object.keys(floorPacks).sort(), ['ArtPacks', 'FloorChip', 'chipView', 'packsView', 'tabDot']);
  assert.equal(floorPacks.packsView({}, {}).card.title, 'Reading what is on your Floor…');
  assert.equal(floorPacks.tabDot({chip: {key: 'behind'}}), true);
});

test('both pages use one React entry with grouped controller logic modules', () => {
  const workbench = fs.readFileSync(path.join(RENDERER, 'workbench.html'), 'utf8');
  const focus = fs.readFileSync(path.join(RENDERER, 'focus_view.html'), 'utf8');
  for (const [html, page] of [[workbench, 'workbench'], [focus, 'focus']]) {
    assert.match(html, /<div class="app[^"]*" id="app"><\/div>/);
    assert.match(html, new RegExp(`<body data-page="${page}">`));
    assert.match(html, /<script type="module" src="\.\/app\.jsx"><\/script>/);
    assert.ok(!html.includes('workbench_layout.js'));
    assert.ok(!html.includes('floor_packs.js'));
    assert.ok(!html.includes('<style>'));
    assert.ok(!html.includes('const $ = id => document.getElementById(id)'));
  }
  const app = fs.readFileSync(path.join(RENDERER, 'app.jsx'), 'utf8');
  assert.match(app, /createRoot\(document\.getElementById\('app'\)\)/);
  assert.match(app, /flushSync\(\(\) => root\.render/);
  assert.match(app, /const \{ Page, init \} = pages\[document\.body\.dataset\.page\]/);
  for (const name of ['workbench', 'focus']) {
    assert.ok(fs.statSync(path.join(RENDERER, name)).isDirectory());
    assert.ok(!fs.existsSync(path.join(RENDERER, name, 'main.jsx')));
  }

  const logic = path.join(RENDERER, 'workbench', 'logic');
  const modules = {
    'chain.js': ['workbenchPaths', 'workbenchName'],
    'pending.js': ['workbenchPending', 'workbenchAdded'],
    'selection.js': ['workbenchPick', 'workbenchSceneSettled'],
    'history.js': ['workbenchOwnSteps', 'workbenchUndoRedo'],
    'layout.js': ['workbenchLayoutOf', 'workbenchView', 'workbenchSwitchSide'],
    'save-state.js': ['workbenchUnsaved', 'workbenchPreviewMark'],
    'levels.js': ['workbenchLevelTarget', 'workbenchLevelPlan'],
    'names.js': ['workbenchNameTyped', 'workbenchPendingNamed'],
    'setlists.js': ['workbenchSetlistName', 'workbenchBackAsk'],
    'slots.js': ['workbenchSlotCount', 'workbenchVersionPlace'],
    'notices.js': ['workbenchStatusOwner', 'workbenchFirmwareNote'],
  };
  for (const [name, exports] of Object.entries(modules)) {
    const source = fs.readFileSync(path.join(logic, name), 'utf8');
    for (const helper of exports) assert.match(source, new RegExp(`export (?:function|const) ${helper}\\b`), name);
  }
  const index = fs.readFileSync(path.join(logic, 'index.js'), 'utf8');
  for (const name of Object.keys(modules)) assert.ok(index.includes(`export * from './${name}'`), name);
  const controller = fs.readFileSync(path.join(RENDERER, 'workbench', 'workbench-controller.js'), 'utf8');
  assert.match(controller, /import \{[\s\S]+?\} from '\.\/logic\/index\.js';/);
  for (const name of ['workbench', 'focus']) {
    const source = fs.readFileSync(path.join(RENDERER, name, `${name}-controller.js`), 'utf8');
    assert.match(source, /from '\.\.\/floor_packs\/index\.js'/);
  }
  assert.ok(!fs.existsSync(path.join(RENDERER, 'workbench_layout.js')));
  const vite = fs.readFileSync(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  assert.ok(!vite.includes('workbench_layout.js'));
  assert.ok(!vite.includes('floor_packs.js'));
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
  for (const name of ['words.js', 'cells.js', 'connection.js', 'packs-view.js', 'chip-view.js', 'dom.js',
    'art-packs.js', 'floor-chip.js', 'index.js']) {
    const source = fs.readFileSync(path.join(RENDERER, 'floor_packs', name), 'utf8');
    assert.ok(!source.includes('const STYLE = `'), name);
  }
  assert.ok(!fs.existsSync(path.join(RENDERER, 'floor_packs.js')));
});
