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
  assert.match(app, /root\.render\(/);
  assert.ok(!app.includes('flushSync'));
  assert.ok(!app.includes('initWorkbench'));
  assert.ok(!app.includes('workbench-controller.js'));
  assert.match(app, /createHostBridge\(\)/);
  assert.match(app, /<HostBridgeProvider bridge=\{bridge\}>/);
  assert.match(app, /\{boot\.live \? <LiveBanner \/> : null\}/);
  assert.ok(!app.includes('initFocusView'));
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
  const runtime = fs.readFileSync(path.join(RENDERER, 'workbench', 'runtime.js'), 'utf8');
  assert.match(runtime, /import \{[\s\S]+?\} from '\.\/logic\/index\.js';/);
  assert.match(runtime, /from '\.\.\/floor_packs\/index\.js'/);
  assert.ok(!fs.existsSync(path.join(RENDERER, 'workbench', 'workbench-controller.js')));
  assert.ok(!fs.existsSync(path.join(RENDERER, 'focus', 'focus-controller.js')));
  const focusContext = fs.readFileSync(path.join(RENDERER, 'focus', 'FocusContext.jsx'), 'utf8');
  assert.match(focusContext, /useReducer\(reducer/);
  for (const field of ['catalog', 'state', 'dsp', 'look', 'floor', 'picking', 'lookOpen', 'lookTab', 'toast']) {
    assert.ok(focusContext.includes(field), field);
  }
  for (const name of ['hooks/useGearCutout.js', 'hooks/useFocusLook.js', 'components/FocusHeader.jsx',
    'components/FocusChainStrip.jsx', 'components/FocusStage.jsx', 'components/FocusDeck.jsx',
    'components/FocusFloorPreview.jsx', 'components/FocusPicker.jsx', 'components/FocusLookPanel.jsx']) {
    assert.ok(fs.statSync(path.join(RENDERER, 'focus', name)).isFile(), name);
  }
  assert.ok(!fs.existsSync(path.join(RENDERER, 'workbench_layout.js')));
  const vite = fs.readFileSync(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  assert.ok(!vite.includes('workbench_layout.js'));
  assert.ok(!vite.includes('floor_packs.js'));
});

test('Workbench state and page shell are React modules with the target feature folders', () => {
  const context = fs.readFileSync(path.join(RENDERER, 'workbench', 'WorkbenchContext.jsx'), 'utf8');
  assert.match(context, /useReducer\(reducer/);
  assert.match(context, /onServerMessage/);
  for (const name of ['catalog', 'state', 'dsp', 'dspCosts', 'look', 'floor', 'library', 'session', 'tone', 'notice', 'options']) {
    assert.ok(context.includes(name), name);
  }
  const page = fs.readFileSync(path.join(RENDERER, 'workbench', 'WorkbenchPage.jsx'), 'utf8');
  assert.match(page, /<WorkbenchProvider>/);
  assert.match(page, /useWorkbenchRuntime\(bridge, onServerMessage, dispatch, confirm, actions\)/);
  assert.match(page, /<StickyNote text=\{ui\.sticky\}/);
  assert.match(page, /<WorkbenchConfirm \/>/);
  const files = [
    'components/topbar/WorkbenchHeader.jsx', 'components/topbar/PresetDropdown.jsx',
    'components/topbar/SnapshotBar.jsx', 'components/topbar/AppMenu.jsx',
    'components/chain/WorkbenchBoard.jsx', 'components/chain/DspPath.jsx', 'components/chain/BlockTile.jsx',
    'components/chain/SplitJoinNode.jsx', 'components/chain/StageScene.jsx',
    'components/inspector/WorkbenchInspector.jsx', 'components/inspector/BlockControls.jsx',
    'components/inspector/EndpointPicker.jsx', 'components/inspector/BypassTab.jsx',
    'components/inspector/SnapshotTab.jsx', 'components/inspector/ClassicEditArea.jsx',
    'components/picker/ModelCapturePicker.jsx', 'components/drawers/WorkbenchSide.jsx',
    'components/drawers/Rail.jsx', 'components/drawers/PresetDrawer.jsx',
    'components/drawers/CaptureDrawer.jsx', 'components/drawers/IrDrawer.jsx',
    'components/drawers/LibraryDrawer.jsx',
    'components/views/PresetGridView.jsx', 'components/views/FloorLookView.jsx',
    'components/views/LevelsView.jsx', 'components/views/LibraryView.jsx',
    'components/views/Tone3000View.jsx', 'components/WorkbenchFirmwareNote.jsx',
    'components/WorkbenchConfirm.jsx', 'components/KnobDefs.jsx',
    'components/WorkbenchPicturePicker.jsx',
    'components/topbar/PresetBar.jsx',
    'hooks/useChainDrag.js', 'hooks/useSaveFlow.js', 'hooks/useRename.js',
    'hooks/useSetlistBrowse.js', 'hooks/useWorkbenchRuntime.js',
  ];
  for (const name of files) assert.ok(fs.statSync(path.join(RENDERER, 'workbench', name)).isFile(), name);
  const hard = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'topbar', 'WorkbenchHeader.jsx'), 'utf8');
  assert.match(hard, /id="save"/);
  assert.match(hard, /id="tuner"/);
  assert.match(hard, /<Toast text=\{ui\.toast\}/);
  const note = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'WorkbenchFirmwareNote.jsx'), 'utf8');
  assert.match(note, /workbenchFirmwareNote\(options, ui\.firmwareDismissed\)/);
  assert.match(note, /type: 'firmware-dismiss'/);
  for (const field of ['toast', 'sticky', 'firmwareDismissed', 'options', 'picturePicker',
    'snapshots', 'snapshotRename', 'viewHeader', 'presetBar', 'presetRename',
    'presetList', 'presetListOpen', 'appMenu', 'transport', 'stage']) assert.ok(context.includes(field), field);
  assert.ok(context.includes('presetDrawer'));
  const runtime = fs.readFileSync(path.join(RENDERER, 'workbench', 'runtime.js'), 'utf8');
  assert.ok(!runtime.includes("$('toast')"));
  assert.ok(!runtime.includes('drawFirmwareNote'));
  assert.match(runtime, /function confirmBox\(words, ok, withInput\)/);
  assert.match(runtime, /import Tone3000View from '\.\/components\/views\/Tone3000View\.jsx';/);
  assert.ok(!runtime.includes('DemoTonePanel'));
  assert.ok(!runtime.includes('kg-defs'));
  assert.ok(!runtime.includes("addEventListener('dragstart'"));
  assert.match(runtime, /dispatch\?\.\(\{type: 'rail', rail:/);
  assert.match(runtime, /actions\.current\.setView = /);
  assert.match(runtime, /dispatch\?\.\(\{type: 'picture-picker', row\}\)/);
  assert.match(runtime, /dispatch\?\.\(\{type: 'snapshots', snapshots:/);
  assert.match(runtime, /actions\.current\.beginSnapshotRename = /);
  assert.match(runtime, /dispatch\?\.\(\{type: 'view-header', header:/);
  assert.match(runtime, /actions\.current\.drawMini = /);
  assert.match(runtime, /dispatch\?\.\(\{type: 'preset-bar', bar:/);
  assert.match(runtime, /actions\.current\.presetPrev = /);
  assert.match(runtime, /actions\.current\.finishPresetRename = /);
  assert.match(runtime, /dispatch\?\.\(\{type: 'preset-list', list:/);
  assert.match(runtime, /actions\.current\.choosePreset = /);
  assert.ok(!runtime.includes("$('presetList').hidden"));
  assert.match(runtime, /import PresetGridView from '\.\/components\/views\/PresetGridView\.jsx';/);
  assert.match(runtime, /gridRoot\.render\(createElement\(PresetGridView/);
  assert.match(runtime, /actions\.current\.gridQuery = /);
  assert.match(runtime, /import PresetDrawer from '\.\/components\/drawers\/PresetDrawer\.jsx';/);
  assert.match(runtime, /presetDrawerRoot\.render\(createElement\(PresetDrawer/);
  assert.match(runtime, /actions\.current\.presetDrawerChoose = /);
  assert.match(runtime, /unmountPresetDrawer\(\)/);
  assert.match(runtime, /import CaptureDrawer from '\.\/components\/drawers\/CaptureDrawer\.jsx';/);
  assert.match(runtime, /import IrDrawer from '\.\/components\/drawers\/IrDrawer\.jsx';/);
  assert.match(runtime, /libraryDrawerRoot\.render\(createElement\(Drawer/);
  assert.match(runtime, /actions\.current\.drawerLift = /);
  assert.match(runtime, /import FloorLookView from '\.\/components\/views\/FloorLookView\.jsx';/);
  assert.match(runtime, /lookRoot\.render\(createElement\(FloorLookView/);
  assert.match(runtime, /function buildLookModel\(\)/);
  assert.match(runtime, /actions\.current\.lookDo = /);
  assert.match(runtime, /import LevelsView from '\.\/components\/views\/LevelsView\.jsx';/);
  assert.match(runtime, /levelsRoot\.render\(createElement\(LevelsView/);
  assert.match(runtime, /function buildLevelsModel\(full\)/);
  assert.match(runtime, /actions\.current\.levelOffset = /);
  assert.match(runtime, /dispatch\?\.\(\{type: 'stage', stage:/);
  const stage = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'chain', 'StageScene.jsx'), 'utf8');
  assert.match(stage, /useWorkbench\(\)/);
  assert.match(stage, /plate && on === index/);
  const libraryDrawer = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'drawers', 'LibraryDrawer.jsx'), 'utf8');
  assert.match(libraryDrawer, /data\.chips/);
  assert.match(libraryDrawer, /drawerLift/);
  const gridView = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'views', 'PresetGridView.jsx'), 'utf8');
  assert.match(gridView, /useOptionalWorkbench\(\)/);
  assert.match(gridView, /act\.gridPreset/);
  assert.match(runtime, /dispatch\?\.\(\{type: 'app-menu', menu:/);
  assert.match(runtime, /actions\.current\.toggleMenu = /);
  assert.ok(!runtime.includes("$('menu').hidden"));
  assert.match(runtime, /dispatch\?\.\(\{type: 'transport', transport:/);
  assert.match(runtime, /actions\.current\.undo = /);
  assert.ok(!runtime.includes("$('undo').onclick"));
  assert.ok(!runtime.includes("$('redo').onclick"));
  assert.match(runtime, /actions\.current\.savePreset = /);
  assert.match(runtime, /actions\.current\.toggleTuner = /);
  assert.ok(!runtime.includes("$('save').onclick"));
  assert.ok(!runtime.includes("$('tuner').onclick"));
  assert.match(runtime, /function dispatchViewHeader\(full, sub\)/);
  assert.ok(!runtime.includes("$('vhead').querySelector('.sub')"));
  assert.ok(!runtime.includes('$(\'snaps\').replaceChildren'));
  const picture = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'WorkbenchPicturePicker.jsx'), 'utf8');
  assert.match(picture, /createPortal\(/);
  assert.match(picture, /await confirm\('Delete this uploaded picture/);
  assert.match(picture, /ask\('choose', \{kind: 'picture'/);
  const snaps = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'topbar', 'SnapshotBar.jsx'), 'utf8');
  assert.match(snaps, /workbenchNameTyped\(/);
  assert.match(snaps, /data-index=\{item\.index\}/);
  assert.match(snaps, /act\.finishSnapshotRename/);
  const presets = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'topbar', 'PresetDropdown.jsx'), 'utf8');
  assert.match(presets, /useWorkbench\(\)/);
  assert.match(presets, /data\.setlists/);
  assert.match(presets, /act\.choosePreset/);
  const menu = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'topbar', 'AppMenu.jsx'), 'utf8');
  assert.match(menu, /useWorkbench\(\)/);
  assert.match(menu, /menu\.layouts/);
  assert.match(menu, /act\.menuLayout/);
  const rail = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'drawers', 'Rail.jsx'), 'utf8');
  assert.match(rail, /actions\.current\.setView/);
  const side = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'drawers', 'WorkbenchSide.jsx'), 'utf8');
  assert.match(side, /<Rail \/>/);
  assert.match(context, /actions = useRef/);
  assert.match(page, /<KnobDefs \/>/);
  assert.match(page, /addEventListener\('dragstart', prevent\)/);
  const toneView = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'views', 'Tone3000View.jsx'), 'utf8');
  assert.match(toneView, /<DemoTonePanel ask=\{send\} \/>/);
  const confirm = fs.readFileSync(path.join(RENDERER, 'workbench', 'components', 'WorkbenchConfirm.jsx'), 'utf8');
  assert.match(confirm, /answerConfirm\(pending\.id/);
});

test('classic page scripts and window globals are gone', () => {
  for (const name of ['pane_controls.js', 'live-banner.js', 'demo-helpers.js']) {
    assert.ok(!fs.existsSync(path.join(RENDERER, name)), name);
  }
  for (const name of ['workbench.html', 'focus_view.html']) {
    const html = fs.readFileSync(path.join(RENDERER, name), 'utf8');
    assert.ok(!html.includes('pane_controls.js'), name);
    assert.ok(!html.includes('live-banner.js'), name);
    assert.ok(!html.includes('demo-helpers.js'), name);
    assert.ok(html.includes('<script src="/api/boot.js"></script>'), name);
  }
  const vite = fs.readFileSync(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  assert.ok(!vite.includes('CLASSIC_SCRIPTS'));
  assert.ok(!vite.includes('classicScripts'));
  for (const name of ['workbench/runtime.js']) {
    const source = fs.readFileSync(path.join(RENDERER, name), 'utf8');
    assert.ok(!source.includes('Object.defineProperties(window'), name);
    assert.ok(!source.includes('window.workbenchReceive'), name);
    assert.ok(!source.includes('window.focusReceive'), name);
    assert.ok(!source.includes('host.addEventListener(\'message\''), name);
  }
  for (const name of ['FocusContext.jsx', 'FocusPage.jsx', 'hooks/useGearCutout.js', 'hooks/useFocusLook.js',
    'components/FocusHeader.jsx', 'components/FocusChainStrip.jsx', 'components/FocusStage.jsx',
    'components/FocusDeck.jsx', 'components/FocusFloorPreview.jsx', 'components/FocusPicker.jsx',
    'components/FocusLookPanel.jsx']) {
    const source = fs.readFileSync(path.join(RENDERER, 'focus', name), 'utf8');
    assert.ok(!source.includes('window.focusReceive'), name);
    assert.ok(!source.includes('Object.defineProperties(window'), name);
  }
  const demo = fs.readFileSync(path.join(RENDERER, 'shared', 'components', 'DemoTonePanel.jsx'), 'utf8');
  assert.ok(demo.includes('TONE3000 · demo selection'));
  assert.ok(demo.includes('demoTone'));
  assert.ok(!demo.includes('MutationObserver'));
});

test('shared controls, host bridge and live status are ES modules with explicit inputs', async () => {
  for (const name of ['shared/controls/format.js', 'shared/controls/useParamDrag.js', 'shared/controls/ParamControl.jsx',
    'shared/host/useHostBridge.js', 'shared/host/useLiveStatus.js', 'shared/components/LiveBanner.jsx',
    'shared/components/DemoTonePanel.jsx', 'shared/components/ConfirmDialog.jsx', 'shared/components/Toast.jsx']) {
    assert.ok(fs.statSync(path.join(RENDERER, name)).isFile(), name);
  }
  const format = await import(pathToFileURL(path.join(RENDERER, 'shared', 'controls', 'format.js')).href);
  const catalog = {controls: {
    list: {isDiscrete: true, format: ['Low', 'High']},
    percent: {format: '%.1f', formatUnits: '%'},
  }};
  assert.equal(format.printf('%+.1f', 2), '+2.0');
  assert.equal(format.shown(catalog, {id: 'x', display: 'list'}, 1), 'High');
  assert.equal(format.shown(catalog, {id: 'Index', display: 'percent'}, 0.5, v => `slot ${v}`), 'slot 0.5');
  assert.equal(format.wide({min: 1, max: 100}), true);
  assert.equal(format.turn({min: 1, max: 100}, 10), Math.log(10) / Math.log(100));
  const bridgeSource = fs.readFileSync(path.join(RENDERER, 'shared', 'host', 'useHostBridge.js'), 'utf8');
  assert.ok(bridgeSource.includes('host.addEventListener(\'message\''));
  assert.ok(bridgeSource.includes('host.removeEventListener(\'message\''));
  assert.ok(bridgeSource.includes("JSON.stringify({name, value: value ?? null})"));
});

test('the live poller loads boot messages after a unit change', async () => {
  const {createLivePoller} = await import(pathToFileURL(path.join(RENDERER, 'shared', 'host', 'useLiveStatus.js')).href);
  const requests = [], received = [], states = [];
  let status = {live: true, model: 'Helix Floor', setlist: 0, preset: 0, name: 'Test Preset',
    modified: false, changed: false};
  const boot = [{type: 'state', state: {preset: {setlist: 0, number: 1, name: 'Second Preset'}}}];
  const fetcher = async url => {
    requests.push(url);
    if (url === '/api/live') return {ok: true, json: async () => status};
    if (url === '/api/boot') return {ok: true, json: async () => boot};
    throw new Error(url);
  };
  let tick;
  const poller = createLivePoller({
    receive: message => received.push(message), fetcher, onStatus: next => states.push(next),
    setIntervalImpl: callback => { tick = callback; return 1; }, clearIntervalImpl: () => {},
  });
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
  poller.start();
  await flush();
  assert.deepEqual(requests, ['/api/live']);
  assert.deepEqual(received, []);
  status = {...status, preset: 1, name: 'Second Preset', changed: true};
  tick();
  await flush();
  assert.deepEqual(requests, ['/api/live', '/api/live', '/api/boot']);
  assert.deepEqual(received, boot);
  assert.match(states[states.length - 1].name, /Second Preset/);
  status = {...status, changed: false};
  const before = requests.length;
  tick();
  await flush();
  assert.deepEqual(requests.slice(before), ['/api/live']);
  poller.stop();
});

test('the UI is split into React components and styles stay in CSS files', () => {
  const components = [
    'workbench/WorkbenchPage.jsx',
    'workbench/components/topbar/WorkbenchHeader.jsx',
    'workbench/components/drawers/WorkbenchSide.jsx',
    'workbench/components/chain/WorkbenchBoard.jsx',
    'workbench/components/inspector/WorkbenchInspector.jsx',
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
  const workbenchCss = fs.readFileSync(path.join(RENDERER, 'workbench.css'), 'utf8');
  for (const name of ['base.css', 'drawers.css', 'views.css', 'topbar.css', 'chain.css',
    'inspector.css', 'picker.css', 'layouts.css']) {
    assert.ok(fs.statSync(path.join(RENDERER, 'workbench', 'styles', name)).isFile(), name);
    assert.ok(workbenchCss.includes(`./workbench/styles/${name}`), name);
  }
  for (const name of ['shared/components/FloorPacks/ArtPacksView.jsx', 'shared/components/FloorPacks/FloorChip.jsx',
    'shared/components/FallbackImage.jsx', 'shared/components/StickyNote.jsx']) {
    const source = fs.readFileSync(path.join(RENDERER, name), 'utf8');
    assert.match(source, /export default function /, name);
  }
  assert.ok(fs.readFileSync(path.join(RENDERER, 'shared/components/FloorPacks/ArtPacksView.jsx'), 'utf8').includes('packsView('));
  assert.ok(fs.readFileSync(path.join(RENDERER, 'shared/components/FloorPacks/FloorChip.jsx'), 'utf8').includes('chipView('));
  for (const name of ['words.js', 'cells.js', 'connection.js', 'packs-view.js', 'chip-view.js', 'dom.js',
    'art-packs.js', 'floor-chip.js', 'index.js']) {
    const source = fs.readFileSync(path.join(RENDERER, 'floor_packs', name), 'utf8');
    assert.ok(!source.includes('const STYLE = `'), name);
  }
  for (const name of ['words.js', 'cells.js', 'connection.js', 'packs-view.js', 'chip-view.js']) {
    const source = fs.readFileSync(path.join(RENDERER, 'floor_packs', name), 'utf8');
    assert.ok(!source.includes("from 'react'"), name);
    assert.ok(!source.includes('document.'), name);
  }
  assert.ok(!fs.existsSync(path.join(RENDERER, 'floor_packs.js')));
});
