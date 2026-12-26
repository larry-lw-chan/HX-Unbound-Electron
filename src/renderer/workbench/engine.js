// The Workbench engine: page models, host actions and the command state behind the React
// Workbench. Started once by WorkbenchProvider; components render the models it dispatches
// into the context store and call the action object the provider exposes.
import {
  WORKBENCH_ADD_SELECT_MS,
  WORKBENCH_BACK_MS,
  WORKBENCH_BACK_TRIES,
  WORKBENCH_LAYOUTS,
  WORKBENCH_LOAD_SETTLE_MS,
  WORKBENCH_NAME_LIMITS,
  WORKBENCH_NOTE_GAP,
  WORKBENCH_PICK_HOLD_MS,
  WORKBENCH_PREVIEW_END_WAIT_MS,
  WORKBENCH_SCENE_SETTLE_MS,
  WORKBENCH_SIZES,
  workbenchAddFollow,
  workbenchAddSelect,
  workbenchBackAsk,
  workbenchFreeRanges,
  workbenchLayoutOf,
  workbenchLevelChanges,
  workbenchLevelPlan,
  workbenchLevelTarget,
  workbenchLibraryWords,
  workbenchLoadedUse,
  workbenchMixNote,
  workbenchName,
  workbenchNameDone,
  workbenchNameTyped,
  workbenchNodeGaps,
  workbenchNoteRoom,
  workbenchOwnSteps,
  workbenchPaths,
  workbenchPending,
  workbenchPendingHere,
  workbenchPendingNamed,
  workbenchPick,
  workbenchPicked,
  workbenchPlaces,
  workbenchPreviewMark,
  workbenchPreviewOn,
  workbenchRailOn,
  workbenchRedo,
  workbenchSaveHold,
  workbenchSceneSettled,
  workbenchSecondClick,
  workbenchSetlistCount,
  workbenchSetlistName,
  workbenchSettledMark,
  workbenchSizes,
  workbenchSlotCount,
  workbenchSlotRows,
  workbenchSlotUsers,
  workbenchSplitNote,
  workbenchStatusFor,
  workbenchStatusOwner,
  workbenchSwapRepeat,
  workbenchSwitch,
  workbenchSwitchSide,
  workbenchUndoRedo,
  workbenchUnsaved,
  workbenchUnusedVersions,
  workbenchVersionPlace,
  workbenchView,
} from './logic/index.js';
import { tabDot } from '../floor_packs/index.js';
import { createParamTools } from '../shared/controls/useParamDrag.js';

export function startWorkbenchEngine(bridge, onMessage, dispatch, confirm, actions) {

'use strict';
const $ = id => document.getElementById(id);
const host = window.hxWebview;
const HX_BOOT = window.__HX_BOOT__ || {demo: false, live: false};
const modeWord = (floor, demo) => (HX_BOOT.demo ? demo : floor);
let catalog = null, state = null, dsp = null, options = {}, visible = !host;
if (actions) {
  actions.setView = (...args) => setView(...args);
  actions.snapshot = index => { if (!naming) ask('snapshot', index); };
  actions.snapGroup = group => { snapGroup = group; drawBar(); };
  actions.publishMini = () => publishMini();
  actions.beginSnapshotRename = index => beginSnapshotRename(index);
  actions.finishSnapshotRename = value => finishSnapshotRename(value, true);
  actions.cancelSnapshotRename = () => finishSnapshotRename('', false);
  actions.presetPrev = () => { closePresets(); loadPreset('previous'); };
  actions.presetNext = () => { closePresets(); loadPreset('next'); };
  actions.togglePresetList = () => {
    if (!naming && !presetRename) presetListOpen ? closePresets() : openPresets();
  };
  actions.beginPresetRename = () => beginPresetRename();
  actions.finishPresetRename = value => finishPresetRename(value, true);
  actions.cancelPresetRename = () => finishPresetRename('', false);
  actions.choosePreset = index => {
    const target = presetTarget(index);
    closePresets(typeof target === 'object');
    if (index !== presetListAt()) loadPreset(target);
  };
  actions.lookAtSetlist = index => lookAtSetlist(index);
  actions.retrySetlist = setlist => ask('setlist', {setlist});
  actions.toggleMenu = () => menuOpen ? closeMenu() : openMenu();
  actions.menuLayout = name => {
    closeMenu();
    if (name === 'classic') ask('menu', 'classic');
    else if (name !== layout) setLayout(name, true);
  };
  actions.menuItem = id => {
    closeMenu();
    if (id === 'menuBar') ask('menuBar', !options.menuBar);
    else if (id === 'realNames') ask('menu', 'realNames');
    else if (id === 'toneKey') ask('menu', 'toneKey');
    else if (id === 'checkSlots') ask('menu', 'checkSlots');
  };
  actions.undo = () => askUndo('undo');
  actions.redo = () => askUndo('redo');
  actions.toFocus = () => ask('menu', 'focus');
  actions.gridQuery = text => {
    gridQueryText = String(text || '');
    gridQuery = gridQueryText.trim().toLowerCase();
    drawPresetGrid();
  };
  actions.gridHideBlank = () => { hideBlank = !hideBlank; drawPresetGrid(); };
  actions.gridPreset = number => { if (number !== presetListAt()) loadPreset(presetTarget(number)); };
  actions.gridPin = number => pin(number, !isPinned(number, shownSetlist()), shownSetlist());
  actions.gridMini = (dsp, id) => {
    const block = state && state.blocks.find(b => b.dsp === dsp && b.id === id);
    if (block) { setView('goto'); pickBlock(block); }
  };
  actions.gridSave = () => confirmSavePreset();
  actions.gridCurrentPin = () => {
    const number = state.preset && state.preset.number;
    if (Number.isInteger(number)) pin(number, !isPinned(number));
  };
  actions.gridExport = what => ask('export', what);
  actions.presetDrawerQuery = text => {
    presetQueryText = String(text || '');
    presetQuery = presetQueryText.trim().toLowerCase();
    drawDrawer();
  };
  actions.presetDrawerChoose = index => { if (index !== presetListAt()) loadPreset(presetTarget(index)); };
  actions.presetDrawerLookAt = index => lookAtSetlist(index);
  actions.presetDrawerExpand = () => setView('expand', 'presets');
  actions.presetDrawerRetry = setlist => ask('setlist', {setlist});
  actions.drawerQuery = text => {
    capQueryText = String(text || '');
    capQuery = capQueryText.trim().toLowerCase();
    drawDrawer();
  };
  actions.drawerChip = group => {
    capKind = capKind === group && group ? '' : group;
    drawDrawer();
  };
  actions.drawerLift = (which, capture, event, row) => liftLibrary(event, DRAWERS[which], capture, row);
  actions.drawerManage = () => setView('open', 'library');
  actions.floorAsk = (doing, more) => floorAsk(doing, more);
  actions.lookScope = scope => { lookScope = scope; lookPart = 'scene'; shownLook = ''; publishLook(); };
  actions.lookPart = part => { lookPart = part; shownLook = ''; publishLook(); };
  actions.lookKind = kind => { lookKind = kind; shownLook = ''; publishLook(); };
  actions.lookFind = text => { lookFind = String(text || ''); shownLook = ''; publishLook(); };
  actions.lookDo = op => {
    if (!op) return;
    if (op.kind === 'scene') {
      if (op.scope === 'block') ask('look', {scope: 'block', preset: presetRef(), key: lookBlockKey(lookBlock()), scene: op.name});
      else if (op.scope === 'preset') ask('look', {scope: 'preset', preset: presetRef(), scene: op.name});
      else if (op.scope === 'default') ask('look', {scope: 'default', category: op.category === undefined ? lookKind : op.category, scene: op.name});
    } else if (op.kind === 'picture') {
      const block = lookBlock();
      if (!block) return;
      ask('look', {scope: 'block', preset: presetRef(), key: lookBlockKey(block),
        picture: op.id === null || op.id === undefined || op.id === ownPictureId(block) ? null : op.id});
    } else if (op.kind === 'adoptPreset') ask('look', {scope: 'preset', preset: presetRef(), adopt: true});
    else if (op.kind === 'clearPreset') ask('look', {scope: 'preset', preset: presetRef(), clear: true});
    else if (op.kind === 'resetDefaults') ask('look', {scope: 'default', reset: true});
    else if (op.kind === 'saveLook') ask('lookSave');
  };
  actions.levelPref = (key, value) => saveLevelPrefs({[key]: value});
  actions.levelCustom = text => {
    const value = parseFloat(String(text).replace(',', '.').replace('−', '-'));
    saveLevelPrefs({custom: Number.isFinite(value) && value <= 0 && value >= -60 ? value : null});
  };
  actions.levelRange = (which, value) => {
    const n = parseInt(value, 10);
    if (which === 'from') levelFrom = n; else levelTo = n;
    shownLevels = ''; publishLevels();
  };
  actions.levelScope = value => { levelScope = value; shownLevels = ''; publishLevels(); };
  actions.levelScan = () => levelScan();
  actions.levelCancel = () => ask('levels', {do: 'levelCancel'});
  actions.levelApply = () => levelApply();
  actions.levelUndo = () => levelUndo();
  actions.levelRecordCurrent = () => {
    const g = ((leveling && leveling.guitars) || []).find(x => x.id === levelSignal());
    levelRecord(g ? g.name : '');
  };
  actions.levelRemoveGuitar = async () => {
    const guitar = ((leveling && leveling.guitars) || []).find(x => x.id === levelSignal());
    if (!guitar) return;
    if (await confirmBox('Delete the recording “' + guitar.name + '”? Scans cannot use it afterwards. Presets already leveled with it keep their levels.', 'Delete')) {
      saveLevelPrefs({signal: ''});
      ask('levels', {do: 'levelGuitarRemove', arg: guitar.id});
    }
  };
  actions.levelOffset = (key, value) => {
    const row = workbenchLevelPlan((leveling && leveling.rows) || [], levelChoice()).find(r => r.key === key);
    if (row) setOffset(row, value);
  };
  actions.levelOffsetStep = (key, delta) => {
    const row = workbenchLevelPlan((leveling && leveling.rows) || [], levelChoice()).find(r => r.key === key);
    if (row) setOffset(row, row.offset + delta);
  };
  actions.levelSkip = preset => {
    if (levelSkipped.has(preset)) levelSkipped.delete(preset); else levelSkipped.add(preset);
    shownLevels = ''; publishLevels();
  };
  actions.savePreset = () => confirmSavePreset();
  actions.toggleTuner = () => tuner.toggle();
  actions.libAsk = (name, value) => ask(name, value);
  actions.libSet = patch => {
    if (!patch) return;
    if (patch.tab !== undefined) libTab = patch.tab;
    if (patch.where !== undefined) libWhere = patch.where;
    if (patch.gear !== undefined) libGear = patch.gear;
    if (patch.instrument !== undefined) libInstrument = patch.instrument;
    if (patch.query !== undefined) { libQueryText = String(patch.query || ''); libQuery = libQueryText.trim().toLowerCase(); }
    if (patch.sort !== undefined) libSort = patch.sort;
    if (patch.layout !== undefined) libLayout = patch.layout;
    if (patch.selected !== undefined) libSelected = patch.selected;
    if (patch.slotFilter !== undefined) slotFilter = patch.slotFilter;
    if (patch.slotQuery !== undefined) { slotQueryText = String(patch.slotQuery || ''); slotQuery = slotQueryText.trim().toLowerCase(); }
    if (patch.slotSelected !== undefined) slotSelected = patch.slotSelected;
    if (patch.checked !== undefined) { slotChecked.clear(); for (const slot of patch.checked) slotChecked.add(slot); }
    shownLib = ''; shownSlots = '';
    publishLibrary();
  };
  actions.libToggleCheck = slot => {
    if (slotChecked.has(slot)) slotChecked.delete(slot); else slotChecked.add(slot);
    shownSlots = '';
    publishLibrary();
  };
  actions.libClear = async slots => {
    const list = Array.from(slots || []);
    if (!list.length) return false;
    ask('clear', {slots: list});
    for (const slot of list) slotChecked.delete(slot);
    shownSlots = '';
    publishLibrary();
    return true;
  };
  actions.libShowCapture = id => {
    if (!id) return;
    libTab = 'captures'; libWhere = 'all'; libGear = null; libInstrument = ''; libQuery = ''; libQueryText = '';
    libSelected = id; shownLib = '';
    publishLibrary();
  };
  actions.libPicture = row => picturePicker(row);
  actions.inspectorTab = name => { panelTab = name; shownPanel = ''; publishInspector(); };
  actions.inspectorOpenPicker = tab => openPicker(tab);
  actions.inspectorOpenEndpoint = () => openEndpointPicker();
  actions.inspectorClose = () => closePicker();
  actions.inspectorPick = (item, how) => {
    const block = picking && picking.empty ? placeTarget() : current();
    if (block && item) pickRule(block, item, how || 'click');
  };
  actions.inspectorPickFilter = patch => {
    if (!patch) return;
    if (patch.category !== undefined) { pickedCategory = lastCategory = patch.category; pickedTab = ''; pickedKind = ''; pickQuery = ''; }
    if (patch.captures) { pickedCategory = ''; pickedTab = 'all'; pickedKind = ''; pickQuery = ''; }
    if (patch.tab !== undefined) { pickedTab = patch.tab; pickQuery = ''; }
    if (patch.kind !== undefined) { pickedKind = patch.kind; pickQuery = ''; }
    if (patch.query !== undefined) pickQuery = String(patch.query || '');
    shownPanel = ''; publishInspector();
  };
  actions.inspectorEndpoint = (choice, how) => {
    const block = current();
    if (block && choice) endpointRule(block, choice, how || 'click');
  };
  actions.inspectorEndpointChoose = route => { const block = current(); if (block) replaceEndpoint(block, route); };
  actions.inspectorRemove = block => removeBlock(block);
  actions.inspectorSetParam = (block, key, value, phase) => {
    if (block) setValue(block, key, value, phase || 'single');
  };
  actions.inspectorAsk = (name, value) => ask(name, value);
  actions.chainSelect = block => { if (block) pickBlock(block); };
  actions.chainPlace = (dsp, lane, place) => openPlacePicker(dsp, lane, place);
  actions.chainMove = (block, target) => {
    if (!block || !target) return;
    chainAsk('move', {dsp: block.dsp, id: block.id, lane: target.lane, place: target.place, ...(target.dsp !== block.dsp ? {to: target.dsp} : {})});
  };
  actions.chainMoveNode = (dsp, id, place) => chainAsk('moveSplit', {dsp, id, place});
  actions.chainScene = () => setView('open', 'look');
  actions.chainToggleScenePin = () => {
    const pinned = scenePinned();
    frozenScene = pinned ? null : {key: sceneKey(), name: stageScene()};
    options = {...options, scenePin: !pinned}; ask('scenePin', !pinned); shownChain = ''; publishChain(true); syncStage();
  };
  actions.chainBackTone = () => { if (toolPopped) ask('toolFront'); else setView('rail', 'tone'); };
  actions.miniSelect = block => { setView('goto'); pickBlock(block); };
  actions.leaveAnswer = answer => {
    if (!leaveRequest) return;
    leaveRequest.accept(answer === 'stay' ? null : answer);
  };
  actions.setOverlayOpen = open => {
    open = !!open;
    if (overlayOpen === open) return;
    overlayOpen = open;
    if (toolShown && !toolPopped) syncTool();
  };
}
const tools = createParamTools({
  getCatalog: () => catalog, getState: () => state, ask: (name, value) => ask(name, value), slotLabel: v => slotLabel(v),
});
const { held, valueOf, setValue, synced, notes, ownValueAt, valueAt, wireControl } = tools;
const positions = p => tools.positions(p);
const shown = (p, v) => tools.shown(p, v);
const turn = (p, v) => tools.turn(p, v);
const text = p => tools.text(p);
const position = p => tools.position(p);
let costs = {};          // each model's DSP as the Floor's meter measured it ({type: "dspCosts"}, workbench.py)
// A model's DSP: as measured on the Floor where it has been, else HX Edit's estimate (catalog.loads). NaN: unknown.
// A NAM block (NAM A2 Lite, NAM Pedal) always costs the Floor firmware's declared figure (catalog.loads: this copy's
// catalog, built for the detected firmware: 3250 -> 32.5 of 75, 43%; 3600 -> 36, 48%), whatever capture it plays:
// the Floor's meter counts declared costs, not measured load (dsp_costs.py). A key may still name a capture
// ("<model>#<capture id>"): only its model counts. Per-capture figures from older firmware (36 or 27) are not used.
// stereo: the block (or the version picked) is the model's stereo one: HX Edit's load_stereo is its figure, which is
// more than its own for a model that plays in mono or in stereo (a reverb: Double Tank 13.75 mono, 14.25 stereo).
const costOf = (key, stereo) => {
  const symbol = String(key).split('#')[0], declared = Number((catalog && catalog.loads || {})[symbol]);
  const wide = stereo ? Number((catalog && catalog.loadsStereo || {})[symbol]) : NaN;
  if (catalog && catalog.nam.includes(symbol)) return declared;
  if (Number.isFinite(wide)) return wide;
  const own = Number(costs[symbol]);
  return Number.isFinite(own) && own > 0 ? own : declared;
};
// Whether a block's DSP figure is the firmware's declared one (a NAM block), not measured on the Floor's meter
const declaredCost = block => !!(catalog && catalog.nam.includes(block.model));
// Whether a block is its model's stereo version: the @stereo switch of a model that plays in mono or in stereo
// (focus_view.js reads it, the state's blocks carry it), and always for a stereo-only model, whose own figure is
// HX Edit's load_stereo already (catalog.loads has it).
const stereoBlock = block => block.stereo === true;
// Whether a model has that switch: HX Edit's picker's Stereo folder gives its stereo version, its Mono folder's mono one
const stereoSwitch = symbol => !!(catalog && catalog.models && (catalog.models[symbol] || {}).stereo);
// The words for a block's own version, shown in its status line: a model with the @stereo switch is mono or stereo
// by that switch; a stereo-only model (HX Edit gives it load_stereo and no switch) is always stereo; the rest mono.
// The ends, the split and the mixer are not chain blocks and have no version of their own.
const stereoWord = block => {
  if (!isChain(block)) return '';
  const symbol = block.model || '';
  if (stereoSwitch(symbol)) return stereoBlock(block) ? 'stereo' : 'mono';
  return Number.isFinite(Number(((catalog && catalog.loadsStereo) || {})[symbol])) ? 'stereo' : 'mono';
};
// The block's status line: its kind (a capture's name when it holds one), whether it is on, and its mono / stereo.
function blockStatus(block) {
  const m = model(block), taken = capture(block);
  return [taken ? m.name : kindOf(block), m.bypass ? (block.enabled ? 'on' : 'bypassed') : '', stereoWord(block)]
    .filter(Boolean).join(' · ');
}
// Units of a DSP's 75 (the meter's, the firmware's cost / 100) as the share the picker and the Floor show:
// 32.5 -> 43, 36 -> 48, 7.5 -> 10 (floor_firmware.share; not the units themselves as a %)
const unitShare = units => Math.round(units / 75 * 100);
// What HX Edit needs free to add a model or change a block to it: its own catalog figure (catalog.loads; a NAM block:
// the firmware's declared cost, whatever the capture then uses), as focus_view.js focusRoom checks it. A model with no
// figure there: what it costs (costOf). stereo: its stereo version (HX Edit's load_stereo, catalog.loadsStereo).
const admitOf = (symbol, stereo) => {
  const wide = stereo ? Number((catalog && catalog.loadsStereo || {})[symbol]) : NaN;
  if (Number.isFinite(wide)) return wide;
  const declared = Number((catalog && catalog.loads || {})[symbol]);
  return Number.isFinite(declared) ? declared : costOf(symbol, stereo);
};
// The cost key of a capture of the library on NAM's engine, and of a block (its capture's when its slot holds one)
const captureKey = c => c && /^[0-9a-f]{64}$/.test(String(c.id || '')) ? catalog.nam[0] + '#' + c.id : catalog.nam[0];
const costKey = block => {
  const c = isNam(block) && Number.isInteger(block.slot) ? (state.captures || []).find(x => x.slot === block.slot) : null;
  return c && /^[0-9a-f]{64}$/.test(String(c.id || '')) ? block.model + '#' + c.id : block.model;
};
// (the page's own changes to the loaded preset, for the unsaved mark: what HX Edit does by itself right after a load
// is not one of them; see receive)
const EDIT_ASKS = new Set(['set', 'model', 'capture', 'add', 'remove', 'move', 'moveSplit', 'route', 'endpoint', 'assign', 'snapValue', 'splitType', 'ir', 'rename', 'undo', 'redo', 'snapshot']);
let editAskedAt = 0;
const ask = (name, value) => {
  if (EDIT_ASKS.has(name)) editAskedAt = Date.now();
  if (name === 'undo' || name === 'redo') addFollow = null;       // (an add undone before it showed: nothing to pick)
  bridge.ask(name, value);
};
const el = (tag, cls, words) => { const node = document.createElement(tag); if (cls) node.className = cls; if (words !== undefined) node.textContent = words; return node; };
// Floor look's Art packs (floor_packs/), in every layout: its fourth tab, after a divider (what HX Edit and the Floor
// show, Show gear as, every pack on this PC and on the Floor), and one line at the right of the other tabs (up to date,
// look changed: Apply now, behind). The same in every Floor look (Focus Mode's Change look and the classic Floor look
// page too). One state from the launcher, {type: "floor"}; clicks go back as "floor" {do, variant?, choice?}.
const floorAsk = (doing, more) => ask('floor', {do: doing, ...(more || {})});
let floorSnapshot = null;
function floorState(floor) {
  floorSnapshot = floor;
}

const svg = inner => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
const ICON = {
  swap: svg('<path d="M3 5.5h9.5M10 3l2.5 2.5L10 8M13 10.5H3.5M6 8l-2.5 2.5L6 13"/>'),
  power: svg('<path d="M8 2v6"/><path d="M4.5 4.2a5 5 0 1 0 7 0"/>'),
  undo: svg('<path d="M5.5 3 2.5 6l3 3"/><path d="M2.5 6h7a4 4 0 0 1 0 8H7"/>'),
  trash: svg('<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9M6.7 7v4.5M9.3 7v4.5"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>'),
  split: svg('<path d="M2 8h4l4-4h4M6 8l4 4h4"/>'),
  mix: svg('<path d="M14 8h-4L6 4H2M10 8l-4 4H2"/>'),
  // an input or an output: a jack and its lead
  jack: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h8"/><rect x="12" y="12" width="10" height="8" rx="2"/><path d="M22 14.5h4.5M22 17.5h4.5"/><path d="M4 16c0-6 4-9 9-9"/></svg>',
};

// ---- which block, and what it is (as Focus Mode's page has it) -------------------------------------------------
const NEUTRAL = [152, 152, 152], NAM_TINT = [176, 112, 224];
const model = block => catalog.models[block.model] || {name: block.model, category: '', key: '', tint: NEUTRAL, pictures: [], params: []};
const isNam = block => catalog.nam.includes(block.model);
const isChain = block => /^block\d{1,2}$/.test(block.id);
const isEnd = block => /^(input|output)[AB]$/.test(block.id);
const namKinds = () => (catalog.nam_kinds && catalog.nam_kinds.length ? catalog.nam_kinds : [{name: 'NAM', gears: []}]);
function namKind(taken) {
  const kinds = namKinds();
  return (kinds.find(kind => kind.gears.includes((taken && taken.gear) || '')) || kinds[kinds.length - 1]).name;
}
function capture(block) {
  if (!isNam(block) || !Number.isInteger(block.slot)) return null;
  // (a version's slot: its capture's name, "Deluxe Reverb (Light)", and picture: state.versionCaptures)
  return (state.captures || []).find(c => c.slot === block.slot) || (state.versionCaptures || []).find(c => c.slot === block.slot)
    || {slot: block.slot, name: 'IR slot ' + block.slot, icon: ''};
}
const captureUrls = c => c && c.icon ? catalog.captures.pictures.map(url => url.replace('{icon}', encodeURIComponent(c.icon))) : [];
function pictures(block) {
  const taken = capture(block);
  return taken && taken.icon ? captureUrls(taken).concat(model(block).pictures) : model(block).pictures;
}
const tint = block => isNam(block) ? NAM_TINT : model(block).tint || NEUTRAL;
function title(block) {
  const taken = capture(block);
  if (taken) return taken.name;
  const ir = irOn(block); if (ir) return ir.name;
  if (isEnd(block)) return endName(block) || model(block).name;
  return model(block).name;
}
// An IR block's IR, as the IRs drawer lists it (state.irs), or null
function irOn(block) {
  if (!/^HD2_ImpulseResponse/.test(block.model || '') || !Number.isInteger(block.slot)) return null;
  return (state.irs || []).find(i => i.slot === block.slot) || null;
}
// The IR Select control of the selected IR block: its slot and the IR's name, as HX Edit's own panel shows it
function slotLabel(v) {
  const block = current(), ir = block && irOn({...block, slot: Math.round(v)});
  return ir ? Math.round(v) + ': ' + ir.name : '';
}
function kindOf(block) {
  if (irOn(block)) return model(block).name;
  const taken = capture(block);
  if (taken) return 'gear' in taken ? namKind(taken) : model(block).name;
  if (block.id === 'split') return 'Split';
  if (block.id === 'join') return 'Mixer';
  if (isEnd(block)) return block.id.startsWith('input') ? 'Input' : 'Output';
  return model(block).category || '';
}
function endName(block) {
  if (block.id.startsWith('input')) return workbenchName(catalog.inputs, block.input);
  return workbenchName(catalog.outputs, block.output);
}
function current() {
  if (!state || !state.selected) return null;
  return state.blocks.find(b => b.dsp === state.selected.dsp && b.id === state.selected.id) || null;
}
// A picture that tries each of its addresses in turn (the large render first where asked, else the small one).
// A picture already showing is moved to where it is wanted, not loaded again (a redraw must not flash the pictures
// empty): publishChain and publishInspector gather their pictures first (reusable), image() takes one with the same addresses.
let reusable = null;
function gather(container) {
  const found = new Map();
  for (const img of container.querySelectorAll('img[data-pics]')) {
    if (!found.has(img.dataset.pics)) found.set(img.dataset.pics, []);
    found.get(img.dataset.pics).push(img);
  }
  return found;
}
function image(urls, cls, small, lazy) {
  const key = (small ? 's|' : 'l|') + (urls || []).join('|'), kept = reusable && reusable.get(key);
  if (kept && kept.length) { const img = kept.pop(); img.className = cls || ''; return img; }
  const img = el('img', cls), list = (urls || []).slice();
  img.dataset.pics = key;
  if (small) list.reverse();
  img.alt = ''; img.draggable = false;
  if (lazy) img.loading = 'lazy';                               // (only the picker's many cards wait until they are in view)
  img.onerror = () => { if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden'; };
  if (list.length) img.src = list.shift(); else img.style.visibility = 'hidden';
  return img;
}

// ---- the chain --------------------------------------------------------------------------------------------------
let YA = 52, YB = 166, TILE_H = 104, TILE_TOP = 52, TILE_W = 105, TAG = 88;
const X0 = 74, R = 14;
// The chain's sizes in each layout (Batch 4): the same paths, places, drags and asks, drawn smaller in Classic+ (as HX
// Edit's own signal flow) and as gear on the stage (stageSizes). YA / YB: each lane's line; TILE_H: a block's height,
// TILE_TOP: from its top to the line; TAG: the width of the path's label beside it.
const CHAIN_SIZES = {workbench: {YA: 52, YB: 166, TILE_H: 104, TILE_TOP: 52, TILE_W: 105, TAG: 88}, classicplus: {YA: 36, YB: 136, TILE_H: 84, TILE_TOP: 34, TILE_W: 105, TAG: 0}};
function chainSizes(paths) {
  const s = layout === 'stage' ? stageSizes(paths) : CHAIN_SIZES[layout] || CHAIN_SIZES.workbench;
  YA = s.YA; YB = s.YB; TILE_H = s.TILE_H; TILE_TOP = s.TILE_TOP; TILE_W = s.TILE_W; TAG = s.TAG || 0;
  return s;
}
let shownChain = '';
function geometry(width) {
  // Eight places between the input (left) and the output (right); a gap is where the split or the mixer sits.
  const end = Math.max(X0 + 8 * 90, width - 74), step = (end - X0) / 8, tile = Math.min(TILE_W, step - 18);
  return {width, end, step, tile, px: k => X0 + step * k + (step - tile) / 2, gap: k => X0 + step * k};
}
// A change to the chain asked for here, shown until HX Edit's reading has it (workbenchPending).
let pending = null, pendingTimer = 0;
const PENDING_MS = 3000;
// After an add (every way there is: the picker, Classic+'s lists, a capture or an IR dropped on a "+"), the new block
// is picked once HX Edit shows it (workbenchAddSelect): addFollow, until then.
let addFollow = null;
function chainAsk(action, value) {
  const block = value.id ? state.blocks.find(b => b.dsp === value.dsp && b.id === value.id) : null;
  addFollow = action === 'add' ? workbenchAddFollow(value, state, Date.now()) : null;
  // (to the other path's lane B: pasted on its lane A first and moved down once the Floor has it, up to 4 s later)
  const wait = action === 'move' && value.to !== undefined && value.lane === 1 ? 6000 : PENDING_MS;
  pending = {action, ...value, block: block ? {...block} : null, until: Date.now() + wait};
  ask(action, value);
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => { pending = null; if (catalog && state) publishChain(true); }, wait + 50);
  if (catalog && state) publishChain(true);
}
function shownBlocks() {
  if (pending && Date.now() > pending.until) pending = null;
  const view = workbenchPending(state.blocks, pending, catalog.nam[0]);
  if (view.settled) pending = null;
  return view.blocks;
}
const same = (a, b) => !!a && !!b && a.dsp === b.dsp && a.id === b.id;
function chainTileView(block) {
  const view = blockView(block);
  return {...view, pictures: layout === 'stage' ? stagePictures(block) : pictures(block),
    gear: layout === 'stage' ? gearClass(block) : null};
}
function buildChainModel(paths, width, now) {
  const nowKey = now ? now.dsp + '|' + now.id : null;
  const preview = previewNow();
  const previewKeyValue = preview && preview.block ? preview.block.dsp + '|' + preview.block.id : null;
  const tile = block => block ? chainTileView(block) : null;
  const io = end => end ? {name: end.name, view: chainTileView(end.block)} : null;
  const splitFormatFn = p => splitFormat(p);
  return {
    layout, width, sizes: {YA, YB, TILE_H, TILE_TOP, TILE_W, TAG}, nowKey,
    preview: preview ? {tone: preview.tone, blockKey: previewKeyValue, kept: preview.kept, trial: preview.trial,
      free: preview.free, blockName: preview.block ? title(preview.block) : '', blockDsp: preview.block ? preview.block.dsp : null} : null,
    stage: layout === 'stage' ? {name: state ? sceneName(stageScene()) : '', pinned: scenePinned()} : null,
    dsp: [dspShare(0), dspShare(1)],
    pickingPlace: picking && picking.empty ? {dsp: picking.dsp, lane: picking.lane, place: picking.place} : null,
    paths: paths.map(p => ({
      ...p, a: p.a.map(tile), b: p.b ? p.b.map(tile) : null,
      input: io(p.input), output: io(p.output), inputB: io(p.inputB), outputB: io(p.outputB),
      split: p.split ? {...chainTileView(p.split), note: workbenchSplitNote(p.split, splitFormatFn(p.split)), gaps: workbenchNodeGaps(p, 'split')} : null,
      join: p.join ? {...chainTileView(p.join), note: workbenchMixNote(p.join), gaps: workbenchNodeGaps(p, 'join')} : null,
    })),
  };
}
function publishChain(force) {
  const board = $('board');
  if (!board || !catalog || !state) return;
  const paths = workbenchPaths(shownBlocks(), catalog, state.topology), sizes = chainSizes(paths);
  const style = getComputedStyle(board), width = Math.max(800, board.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - sizes.TAG);
  const now = picking && picking.adding ? state.blocks.find(b => b.dsp === picking.dsp && /^block/.test(b.id) && b.position === picking.place && b.path === picking.lane) || {dsp: picking.dsp, id: 'pending'} : current();
  const key = JSON.stringify([width, layout, sizes, paths.map(p => [p.a, p.b, p.from, p.to, p.split, p.join, p.inputB, p.outputB, p.input, p.output].map(x => JSON.stringify(x))),
    now && [now.dsp, now.id], (state.captures || []).map(c => [c.slot, c.name, c.icon]), (state.irs || []).map(i => [i.slot, i.name]), dsp,
    layout === 'stage' ? stageKey() : null, previewKey()]);
  if (!force && key === shownChain) return;
  shownChain = key;
  board.style.setProperty('--gh', TILE_TOP + 'px');
  dispatch?.({type: 'ui', patch: {board: buildChainModel(paths, width, now)}});
}
// A TONE3000 preview playing now (the session's tray word, toneTray): its tone and the block it plays on, else null.
function previewNow() {
  const t = toneTray;
  if (!t || !t.preview || !state || toolShown !== 'tone') return null;   // (only while the TONE3000 window is open, U4)
  const playing = (t.tray || []).find(i => i.state === 'ready' && i.trial === t.trial);
  if (!playing) return null;
  const block = t.target ? ownBlock((state.blocks || []).find(b => same(b, t.target)) || null, t.target) : null;
  return {tone: playing.name, block, kept: !!playing.kept, trial: t.trial, free: Array.isArray(t.free_slots) ? t.free_slots : []};
}
function previewKey() { const p = previewNow(); return p ? [p.tone, p.block && [p.block.dsp, p.block.id], p.kept, p.trial, p.free[0], toolPopped] : null; }
// The banner over the chain while a preview plays and TONE3000 is not over the chain (popped out, or its view closed
// with the window still open; T5, 2026-11-25): what plays where, and the tone's actions. It goes with the preview.
function dspShare(k) {
  const view = dsp && dsp[k];
  return view && typeof view.used === 'number' && view.budget ? {share: Math.round(100 * view.used / view.budget), level: view.level || ''} : null;
}
function fitsOn(block, path) {
  if (path === block.dsp) return true;
  const view = dsp && dsp[path], cost = costOf(costKey(block), stereoBlock(block));
  return !view || typeof view.used !== 'number' || !Number.isFinite(cost) || view.used + cost <= view.budget;
}
let dragging = null, dragDone = false;
function splitFormat(split) {
  const params = model(split).params;
  return (key, value) => { const p = params.find(item => item.id === key); return p ? shown(p, value) : String(value); };
}

// ---- the panel under the chain: the selected block, its controls, its capture --------------------------------------
let picking = false, shownPanel = '', pickedCategory = '', pickedTab = '', pickQuery = '';
let pickedKind = '';                                          // the NAM category picked in the picker's Captures column ('' = all captures)
function controlsOf(block) {
  return model(block).params.filter(p => !(isNam(block) && p.id === 'Index'));
}
const ARC_FROM = -225, ARC_TO = 45, RING = 38;
function arc(from, to) {
  const pt = deg => [46 + RING * Math.cos(deg * Math.PI / 180), 46 + RING * Math.sin(deg * Math.PI / 180)];
  const [x0, y0] = pt(from), [x1, y1] = pt(to);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${RING} ${RING} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
// A list setting with more than two choices: a drop-down (turning a dial through a long list of inputs was hard to
// find, seen 2026-11-23); two choices stay a switch or a dial, a time that can follow the tempo stays a dial.
// (an IR block's IR Select: the Floor's IRs by name, as the IRs drawer lists them; HX Edit's own list has no names)
const irSelect = p => p.id === 'Index' && !!current() && isIr(current());
function choices(p) {
  if (irSelect(p)) {
    const list = (state.irs || []).map(i => [i.slot, i.slot + ': ' + i.name]), now = current().slot;
    if (Number.isInteger(now) && !list.some(([slot]) => slot === now)) list.unshift([now, now + ': (not in the list)']);
    return list;
  }
  const low = typeof p.min === 'number' ? p.min : 0;
  return (positions(p) || []).map((name, i) => [low + i, name]);
}
const isList = p => irSelect(p) || (p.kind !== 'switch' && !p.sync && (positions(p) || []).length > 2);
// ---- an input's or an output's chooser (R7) -------------------------------------------------------------------------
// HX Edit's own list for that place (HelixControls.json input_type / output_type, catalog.inputs / outputs), by the
// number the preset keeps (@input / @output); path 2's outputs cannot go to Path 2A / 2B / 2A+B. The same rule as the
// picker's (pickRule): a click lines one up on the card, Replace (or a double-click, or Enter) sets it: one write of
// @input / @output with the single-change flag, one undo step (as HX Edit's own list and Levels' own output change).
function endpointChoices(block) {
  const input = block.id.startsWith('input'), list = (input ? catalog.inputs : catalog.outputs) || [];
  return list.map((name, route) => ({route, name: workbenchName(list, route), full: name}))
    .filter(c => input || block.dsp === 0 || ![2, 3, 4].includes(c.route));
}
const endpointNow = block => block.id.startsWith('input') ? block.input : block.output;
function openEndpointPicker() {
  const block = current(); if (!block || !isEnd(block)) return;
  lined = replaced = null; picking = {endpoint: true}; shownPanel = ''; publishInspector();
}
function endpointRule(block, choice, how) {
  if (how === 'click' && choiceDouble(block, 'e:' + choice.route)) how = 'double';
  if (choice.route === endpointNow(block)) { if (lined) { lined = null; redrawPick(); } return; }
  if (how === 'click') { lined = {dsp: block.dsp, id: block.id, route: choice.route}; replaced = null; redrawPick(); return; }
  replaceEndpoint(block, choice.route);
}
function replaceEndpoint(block, route) {
  if (!Number.isInteger(route) || route === endpointNow(block)) return;
  replaced = {dsp: block.dsp, id: block.id, was: endName(block) || 'None', route, until: Date.now() + 4000}; lined = null;
  const key = block.id.startsWith('input') ? 'input' : 'output';
  noteStep(block, {[key]: endpointNow(block) ?? null}, {[key]: route});
  ask('endpoint', {dsp: block.dsp, id: block.id, value: route});
  redrawPick();
}
const SPLIT_TYPES = [['Y', 'HD2_AppDSPFlowSplitY'], ['A/B', 'HD2_AppDSPFlowSplitAB'], ['Crossover', 'HD2_AppDSPFlowSplitXOver'], ['Dynamic', 'HD2_AppDSPFlowSplitDyn']];
// What the routing button of a split, a mixer, or lane B's own input or output does, by the path's shape
// (focus_view.checked_route checks the same): {label, hint} or null.
function routeChoice(block) {
  const word = state && Array.isArray(state.topology) ? state.topology[block.dsp] : null;
  if (typeof word !== 'string' || !word.includes('B')) return null;
  const choices = {
    split: word.startsWith('S') && {label: 'Give lane B its own input', hint: 'Lane B takes its own input instead of splitting off lane A (HX Edit\'s Create Input).'},
    join: word.endsWith('J') && {label: 'Give lane B its own output', hint: 'Lane B goes to its own output instead of mixing back into lane A.'},
    inputB: !word.startsWith('S') && {label: 'Put the split back', hint: 'Lane B splits off lane A again instead of taking its own input.'},
    outputB: !word.endsWith('J') && {label: 'Put the mixer back', hint: 'Lane B mixes back into lane A again instead of going to its own output.'}};
  return choices[block.id] || null;
}
function removeBlock(block) {
  if (!block || !isChain(block)) return;
  chainAsk('remove', {dsp: block.dsp, id: block.id});
  if (picking) closePicker();
}
function placeTarget() {
  // The empty place the picker fills, drawn as a block that is not there yet.
  return {dsp: picking.dsp, id: '', model: '', enabled: true, isPlace: true, lane: picking.lane, place: picking.place};
}
function blockView(block) {
  if (!block) return null;
  const m = model(block), taken = capture(block), end = isEnd(block);
  const cost = isChain(block) ? costOf(costKey(block), stereoBlock(block)) : null;
  const view = dsp && dsp[block.dsp], budget = view && view.budget ? view.budget : 75;
  const route = routeChoice(block);
  return {
    block, name: title(block), status: blockStatus(block), pictures: pictures(block), tint: tint(block),
    kind: kindOf(block), isChain: isChain(block), isEnd: end, isNam: isNam(block), isSplit: block.id === 'split',
    isJoin: block.id === 'join', bypass: !!m.bypass, enabled: !!block.enabled, engine: m.name,
    taken: taken ? {slot: block.slot, name: taken.name, gear: taken.gear, icon: taken.icon,
      kind: 'gear' in taken ? namKind(taken) : 'Not in the NAM library', urls: captureUrls(taken)} : null,
    costShare: Number.isFinite(cost) && cost > 0 ? Math.round(100 * cost / budget) : null,
    dspShare: view && typeof view.used === 'number' && view.budget ? Math.round(100 * view.used / view.budget) : null,
    route: route ? {label: route.label, hint: route.hint} : null,
    splitTypes: block.id === 'split' ? SPLIT_TYPES.map(([label, symbol]) => ({label, symbol, on: block.model === symbol})) : null,
    isPlace: !!block.isPlace, lane: block.lane, place: block.place,
  };
}
function choiceView(block, space, item) {
  const facts = choiceFacts(block, space, item);
  return {...facts, item, key: choiceKey(item), selected: isLined(block, item)};
}
function buildPickerModel(block) {
  const s = pickChoices(block), raw = pickItems(block, s), space = s.space;
  return {
    block: blockView(block), space, categories: s.lists.map(group => ({name: group.name, tint: group.tint.join(' '),
      on: group.name === pickedCategory && pickedTab !== 'all'})),
    captureCount: s.captures.length, captured: pickedTab === 'all',
    tabs: pickedTab === 'all'
      ? [{value: '', label: 'All', count: s.captures.length, on: !pickedKind},
          ...namKinds().map(kind => ({value: kind.name, label: kind.name.replace(/^NAM /, ''),
            count: s.captures.filter(c => namKind(c) === kind.name).length, on: pickedKind === kind.name}))]
      : s.folders.map(folder => ({value: folder.name, label: folder.name || pickedCategory, count: folder.models.length, on: pickedTab === folder.name})),
    query: pickQuery, pickedKind, pickedTab,
    items: raw.map(item => item.h ? {heading: item.h} : item.p ? {note: item.p} : {choice: choiceView(block, space, item)}),
    lined: lined && same(lined, block) && lined.symbol !== undefined ? (() => { const item = linedItem(); return item ? choiceView(block, space, item) : null; })()
      : lined && same(lined, block) && lined.slot !== undefined ? (() => { const item = linedItem(); return item ? choiceView(block, space, item) : null; })() : null,
    replaced: replaced && same(replaced, block) ? {was: replaced.was} : null,
    canRemove: !block.isPlace && isChain(block),
    searchPlaceholder: pickedTab === 'all' && pickedKind ? pickedKind : pickedTab === 'all' ? 'captures' : (pickedCategory || 'models').toLowerCase(),
  };
}
function buildEndpointModel(block) {
  return {
    block: blockView(block), input: block.id.startsWith('input'), side: block.id.startsWith('input') ? 'Input' : 'Output',
    choices: endpointChoices(block).map(choice => ({...choice, on: choice.route === endpointNow(block),
      selected: !!lined && same(lined, block) && lined.route === choice.route})),
    lined: lined && same(lined, block) && lined.route !== undefined ? endpointChoices(block).find(c => c.route === lined.route) || null : null,
    replaced: replaced && same(replaced, block) && replaced.route !== undefined ? {was: replaced.was} : null,
  };
}
function buildInspectorModel() {
  const block = current(), target = picking && picking.empty ? placeTarget() : block;
  let mode;
  if (picking && picking.empty && picking.adding) mode = 'adding';
  else if (picking && picking.endpoint) mode = block && isEnd(block) ? 'endpoint' : layout === 'classicplus' ? 'edit' : block ? 'block' : 'empty';
  else if (layout === 'classicplus') mode = 'edit';
  else if (picking && picking.empty) mode = 'picker';
  else if (!block) mode = 'empty';
  else if (picking) mode = 'picker';
  else mode = 'block';
  return {
    mode, layout, panelTab, block: target || null, realBlock: block || null, view: target && !target.isPlace ? blockView(target) : null,
    adding: picking && picking.empty && picking.adding ? {...picking.adding, dsp: target.dsp, lane: target.lane, place: target.place} : null,
    picker: (mode === 'picker' || mode === 'edit') && target ? buildPickerModel(target) : null,
    endpoint: mode === 'endpoint' && block ? buildEndpointModel(block) : null,
    state, catalog, dsp, costs,
  };
}
function publishInspector() {
  dispatch?.({type: 'ui', patch: {inspector: buildInspectorModel()}});
}

// ---- stage 3: what HX Edit keeps about a block's controls (read-only for now) ---------------------------------------
// state.assign (focus_view.js focusAssign): controls {key: {controller, min, max, cc, snapshotOff}}, footswitch
// {index, label, color, momentary, enabled}, snapshots [{on, values}]. Controller numbers are shown as HX Edit stores
// them until their names are checked against HX Edit's own tab.
let panelTab = 'controls';
const snapHeld = new Map();                    // "dsp:id:snapshot:key" -> a value set in a snapshot that is not on
// HX Edit's controller numbers, as checked against its own Bypass/Controller Assign tab (2026-11-22: Fassel Position on
// EXP Pedal 2 = 2, Kinky Boost Drive and Boost on Snapshots = 19); the others still show their number.
// (0, 1, 18 seen with the chain probe; 3-6 and 16 set in HX Edit's own tab and read here, 2026-11-23: Footswitch n is
// n + 5. HX Edit offers no Footswitch 6 (11) and nothing at 17 on the Floor, so neither is offered here.)
const CONTROLLERS = {0: 'None', 1: 'EXP Pedal 1', 2: 'EXP Pedal 2', 3: 'EXP Pedal 3', 4: 'Variax Volume', 5: 'Variax Tone',
  ...Object.fromEntries([1, 2, 3, 4, 5, 7, 8, 9, 10, 11].map(n => [n + 5, 'Footswitch ' + n])), 18: 'MIDI CC', 19: 'Snapshots'};
const CONTROLLER_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 18, 19];
const assigned = c => c.controller !== undefined && c.controller !== 0;
const controllerName = code => CONTROLLERS[code] || 'controller ' + treeText(code);
function treeText(value) {
  if (value && typeof value === 'object' && 'unsupportedType' in value) return '(kind ' + value.unsupportedType + ')';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2);
  return value === undefined ? '' : String(value);
}
// ---- the picker: another model or a capture for the selected block -------------------------------------------------
function categoryOf(block) {
  if (isNam(block)) return '';
  const name = model(block).category;
  return (catalog.lists || []).some(group => group.name === name) ? name : ((catalog.lists || [])[0] || {}).name || '';
}
let lastCategory = '';
function openPlacePicker(dsp, lane, place) {
  if (picking && picking.adding) addFollow = null;              // (another "+" meanwhile: the earlier add is not picked)
  picking = {empty: true, dsp, lane, place};   // (empty, not place: place 0 is a place too) pickQuery = '';
  pickedCategory = lastCategory || ((catalog.lists || [])[0] || {}).name || ''; pickedTab = ''; pickedKind = '';
  shownPanel = ''; shownChain = '';
  publishChain(true); publishInspector();
}
function pickHome(block, tab) {
  // The lists open on the block's own category. A NAM block's on "NAM captures" with its capture's own kind picked
  // (All when its kind is not known), as is "Change capture" (Reveal B9: the captures are one category of their own).
  pickQuery = '';
  const taken = isNam(block) ? capture(block) : null;
  pickedKind = taken && 'gear' in taken ? namKind(taken) : '';
  pickedCategory = tab === 'captures' || isNam(block) ? '' : categoryOf(block);
  pickedTab = tab === 'captures' || isNam(block) ? 'all' : '';
}
function openPicker(tab) {
  const block = current(); if (!block || !isChain(block)) return;
  lined = replaced = null;
  // (Classic+: the lists are in place under the chain, no dialog: they go to the block's own category)
  if (layout !== 'classicplus') picking = {block: true};
  pickHome(block, tab);
  shownPanel = '';
  publishInspector();
}
function closePicker() {
  lined = replaced = null;
  if (!picking) return;
  const place = picking.empty;
  picking = false; shownPanel = ''; publishInspector();
  if (place) publishChain(true);
}
function room(block) {
  // What the selected block may cost on its DSP, in the units of the Floor's own meter: what is free plus its own.
  const view = dsp && dsp[block.dsp];
  if (!view || typeof view.used !== 'number') return null;
  return {left: view.budget - view.used + (costOf(costKey(block), stereoBlock(block)) || 0), budget: view.budget};
}
// The version of a model a picker folder holds: HX Edit's Stereo folder its stereo one (its @stereo switch on), its
// Mono folder its mono one; another folder (Legacy, Guitar, Single...) the model as it is there, null.
const folderStereo = name => name === 'Stereo' ? true : name === 'Mono' ? false : null;
// The picker's choices for a block, shared (Batch 4): the picker dialog draws them as cards, Classic+'s Edit area as
// its lists in place. One list of choices, one way to pick (pickModel, pickCapture): the same asks, the same DSP room
// check (room, the "full" mark; focus_view.js checks again) and the same undo step, in every layout.
function pickChoices(block) {
  const lists = catalog.lists || [], captures = state.captures || [];
  if (pickedKind && !namKinds().some(kind => kind.name === pickedKind)) pickedKind = '';
  const group = lists.find(g => g.name === pickedCategory);
  // (Reveal B9: the captures are one category of their own, "NAM captures" (pickedTab 'all', pickedKind its kind
  // tab); a stock category no longer has a Captures tab, and no capture shows under Distortion and the like)
  const kinds = [];
  if (!group || pickedTab === 'captures') pickedTab = 'all';
  const folders = pickedTab === 'all' ? [] : group.folders;
  if (pickedTab !== 'all' && !folders.some(f => f.name === pickedTab)) {
    // (the block's own version: its Stereo folder for a stereo block, its Mono folder for a mono one)
    const own = folders.find(f => f.models.includes(block.model) && (!stereoSwitch(block.model) || folderStereo(f.name) === stereoBlock(block)))
             || folders.find(f => f.models.includes(block.model));
    pickedTab = own ? own.name : folders.length ? folders[0].name : '';
  }
  const mine = pickedTab === 'all' ? captures.filter(c => !pickedKind || namKind(c) === pickedKind) : [];
  return {lists, captures, space: room(block), namCost: costOf(catalog.nam[0]), group, kinds, mine, folders};
}
// The two category columns: HX Edit's own categories, and the captures on the Floor by NAM category (the classic
// picker's NAM Amp, NAM Amp + cab, NAM Cab, NAM Pedal, NAM Other), each with how many it holds; Remove block last.
// Picking: a model or a capture for the block, or added at the "+" picked (one undo step, as HX Edit's own picker).
// The same choice asked again before a reading shows it (a double-click) is not asked twice (workbenchSwapRepeat).
let swapAsked = null;
// The version of a model a choice is (item.stereo: true for HX Edit's Stereo folder, false for its Mono folder, left
// out for another folder's): only a model with that switch has both; the others are what they are.
const itemVersion = item => item.stereo === undefined || !stereoSwitch(item.symbol) ? null : item.stereo;
function pickModel(block, item) {
  const symbol = item.symbol, version = itemVersion(item);
  const choice = version === null ? {symbol} : {symbol, stereo: version};
  if (block.isPlace) {
    startAdding(catalog.models[symbol] ? catalog.models[symbol].name : symbol, (catalog.models[symbol] || {}).pictures);
    chainAsk('add', {dsp: block.dsp, lane: block.lane, place: block.place, ...choice});
    publishInspector();
  } else if ((symbol !== block.model || (version !== null && version !== stereoBlock(block))) &&
             !workbenchSwapRepeat(swapAsked, block, choice, Date.now())) {
    swapAsked = {dsp: block.dsp, id: block.id, ...choice, at: Date.now()};
    ask('model', {dsp: block.dsp, id: block.id, ...choice});
  }
}
function pickCapture(block, c) {
  if (block.isPlace) { startAdding(c.name, captureUrls(c)); chainAsk('add', {dsp: block.dsp, lane: block.lane, place: block.place, slot: c.slot}); publishInspector(); }
  else if (!(isNam(block) && block.slot === c.slot) && !workbenchSwapRepeat(swapAsked, block, {slot: c.slot}, Date.now())) {
    swapAsked = {dsp: block.dsp, id: block.id, slot: c.slot, at: Date.now()};
    ask('capture', {dsp: block.dsp, id: block.id, slot: c.slot});
  }
}
// After a model or a capture is clicked for a "+", the place stays the new block's (a quiet "Adding ..." card) until
// HX Edit has it and it is picked (addFollow, then pickBlock), never the block picked before (Nick, 2026-11-25: the
// old block showed for a moment first). The block picked before comes back only when the add was refused, undone or
// timed out (addFollow ended with nothing to pick), or the player picked something else meanwhile.
let addingTimer = 0;
function startAdding(name, pics) {
  picking = {...picking, adding: {name: String(name || 'the block'), pics: pics || [], until: Date.now() + WORKBENCH_ADD_SELECT_MS + 500, picked: null}};
  shownPanel = '';
  clearTimeout(addingTimer);
  addingTimer = setTimeout(() => { if (settleAdding() && catalog && state) render(); }, WORKBENCH_ADD_SELECT_MS + 600);
}
function settleAdding() {
  const a = picking && picking.empty && picking.adding;
  if (!a) return false;
  const now = Date.now(), on = current();
  if (a.picked ? !(same(on, a.picked) || now > a.picked.until) : !!addFollow && now <= a.until) return false;
  picking = false; shownPanel = ''; shownChain = '';
  return true;
}
// The choices shown for the category, kind and search picked: [{h: heading} | {p: words} | {symbol} | {capture}]
function pickItems(block, s) {
  const query = pickQuery.trim().toLowerCase();
  if (pickedTab === 'captures' || pickedTab === 'all') {
    const list = s.mine.filter(c => !query || c.name.toLowerCase().includes(query));
    if (!list.length) return [{p: s.mine.length ? 'No capture here matches.' : 'No ' + (pickedTab === 'all' && pickedKind ? pickedKind + ' ' : '') + 'capture on the Floor yet. Put one there from the NAM library.'}];
    if (pickedTab === 'all' && !pickedKind && !query) {
      return namKinds().flatMap(kind => { const these = list.filter(c => namKind(c) === kind.name); return these.length ? [{h: kind.name}, ...these.map(capture => ({capture}))] : []; });
    }
    return list.map(capture => ({capture}));
  }
  const folder = s.folders.find(f => f.name === pickedTab);
  const symbols = query ? s.lists.flatMap(g => g.folders.flatMap(f => f.models)).filter((x, i, a) => a.indexOf(x) === i && catalog.models[x].name.toLowerCase().includes(query))
                        : folder ? folder.models : [];
  if (!symbols.length) return [{p: 'Nothing matches that search.'}];
  // (the folder picked is the version: HX Edit's Stereo folder gives the model's stereo one, its Mono folder the mono
  // one; a model without that switch is the same in both, and the Stereo folder's cost is its own)
  const version = folder ? folderStereo(folder.name) : null;
  return symbols.slice(0, 240).map(symbol => (version === null ? {symbol} : {symbol, stereo: version}));
}
// What a choice is for a block: its picture, name, mark (in use, its slot, its DSP), whether it is the one in use and
// whether it fits the DSP's room (space: room(block))
function choiceFacts(block, space, item) {
  const costText = cost => space && Number.isFinite(cost) ? Math.round(100 * cost / space.budget) + '%' : '';
  // (whether it fits, as HX Edit decides it: what it needs free is its catalog figure, admitOf; the tile shows what it
  // uses, costOf. A NAM capture measured at 36% still needs 48% free to go in: live 2026-11-26, preset 006)
  const needs = need => 'HX Edit needs ' + costText(need) + ' of DSP ' + (block.dsp + 1) + ' free for it, ' +
    Math.max(0, Math.round(100 * space.left / space.budget)) + '% is free';
  let pics, tintOf, name, mark, inUse, full, words, share, why = '';
  if (item.symbol) {
    // (a choice of HX Edit's Stereo folder is that model's stereo version: its cost and what it needs free are its
    // load_stereo; a model without an @stereo switch is what it is in either folder)
    const version = itemVersion(item), stereo = version === null ? stereoBlock(block) && item.symbol === block.model : version;
    const m = catalog.models[item.symbol], cost = costOf(item.symbol, stereo), need = admitOf(item.symbol, stereo);
    inUse = item.symbol === block.model && (version === null || version === stereoBlock(block));
    full = !inUse && !!space && Number.isFinite(need) && need > space.left + 1e-6;
    pics = m.pictures; tintOf = m.tint; name = m.name; share = costText(cost); mark = inUse ? 'in use' : share;
    if (full) why = needs(need);
    words = m.name + (stereo && stereoSwitch(item.symbol) ? ' (stereo)' : '') + (full ? ': not enough room (' + why + ')' : '');
  } else {
    // (on a NAM block a capture is its Index: nothing more to fit; elsewhere a new NAM block)
    const c = item.capture, cost = isNam(block) ? 0 : costOf(captureKey(c)), need = isNam(block) ? 0 : admitOf(catalog.nam[0]);
    inUse = isNam(block) && block.slot === c.slot; full = !inUse && !!space && Number.isFinite(need) && need > space.left + 1e-6;
    pics = captureUrls(c); tintOf = NAM_TINT; name = c.name; share = isNam(block) ? '' : costText(cost); mark = inUse ? 'in use' : isNam(block) ? 'slot ' + c.slot : share;
    if (full) why = needs(need);
    words = c.name + ' (' + namKind(c) + ', IR slot ' + c.slot + ')' + (full ? ': not enough room (' + why + ')' : '');
  }
  return {pics, tintOf, name, mark, inUse, full, words, share, why};
}
const choiceKey = item => item.symbol
  ? 'm:' + item.symbol + (itemVersion(item) === null ? '' : itemVersion(item) ? ':stereo' : ':mono')
  : 'c:' + item.capture.slot;
// ---- the click rule (Reveal B10; Nick, 2026-11-25: "consistent, not annoying"; to be felt live, kept in one place) --
// An empty place ("+"): a click adds there at once (nothing to lose; Undo takes it away). An existing block, in every
// layout: a click lines the choice up (the picker's card, Classic+'s Edit area header: "Replace with <name>, n% of
// DSP d" and Replace); Replace swaps it (one undo step, as a click did before); a double-click, or Enter, replaces at
// once. A choice that does not fit lines up with Replace off and the reason; the one in use lines nothing up. After a
// Replace the picker stays: "Replaced <old>. Undo in the top bar puts it back." until another is lined up or it closes.
let lined = null, replaced = null;          // {dsp, id, symbol | slot, stereo} lined up; {dsp, id, was} just replaced
const isLined = (block, item) => !!lined && same(lined, block) && (item.symbol
  ? lined.symbol === item.symbol && (lined.stereo ?? null) === itemVersion(item)
  : !!item.capture && lined.slot === item.capture.slot);
function linedItem() {
  if (!lined) return null;
  if (lined.symbol) {
    if (!catalog.models[lined.symbol]) return null;
    return lined.stereo === null || lined.stereo === undefined ? {symbol: lined.symbol} : {symbol: lined.symbol, stereo: lined.stereo};
  }
  const c = (state.captures || []).find(x => x.slot === lined.slot);
  return c ? {capture: c} : null;
}
// The second click on the same choice of the same block: its double-click (workbenchSecondClick). The list is redrawn by
// the first click, so the element's own dblclick never reached it (PR #9 review, P2): the picker, Classic+, endpoints.
let choiceClicks = null;
function choiceDouble(block, key) {
  const next = workbenchSecondClick(choiceClicks, block.dsp + ':' + block.id + ':' + key, Date.now());
  choiceClicks = next.last;
  return next.double;
}
function pickRule(block, item, how) {
  if (block.isPlace) {
    // (a choice that does not fit is not asked of HX Edit: the reason instead, live 2026-11-26 12:53: HX Edit refused
    // it and the page said only "HX Edit did not make that change.")
    const f = choiceFacts(block, room(block), item);
    if (f.full) { toast(f.name + ' does not fit: ' + f.why + '. Remove or change a block on Path ' + (block.dsp + 1) + ' first.'); return; }
    item.symbol ? pickModel(block, item) : pickCapture(block, item.capture);
    return;
  }
  if (how === 'click' && choiceDouble(block, choiceKey(item))) how = 'double';
  const f = choiceFacts(block, room(block), item);
  if (f.inUse) { if (lined) { lined = null; redrawPick(); } return; }
  if (how === 'click') {
    if (isLined(block, item)) return;
    lined = {dsp: block.dsp, id: block.id, symbol: item.symbol || null, stereo: item.symbol ? itemVersion(item) : null,
             slot: item.capture ? item.capture.slot : null};
    replaced = null; redrawPick();
    return;
  }
  replaceWith(block, item, f);
}
function replaceLined() {
  if (lined && lined.route !== undefined) { const block = current(); if (block && same(lined, block)) replaceEndpoint(block, lined.route); return; }
  const block = current(), item = linedItem();
  if (!block || !item || !same(lined, block)) return;
  replaceWith(block, item, choiceFacts(block, room(block), item));
}
function replaceWith(block, item, f) {
  if (f.full || f.inUse) return;
  const version = item.symbol ? itemVersion(item) : null;
  replaced = {dsp: block.dsp, id: block.id, was: title(block), symbol: item.symbol || null, slot: item.capture ? item.capture.slot : null,
              until: Date.now() + 4000};
  noteStep(block, item.symbol ? {model: block.model} : {model: block.model, slot: block.slot ?? null},
           item.symbol ? {model: item.symbol, ...(version === null ? {} : {stereo: version})}
                       : {model: isNam(block) ? block.model : catalog.nam[0], slot: item.capture.slot});
  lined = null;
  item.symbol ? pickModel(block, item) : pickCapture(block, item.capture);
  redrawPick();
  // (the choice shows as in use at once, until HX Edit's reading redraws the list; refused, the notice redraws it)
  const choice = $('insp').querySelector('[data-choice="' + choiceKey(item) + '"]');
  if (choice) {
    for (const was of choice.parentElement ? choice.parentElement.querySelectorAll('.on') : []) was.classList.remove('on');
    choice.classList.add('on'); choice.querySelector('i').textContent = 'in use';
  }
}
function redrawPick() { shownPanel = ''; if (catalog && state) publishInspector(); }
// An Undo answers at once (S5), as a pick does (A7): the button shows it is working until HX Edit's reading moves its
// undo position (undoBusy); and when the last step is the page's own Replace (a model, a capture, an input's or an
// output's place: lastStep) and it is still HX Edit's last one, the block shows what it had before at once and Redo
// lights (undoShow, held over readings that do not show the undo yet; HX Edit's reading confirms or corrects it).
let lastStep = null, undoShow = null, undoBusy = null;
const holdsAll = (b, values) => Object.keys(values).every(k => (b[k] ?? null) === values[k]);
function noteStep(block, before, after) {
  lastStep = {dsp: block.dsp, id: block.id, before, after, until: Date.now() + 4000};
}
function settleStep() {
  if (!lastStep || !state) return;
  const b = state.blocks.find(x => same(x, lastStep));
  if (!b) { lastStep = null; return; }
  if (lastStep.at === undefined) {
    if (holdsAll(b, lastStep.after)) lastStep.at = state.undoAt; else if (Date.now() > lastStep.until) lastStep = null;
    return;
  }
  if (!holdsAll(b, lastStep.after) || state.undoAt !== lastStep.at) lastStep = null;
}
function askUndo(action) {
  undoBusy = {action, from: state ? state.undoAt : null, until: Date.now() + 3000};
  // (a knob keeps showing its own value for 600 ms after its last write, pane_controls held, so it does not jump back
  // while HX Edit catches up; an Undo within that time showed the changed value until it ran out: HX Edit's own
  // answer wins at once now)
  held.clear(); snapHeld.clear();
  if (action === 'undo' && lastStep && lastStep.at !== undefined && state && state.undoAt === lastStep.at) {
    const b = state.blocks.find(x => same(x, lastStep));
    if (b && holdsAll(b, lastStep.after)) {
      undoShow = {dsp: b.dsp, id: b.id, values: lastStep.before, from: state.undoAt, until: Date.now() + 3000};
      Object.assign(b, lastStep.before); state.redo = true; state.values = {};
      lastStep = null; replaced = null; lined = null; shownPanel = ''; shownChain = '';
    }
  }
  if (action === 'redo') redoAskedAt = Date.now();
  ask(action);
  if (catalog && state) render();
}
function settleUndo() {
  if (undoBusy && (!state || state.undoAt !== undoBusy.from || Date.now() > undoBusy.until)) undoBusy = null;
  if (!undoShow || !state) return;
  if (state.undoAt !== undoShow.from || Date.now() > undoShow.until) { undoShow = null; return; }
  const b = state.blocks.find(x => same(x, undoShow));
  if (b) { Object.assign(b, undoShow.values); state.redo = true; state.values = {}; }
}
// The note after a Replace says only what is true (R4; live 2026-11-25 12:32-12:34: after Undo it still said
// "Replaced Tilt. Undo in the top bar puts it back." while Simple EQ was back): it shows while the block holds what
// Replace put there and that step is HX Edit's last one (its undo position as the reading that showed it had it).
// An Undo, a Redo, another edit, another block or a refusal ends it for good.
function settleReplaced() {
  if (!replaced || !state) return;
  const block = state.blocks.find(b => same(b, replaced)), now = current();
  if (!block || !now || !same(now, replaced)) { replaced = null; return; }
  const holds = replaced.route !== undefined ? endpointNow(block) === replaced.route
    : replaced.symbol ? block.model === replaced.symbol : isNam(block) && block.slot === replaced.slot;
  if (replaced.at === undefined) {                                // (waiting for HX Edit's reading to show it)
    if (holds) replaced.at = state.undoAt;
    else if (Date.now() > replaced.until) replaced = null;
    return;
  }
  if (!holds || state.undoAt !== replaced.at) replaced = null;
}
// ---- the top bar ---------------------------------------------------------------------------------------------------
let snapGroup = null;                                         // which four snapshots show: 0 (1-4) or 1 (5-8)
let snapRename = null;
let presetRename = null;
function drawBar() {
  const preset = state.preset;
  // (the setlist's own name over the preset's: "USER 1"; the list once the loaded setlist's names or the setlists are known)
  const listed = !!preset && (!!loadedPresets() || setlistNames().length > 0);
  dispatch?.({type: 'preset-bar', bar: {
    hasPreset: !!preset, listed,
    number: preset ? String(preset.number).padStart(3, '0') : '',
    name: preset ? presetShownName() : 'Waiting for HX Edit',
    nameTitle: pendingHere() ? 'Renamed here: the Floor gets this name at the next Save' : '',
    setlist: preset && Number.isInteger(preset.setlist) ? setlistName(preset.setlist) :' ',
    edited: changedHere(),
  }});
  // (a name box open on a preset or a snapshot that is gone: it closes, keeping the old name)
  if (naming && (naming.preset !== presetWord() || (naming.what === 'snapshot' && typeof (state.snapshots || [])[naming.index] !== 'string'))) naming.done(false);
  if (!listed) closePresets(); else if (presetListOpen) fillPresets();
  // Undo and Redo as HX Edit's own Edit menu offers them (state.undo / state.redo, target_binding canUndo / canRedo):
  // HX Edit empties its history on a preset load, so no other preset's step is offered, and the steps made on this
  // preset before the Workbench first saw it (in Classic, Focus Mode) stay undoable. The steps seen made here
  // (ownSteps, redoTrack) only where HX Edit's answer could not be read (workbenchUndoRedo).
  const can = workbenchUndoRedo(state.undo, state.redo, ownSteps, redoTrack);
  dispatch?.({type: 'transport', transport: {
    undoDisabled: !can.undo, redoDisabled: !can.redo,
    // (an Undo or Redo asked: its button shows it until HX Edit's reading moves, S5)
    undoBusy: !!undoBusy && undoBusy.action === 'undo', redoBusy: !!undoBusy && undoBusy.action === 'redo',
    tempo: typeof state.tempo === 'number' ? state.tempo.toFixed(1) : null,
  }});
  // the snapshots as buttons: four at a time, the other four behind one more
  const names = state.snapshots || [], on = Number.isInteger(state.snapshot) ? state.snapshot : -1;
  if (naming && naming.what === 'snapshot') return;              // (the name box stays as it is while it is open)
  const group = snapGroup ?? (on >= 4 ? 1 : 0), first = group * 4;
  dispatch?.({type: 'snapshots', snapshots: {
    hidden: !names.length, group,
    items: names.slice(first, first + 4).map((saved, i) => {
      const index = first + i, name = snapshotShown(index, saved);
      return {index, name: name || 'Snapshot ' + (index + 1), on: index === on};
    }),
    more: names.length > 4,
    otherLabel: group ? '1–4' : '5–' + Math.min(8, names.length),
    otherTitle: 'Show snapshots ' + (group ? '1 to 4' : '5 to ' + Math.min(8, names.length)),
  }});
}
let shownPresets = '', presetListOpen = false;
const presetListAt = () => lookingAt() === null && state && state.preset ? state.preset.number : -1;
function fillPresets() {
  // The setlists beside the presets (Batch 3): a click on a setlist only shows its presets; the dot is the loaded
  // preset's setlist. Without the setlists' names (setlists.js did not install), the loaded setlist's presets alone.
  if (!presetListOpen) return;
  const lists = setlistNames(), shown = shownSetlist(), read = namesIn(shown), names = read.names;
  const at = presetListAt(), top = pinnedIn(shown, names);
  const key = JSON.stringify([at, top, names, lists, shown, setlistOf(), read.state, lists.map((n, i) => workbenchSetlistCount(seenNames[i]))]);
  if (key === shownPresets) return;
  shownPresets = key;
  const row = (index, pinned) => ({
    index, pinned: !!pinned, current: index === at,
    number: String(index).padStart(3, '0'), name: pendingRow(index, names), title: pinned ? 'Pinned' : '',
  });
  // (the pinned ones first, then every preset in order)
  dispatch?.({type: 'preset-list', list: {
    left: $('presetButton').offsetLeft, two: lists.length > 0,
    pinnedRows: top.map(index => row(index, true)),
    rows: names.map((name, index) => row(index, false)),
    setlists: lists.map((name, index) => ({
      index, name: workbenchSetlistName(lists, index), shown: index === shown,
      loaded: index === setlistOf(), count: index === setlistOf() ? null : workbenchSetlistCount(seenNames[index]),
    })),
    shownName: setlistName(shown), shownIndex: shown, readState: read.state,
    wait: read.state === 'ok' ? null : {failed: read.state === 'failed'},
  }});
}
function openPresets() {
  closeMenu(); shownPresets = ''; presetListOpen = true;
  dispatch?.({type: 'preset-list-open', open: true});
  fillPresets();
  syncTool();
}
// A row in the middle of its own list: only the list scrolls (scrollIntoView also scrolled the drawer around it, which
// hid its search box, seen live 2026-11-23)
function centerIn(list, row) {
  if (!list || !row) return;
  const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
  list.scrollTop = Math.max(0, top - (list.clientHeight - row.offsetHeight) / 2);
}
function closePresets(keepLook) {
  presetListOpen = false;
  dispatch?.({type: 'preset-list-open', open: false});
  syncTool();
  // (closed, it no longer looks at another setlist, unless the Presets drawer or view still shows it, or a preset of
  // that setlist is being loaded from it: keepLook)
  if (!keepLook) letLookGo();
}
// ---- a name box of our own (Batch 3): the preset's name in the top bar, a snapshot's in its button -----------------
// Ways in: the pencil beside the name (it shows when the pointer is over it), a double-click, F2 for the preset. Enter
// renames, Esc (or a click elsewhere) keeps the old name; what the Floor would refuse is left out as it is typed
// (workbenchNameTyped: 16 / 10 printable characters). A snapshot's name is the edit buffer's (focus_view
// checked_rename -> target_binding renameSnapshot): one undo step, the unsaved dot shows, Save keeps it, and the
// page shows the new name until HX Edit's own reading has it (or says it could not, after RENAME_WAIT_MS).
// A preset's name (Nick, 2026-11-24: "rename at the next Save"): HX Edit renames a preset only in the copy stored on
// the Floor (its Librarian's "rename preset"), never in the edit buffer. So Enter keeps the new name pending for that
// preset only (pendingName: shown at once with the unsaved dot, nothing sent); the Workbench's Save (its button, Ctrl+S
// in the pane, "Save, then load") runs HX Edit's Save, then asks for the stored copy to be renamed (savePreset ->
// "rename" {what: 'preset', setlist, number, name} -> setlists.js renamePreset) and the script reads it back
// (state.presetRename). Leaving the preset unsaved drops it, as any other unsaved change; Enter with the stored name
// clears it. Without the script's rename (state.presetRenameReady false) the box says so and keeps nothing.
let naming = null, renamed = null, pendingName = null, renameAsked = null;
const RENAME_WAIT_MS = 3000;
const PRESET_RENAME_UNAVAILABLE = 'This copy cannot rename a preset: HX Edit’s Presets list could not be reached. Nothing was kept.';
const pendingHere = () => workbenchPendingHere(pendingName, presetWord());
const presetShownName = () => { const p = pendingHere(); return p ? p.name : String((state && state.preset && state.preset.name) || ''); };
// (a row of the preset lists for the loaded preset: its pending name, marked as not saved)
const pendingRow = (index, names) => lookingAt() === null && pendingHere() && state.preset && index === state.preset.number ? pendingHere().name + ' (not saved)' : names[index];
function startRename(what, index) {
  if (!visible || !state || !state.preset || naming || leaving) return;
  if (what === 'snapshot') { beginSnapshotRename(index); return; }
  if (what === 'preset') { beginPresetRename(); return; }
}
function beginSnapshotRename(index) {
  if (!visible || !state || !state.preset || naming || snapRename || leaving) return;
  const limit = WORKBENCH_NAME_LIMITS.snapshot, before = (state.snapshots || [])[index];
  if (!limit || typeof before !== 'string') return;
  closePresets(); closeMenu();
  snapRename = {index, before, limit, preset: presetWord()};
  dispatch?.({type: 'snapshot-rename', rename: {
    index, value: workbenchNameTyped(before, limit), limit,
  }});
}
function finishSnapshotRename(value, keep) {
  const pending = snapRename;
  if (!pending) return;
  snapRename = null;
  dispatch?.({type: 'snapshot-rename', rename: null});
  if (keep) {
    const name = workbenchNameDone(value, pending.before, pending.limit);
    if (name) {
      renamed = {index: pending.index, name, preset: presetWord(), until: Date.now() + RENAME_WAIT_MS};
      ask('rename', {what: 'snapshot', index: pending.index, name});
      setTimeout(() => { if (state) drawBar(); }, RENAME_WAIT_MS + 100);
      shownPresets = ''; shownDrawer = ''; shownGrid = '';
      render();
    }
  }
  if (state) drawBar();
}
function beginPresetRename() {
  if (!visible || !state || !state.preset || naming || presetRename || leaving) return;
  const limit = WORKBENCH_NAME_LIMITS.preset, before = presetShownName();
  if (!limit || typeof before !== 'string') return;
  closePresets(); closeMenu();
  presetRename = {before, limit, preset: presetWord()};
  dispatch?.({type: 'preset-rename', rename: {
    preset: presetWord(), value: workbenchNameTyped(before, limit), limit,
  }});
}
function finishPresetRename(value, keep) {
  const pending = presetRename;
  if (!pending) return;
  presetRename = null;
  dispatch?.({type: 'preset-rename', rename: null});
  if (keep) {
    const name = workbenchNameDone(value, pending.before, pending.limit);
    if (name && state.presetRenameReady !== true) toast(PRESET_RENAME_UNAVAILABLE);
    else if (name) pendingName = workbenchPendingNamed(presetWord(), name, state.preset.name);
    if (name) { shownPresets = ''; shownDrawer = ''; shownGrid = ''; render(); }
  }
  if (state) drawBar();
}
// The name the page shows for a snapshot: the one just asked for, until HX Edit's reading has it; after
// RENAME_WAIT_MS without it, HX Edit's own name again and a word that it did not take.
function snapshotShown(index, name) {
  if (!renamed) return name;
  if (renamed.preset !== presetWord() || (state.snapshots || [])[renamed.index] === renamed.name) { renamed = null; return name; }
  if (Date.now() > renamed.until) { toast('HX Edit did not rename snapshot ' + (renamed.index + 1) + '. Its name is as it was.'); renamed = null; return name; }
  return renamed.index === index ? renamed.name : name;
}
// ---- leaving a preset with changes that are not saved ---------------------------------------------------------------
// "Changed" is HX Edit's own undo position (state.undoAt) against where it stood when this preset was loaded, or
// when a Save was last asked for here (savedMark). HX Edit keeps that position through a preset load and through a
// Save (seen live 2026-11-23: 1 on 032, still 1 on 033; 2 before a Save and after it), so "above 0" says nothing.
// After HX Edit restarts the position is 0 again: a preset left unsaved on the Floor then counts as unchanged.
// Only the Workbench's own ways to another preset ask (the top bar's list and arrows, the drawer, the grid): a
// footswitch on the Floor and HX Edit's own screen load as they always did.
let savedMark = {key: '', at: null}, leaving = false;
const presetWord = () => state && state.preset ? state.preset.setlist + ':' + state.preset.number : '';
const unsaved = () => !!state && workbenchUnsaved(state.undoAt, presetWord(), savedMark);
const changedHere = () => unsaved() || !!pendingHere();          // (a pending name is an unsaved change too)
// (a Save while a preview plays: the preview is ended first, the Save waits until it has (workbenchPreviewOn,
// workbenchSaveHold); not ended in time: no Save, said so. `then`: what follows the Save ("Save, then load"), only
// once it has been asked for.)
let saveHeld = null;
const previewOn = () => workbenchPreviewOn(state, floorStatus, toneTray);
let saveConfirming = false;
// Saving writes the preset to the Floor's stored copy (flash): the Save button, Ctrl+S and the Presets view's Save
// ask here first. "Save, then load" already asks its own question (loadPreset) and goes to savePreset directly.
function confirmSavePreset() {
  if (saveConfirming || saveHeld || !state || !state.preset) return;
  const key = presetWord(), preset = state.preset;
  saveConfirming = true;
  confirmBox('Save “' + String(preset.name || 'this preset') + '” to the Floor? This writes the preset to the Floor’s stored copy (flash): your edits become the preset’s saved version. Undo in the Workbench does not take a save back.', 'Save to Floor')
    .then(ok => {
      saveConfirming = false;
      if (ok && presetWord() === key) savePreset();
    });
}
function savePreset(then) {
  then = typeof then === 'function' ? then : null;            // (a button's onclick passes its event)
  if (saveHeld || !state || !state.preset) return;
  const on = previewOn();
  if (!on) { saveNow(); if (then) then(); return; }
  if (on === 'session') {
    stickyNote('Not saved. A preview is playing from slot 128 on the Floor; saving now would keep the preview in the preset. End the preview (NAM library or the TONE3000 tray), then Save.');
    return;
  }
  saveHeld = {since: Date.now(), until: Date.now() + WORKBENCH_PREVIEW_END_WAIT_MS, offAt: 0, then, key: presetWord(), on};
  if (on === 'library') ask('levels', {do: 'end'}); else ask('tray', {do: 'end', trial: toneTray.trial});
  toast('Ending the preview first (the block gets its own capture back), then saving\u2026');
}
function holdSave() {
  if (!saveHeld) return;
  const held = saveHeld;
  if (presetWord() !== held.key) {
    saveHeld = null;
    stickyNote('Not saved. Another preset was loaded while the preview was ending.');
    return;
  }
  const step = workbenchSaveHold(held, Date.now(), !!previewOn(), state && state.undoAt, state && state.previewEnded);
  held.offAt = step.offAt;
  if (step.next === 'wait') return;
  saveHeld = null;
  if (step.next === 'give-up') {

    const why = String((held.on === 'library' ? floorStatus && floorStatus.text : toneTray && toneTray.text) || '').trim();
    stickyNote('Not saved. The preview could not be ended, so the preset would have kept the preview in slot 128.' + (why ? ' ' + why : ''));
    drawBar();
    return;
  }
  saveNow();
  if (held.then) held.then();
}
setInterval(holdSave, 250);
function saveNow() {
  if (state && state.preset && typeof state.undoAt === 'number') savedMark = {key: presetWord(), at: state.undoAt};
  ask('save', {confirm: true});
  // A pending name: HX Edit's Save first, then the stored copy renamed (asked before anything a "Save, then load" asks
  // next: its timer is set after this one), and only while that preset is still the loaded one.
  const pending = pendingHere();
  if (pending && state.preset) {
    const ask_ = {key: pending.key, setlist: state.preset.setlist, number: state.preset.number, name: pending.name};
    renameAsked = ask_;
    setTimeout(() => {
      if (presetWord() === ask_.key && renameAsked === ask_) ask('rename', {what: 'preset', setlist: ask_.setlist, number: ask_.number, name: ask_.name});
      else if (renameAsked === ask_) renameAsked = null;
    }, SAVE_WAIT_MS);
  }
  drawBar();
}
const SAVE_WAIT_MS = 2000;                                    // what a Save gets before the next preset is asked for (1.5 s was enough live)
let leaveRequest = null, leaveSeq = 0;
function loadPreset(target) {
  // target: a preset's number in the loaded setlist, 'previous' / 'next' (the top bar's arrows), or {setlist, number}:
  // a preset of another setlist looked at (Batch 3; HX Edit's list loads it)
  if (leaving) return;
  // (a preset of the loaded setlist: HX Edit's list is sent back to that setlist first, should it still show another)
  if (!(target && typeof target === 'object')) settleLook(true);
  else holdLookUntil = Date.now() + HOLD_LOOK_MS;                // (HX Edit's list must still show it when it loads)
  if (!changedHere()) { ask('preset', target); return; }

  const other = !!target && typeof target === 'object', number = other ? target.number : target;
  const names = (other ? namesIn(target.setlist).names : loadedPresets()) || [], three = n => String(n).padStart(3, '0'), now = state.preset;
  const there = Number.isInteger(number) ? three(number) + ' ' + (names[number] || '') + (other ? ' in ' + setlistName(target.setlist) : '') : 'the ' + target + ' preset';
  const done = answer => {
    removeEventListener('keydown', keys, true);
    leaveRequest = null;
    dispatch?.({type: 'ui', patch: {leave: null}});
    leaving = false;
    if (answer === 'drop') ask('preset', target);
    if (answer === 'save') {
      const from = presetWord();
      if (other) holdLookUntil = Date.now() + WORKBENCH_PREVIEW_END_WAIT_MS + SAVE_WAIT_MS + HOLD_LOOK_MS;
      savePreset(() => {
        if (other) holdLookUntil = Date.now() + SAVE_WAIT_MS + HOLD_LOOK_MS;
        toast('Saving, then loading ' + there + '\u2026');
        setTimeout(() => { if (presetWord() === from) ask('preset', target); }, SAVE_WAIT_MS);
      });
    }
  };
  const saveLabel = 'Save, then load ' + (Number.isInteger(number) ? three(number) : 'it');
  const keys = e => {
    if (e.key === 'Escape') { e.stopPropagation(); done(null); }
    else if (e.key === 'Enter') { e.stopPropagation(); done('save'); }
  };
  addEventListener('keydown', keys, true);
  leaving = true;
  leaveRequest = {id: ++leaveSeq, accept: done};
  dispatch?.({type: 'ui', patch: {leave: {
    id: leaveRequest.id, title: three(now.number) + ' ' + (now.name || '') + ' has unsaved changes',
    message: 'You are loading ' + there + '. What you changed in this preset is lost unless you save it to the Floor first.',
    saveLabel, dropTitle: 'Load ' + there + ' and lose what was changed here',
    saveTitle: "HX Edit's Save Preset, then " + there,
  }}});
}
let menuOpen = false;
function openMenu() {
  closePresets();
  menuOpen = true;
  const layouts = [
    ['workbench', 'A rail of tools, a big chain, knobs underneath.', 'Default'],
    ['classicplus', 'HX Edit’s own arrangement in the new look: lists on the left, the model list and sliders below.', ''],
    ['stage', 'Your gear standing on its scene, as Focus Mode shows it, with the controls docked below.', ''],
    ['classic', 'HX Edit exactly as Line 6 made it.', ''],
  ].map(([name, words, tag]) => ({
    name, label: LAYOUT_NAMES[name], words, tag,
    ready: name === 'classic' || WORKBENCH_LAYOUTS[name].built,
    on: name === layout, thumb: layoutThumb(name),
  }));
  dispatch?.({type: 'app-menu', menu: {
    layouts, menuRow: !!options.menuRow, menuBar: !!options.menuBar, realNames: !!options.realNames,
    checkLabel: modeWord('Check Floor slots', 'Check Demo slots'),
  }});
  syncTool();
}
// ---- the layouts (Batch 4): this page arranged three ways (workbench/logic/layout.js) ---------------------------------
// layout: the one shown. Switching is instant: only where things sit and how the chain and the block's controls are
// drawn change; what is open moves where the new layout has a place for it (workbenchSwitch); the preset, the selected
// block, a pending rename, an open name box and the unsaved state are the page's own and stay as they are.
const LAYOUT_NAMES = {workbench: 'Workbench', classicplus: 'Classic+', stage: 'Rig on stage', classic: 'Classic'};
let layout = 'workbench', layoutAsked = null;
function setLayout(name, mine) {
  const next = workbenchLayoutOf(name);
  if (mine) { layoutAsked = {name: next, at: Date.now()}; ask('layout', next); }   // (kept in settings.json for the next launch)
  if (next === layout) return;
  const from = layout;
  layout = next;
  // (the block picker is a dialog of the Workbench and the stage; Classic+ shows the model list in place of it)
  if (picking && picking.block && layout === 'classicplus') picking = false;
  const app = $('app');
  for (const key of Object.keys(LAYOUT_NAMES)) app.classList.toggle('lay-' + key, key === layout);
  shownRail = ''; shownDrawer = ''; shownFrame = ''; shownChain = ''; shownPanel = ''; unmountPresetDrawer(); unmountLibraryDrawer(); $('drawer').replaceChildren();
  // (Classic+'s own Presets list closes as Classic+ is left; one the player opened stays: workbenchSwitchSide, Q4)
  const switched = workbenchSwitchSide(view, from, layout, sideAuto);
  sideAuto = switched.auto;
  commitView(switched.view, true);
}
// ---- Rig on stage (Batch 4): the chain's gear standing on the preset's scene --------------------------------------
// The chain is the Workbench's own (workbenchPaths, drawPath: both paths, lane B, the split and the mixer, the inputs
// and outputs, the "+" places, every drag and drop and its asks), drawn as gear on a common floor line: its sizes
// follow the room the stage has (stageSizes, worked out when the chain is drawn, never per frame), the pictures are
// the large renders Focus Mode shows (the Floor look picture where one was given), loaded once the stage shows.
// The scene is the one Floor look gives the loaded preset: its own, else (Reveal B11) with the pin on, one for the
// preset (presetScene), with it off the selected block's kind's default (Focus Mode's own rule); the high-resolution
// plate where this PC has it. "Scene: X" opens Floor look; the pin beside it switches (options.scenePin, kept in
// settings.json "workbenchScenePin", on by default). Focus Mode is not changed.
const STAGE_BIG = new Set(['amp', 'preamp', 'cab']), STAGE_BIG_GEAR = new Set(['amp', 'preamp', 'amp-cab', 'amp-pedal-cab', 'cab']);
function gearClass(block) {
  // (amps and cabs stand full height, pedals and the rest smaller: the gear's own sizes, roughly)
  const taken = capture(block), big = taken ? STAGE_BIG_GEAR.has(taken.gear) : STAGE_BIG.has(model(block).key);
  return ['gear', big ? 'big' : 'small'];
}
function stageSizes(paths) {
  // Each lane: the gear (H high) on its line, its name under it. H from the board's height and the lanes to show.
  // (a wide window lets the gear grow a little more: up to 1.5 times on a 4K window)
  const board = $('board'), lanes = (paths || []).reduce((n, p) => n + (p.b ? 2 : 1), 0) || 2;
  const room = Math.max(220, board.clientHeight - 64 - 18 * Math.max(0, (paths || []).length - 1));
  const most = 170 * Math.max(1, Math.min(1.5, board.clientWidth / 1500));
  const H = Math.round(Math.max(52, Math.min(most, room / lanes - 44)));
  return {YA: H + 8, YB: 2 * H + 52, TILE_H: H + 30, TILE_TOP: H, TILE_W: Math.round(Math.max(76, H * 1.15)), TAG: 104};
}
// The gear's pictures, best first for the size shown: the large render (or the large picture Floor look gave it) once
// the gear stands taller than the small picture's own 256 px on this screen, else the small one, the other behind it
function stagePictures(block) {
  const given = givenPicture(block), own = pictures(block), urls = given ? catalog.pictures[given].urls : [];
  // (each set by its own small picture's size: a model's is 256 px, a capture's 128 px (nam_capture_icons; its large one
  // is the art pack's 1024 px, catalog.captures.pictures' first): a capture standing over 120 px took its 128 px picture
  // stretched, soft beside the stock gear (S4, 031's EVH 5150III). A capture with no large picture falls back to it.)
  const taken = capture(block), small = taken && taken.icon && !given ? 120 : 240;
  const big = TILE_TOP * (window.devicePixelRatio || 1) > small;
  return big ? urls.concat(own) : urls.slice().reverse().concat(own.slice().reverse());
}
const scenePinned = () => options.scenePin !== false;
// The scene the picked block brings (the pin off): its own in this preset, else the preset's, else its kind's default
// (blockScene: Focus Mode's sceneOf)
function followScene() {
  const now = current();
  if (look) return now && isChain(now) ? blockScene(now).name : defaultSceneOf('default');
  return (now && usableScene(model(now).scene)) || Object.keys((catalog && catalog.scenes) || {})[0] || null;
}
// The pin on keeps the scene that is showing (R2, Nick 2026-11-25: he pinned the octave pedal's own scene and it jumped
// to another): pressed, it freezes the scene shown then, for this preset. A preset that comes up with the pin on: its
// own Floor look scene, else the scene of the block selected as it comes up, then frozen. Not kept across a relaunch
// (the pin's state is): the next launch freezes the preset's scene by the same rule as it comes up.
let frozenScene = null;                                         // {key: the preset, name}
let sceneTrack = null, sceneTimer = null;                       // (workbenchSceneSettled)
const sceneKey = () => { const p = state.preset; return JSON.stringify(p ? [p.setlist, p.number, p.name] : null); };
function stageScene() {
  const mine = look && presetLook(), whole = mine && usableScene(mine.scene);
  if (whole) return whole;
  if (!scenePinned()) return followScene();
  const key = sceneKey();
  if (frozenScene && frozenScene.key === key) return frozenScene.name;
  const name = followScene();
  // (frozen only once the blocks shown are this preset's: the same preset, blocks and selection for a moment; until
  // then, and a moment after the last reading, looked at again: workbenchSceneSettled, Q3)
  const sig = JSON.stringify([(state.blocks || []).map(b => [b.dsp, b.id, b.model, b.slot]), state.selected && [state.selected.dsp, state.selected.id]]);
  const check = workbenchSceneSettled(sceneTrack, key, sig, Date.now());
  sceneTrack = check.track;
  if (check.settled && state.blocks.length && state.selected) { frozenScene = {key, name}; clearTimeout(sceneTimer); }
  else { clearTimeout(sceneTimer); sceneTimer = setTimeout(() => { if (layout === 'stage') { shownChain = ''; publishChain(true); syncStage(); } }, WORKBENCH_SCENE_SETTLE_MS + 50); }
  return name;
}
const stageKey = () => [stageScene(), !!look, scenePinned()];
let shownScene = '';
function syncStage() {
  const on = layout === 'stage' && !!catalog;
  if (!on) {
    if (shownScene !== '') { shownScene = ''; dispatch?.({type: 'stage', stage: null}); }
    return;
  }
  const name = state ? stageScene() : null, sc = name && catalog.scenes[name];
  const picture = sc ? sc.pictures[0] : '', key = picture + '|' + (sc && sc.focus || '');
  if (key === shownScene) return;
  shownScene = key;
  dispatch?.({type: 'stage', stage: {on: true, key, picture, focus: sc && Array.isArray(sc.focus) ? sc.focus : null}});
}
// The chooser's small pictures (the mock-up's own, research/modern-ui/batch4/mock.js)
function layoutThumb(kind) {
  const r = (x, y, w, h, f, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${f}" opacity="${o}"/>`;
  const dots = (y, n, x0, gap, f) => Array.from({length: n}, (_, i) => `<rect x="${x0 + gap * i}" y="${y}" width="7" height="7" rx="1.5" fill="${f}"/>`).join('');
  const rings = (n, x0, y, f, rr) => Array.from({length: n}, (_, i) => `<circle cx="${x0 + 10 * i}" cy="${y}" r="${rr}" fill="none" stroke="${f}" stroke-width="1.2"/>`).join('');
  const body = {
    workbench: r(0, 0, 96, 8, '#1c1f26') + r(0, 8, 9, 50, '#15171c') + dots(14, 7, 14, 11, '#b070e0') + dots(25, 5, 14, 11, '#5a606c') + r(12, 36, 22, 20, '#1c1f26') + rings(5, 44, 47, '#b070e0', 3.2),
    classicplus: r(0, 0, 96, 8, '#1c1f26') + r(2, 10, 26, 46, '#1c1f26') + Array.from({length: 7}, (_, i) => r(4, 14 + 5.6 * i, 22, 2.4, '#5a606c')).join('') + dots(13, 6, 32, 10.5, '#b070e0') + dots(22, 5, 32, 10.5, '#5a606c') + r(30, 33, 14, 23, '#1c1f26') + r(46, 33, 16, 23, '#1c1f26') + Array.from({length: 5}, (_, i) => r(66, 36 + 4.2 * i, 26, 1.8, '#b070e0', .9 - i * .12)).join(''),
    stage: '<defs><linearGradient id="skyth" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2a0f4a"/><stop offset=".55" stop-color="#ff5a36"/><stop offset=".56" stop-color="#1a0a16"/><stop offset="1" stop-color="#050506"/></linearGradient></defs>' + r(0, 0, 96, 58, 'url(#skyth)') + '<circle cx="48" cy="30" r="11" fill="#ffd21e" opacity=".9"/>' + r(0, 32, 96, 26, '#0a0508', .78) + dots(26, 6, 14, 12, '#eceef2') + r(4, 44, 88, 11, '#15171c', .92) + rings(5, 34, 49.5, '#ff8a5c', 2.6),
    classic: r(0, 0, 96, 6, '#e9e9e9') + r(0, 6, 96, 52, '#2b2b2b') + r(2, 9, 24, 47, '#3a3a3a') + Array.from({length: 7}, (_, i) => r(4, 13 + 5.6 * i, 20, 2.4, '#8a8a8a')).join('') + dots(12, 6, 31, 10.5, '#c9c9c9') + dots(21, 5, 31, 10.5, '#8a8a8a') + r(29, 32, 14, 24, '#3a3a3a') + r(45, 32, 16, 24, '#3a3a3a') + Array.from({length: 5}, (_, i) => r(65, 35 + 4.2 * i, 27, 1.8, '#d0d0d0', .9)).join(''),
  }[kind];
  return `<svg class="th" viewBox="0 0 96 58" aria-hidden="true">${body}</svg>`;
}
function closeMenu() { menuOpen = false; dispatch?.({type: 'app-menu', menu: null}); syncTool(); }
// A word that stays on screen until OK (the launcher no longer shows a box of its own for the Workbench's session): a
// Clear that did not happen, what a preview left behind. A newer word replaces it.
function stickyNote(words) {
  const text = String(words || '').trim();
  if (!text) return;
  dispatch?.({type: 'sticky', text});
}
let seenClearNote = 0;
// The Floor did not say which firmware it runs this launch (options.firmwareNotice, workbench.firmware_notice): one line
// until its OK. Not a ".sticky": a docked tool's window need not step aside for it (topMenuOpen).
function toast(words) {
  const text = String(words || '').trim();
  if (text) dispatch?.({type: 'toast', text});
}

// ---- the library rail and its drawers: Captures, IRs ---------------------------------------------------------------
// The rail: Captures and IRs open a drawer beside the chain; the tools still open on HX Edit's own screen (as the
// Unbound menu's). A drawer lists what is on the Floor: the captures (state.captures, by kind) or the plain IRs
// (state.irs). Dragged onto a "+": a NAM block with that capture, or an IR block with that IR (focus_view.checked_add,
// with the slot; one undo step). Onto a NAM block, its capture (checked_capture); onto an IR block, its IR
// (checked_ir). A click puts it on the selected block of that kind only.
const RAIL_ICON = {
  capture: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="4" width="14" height="12" rx="2"/><circle cx="10" cy="10" r="3"/></svg>',
  cloud: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M6 15.5a3.5 3.5 0 0 1-.4-7A4.5 4.5 0 0 1 14.3 8a3.7 3.7 0 0 1-.3 7.5z"/></svg>',
  ir: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10h3l1.5-5 3 11 2.5-8 1.5 4H18"/></svg>',
  floor: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="2" y="6" width="16" height="9" rx="1.5"/><circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/><circle cx="14" cy="12" r="1"/><path d="M5 8.5h6"/></svg>',
  level: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 16V9M10 16V4M15 16v-5"/></svg>',
  library: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 4.5h4v11H3zM8 4.5h4v11H8z"/><path d="M13 5.2l3.7-1 2.6 10.6-3.7 1z"/></svg>',
  presets: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3.5 5h13M3.5 10h13M3.5 15h8"/></svg>',
};
Object.assign(ICON, {
  expand: svg('<path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9"/>'),
  shrink: svg('<path d="M13 7H9V3M9 7l4.5-4.5M3 9h4v4M7 9l-4.5 4.5"/>'),
  x: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  back: svg('<path d="M9.5 3.5 5 8l4.5 4.5"/>'),
});
// The IR block an IR from the drawer makes on an empty place (focus_view.FocusView.IR_BLOCK), and the IR blocks
const IR_BLOCK = 'HD2_ImpulseResponse1024';
const isIr = block => /^HD2_ImpulseResponse\d{3,4}[A-Za-z]*$/.test(block.model || '');
// A plain IR's picture where no block shows it (the Floor slots view): the IR block's own, as the chain draws an IR
// block (the bundled hxedit render set's FX_HX_IR_1024.png small, the own art pack's ir_1024.png large)
const irPictures = () => ((catalog && catalog.models.HD2_ImpulseResponse1024) || {pictures: []}).pictures;
const IR_TINT = [242, 48, 145];
// What differs between the two drawers.
const DRAWERS = {
  captures: {
    title: 'Captures', rail: 'Captures', icon: 'capture', search: 'Search captures', tint: NAM_TINT, tile: 'nam-drop', drag: 'capture-drag',
    hint: modeWord('The captures on the Floor: drag one onto the chain', 'Demo NAM captures: drag one onto the chain'),
    foot: 'Drag a capture onto a "+" to add a NAM block, or onto a NAM block to swap its capture. Click: put it on the selected NAM block. Undo takes it back.',
    empty: modeWord('No captures on the Floor yet. Add some with the NAM library (in the rail).', 'No demo captures are loaded yet.'), none: 'No capture matches.',
    items: () => state.captures || [], model: () => catalog.nam[0], fits: block => isNam(block),
    words: c => [c.name || 'IR slot ' + c.slot, namKind(c)], picture: c => image(captureUrls(c), '', true, true), kinds: true,
    swap: (block, c) => ask('capture', {dsp: block.dsp, id: block.id, slot: c.slot}),
    add: (place, c) => chainAsk('add', {...place, slot: c.slot}),
    select: 'Select a NAM block first, or drag the capture onto the chain.',
  },
  irs: {
    title: 'IRs', rail: 'IRs', icon: 'ir', search: 'Search IRs', tint: IR_TINT, tile: 'ir-drop', drag: 'ir-drag',
    hint: modeWord("The Floor's IRs (without the captures' slots): drag one onto the chain", 'Demo IR slots: drag one onto the chain'),
    foot: 'Drag an IR onto a "+" to add an IR block, or onto an IR block to change its IR. Click: load it into the selected IR block. Undo takes it back.',
    empty: modeWord('No IRs on the Floor besides the captures. Import IRs on HX Edit\'s own screen (its IR list).', 'No demo IR slots are loaded yet.'), none: 'No IR matches.',
    items: () => state.irs || [], model: () => IR_BLOCK, fits: block => isIr(block),
    words: i => [i.name || 'IR ' + i.slot, 'IR'], picture: () => { const s = el('span', 'irwave'); s.innerHTML = RAIL_ICON.ir; return s; }, kinds: false,
    swap: (block, i) => ask('ir', {dsp: block.dsp, id: block.id, slot: i.slot}),
    add: (place, i) => chainAsk('add', {...place, symbol: IR_BLOCK, slot: i.slot}),
    select: 'Select an IR block first, or drag the IR onto the chain.',
  },
};
// ---- the three sizes: a drawer beside the chain, a tool in the lower half, a full view (workbenchView) ---------------
// view: what is open ({drawer, half, full}); the rail, the expand buttons, Close, Back to the chain and Esc change it.
let view = {drawer: '', half: '', full: ''};
let capKind = '', capQuery = '', capQueryText = '', shownDrawer = '', shownRail = '', presetQuery = '', presetQueryText = '';
// Each thing's words. half: the line under its name in the lower half's card; shrink: the full view's button back.
// What Levels is for, in one plain line first (S6; Nick: "this levels, or normalizes, the volume of your presets and
// snapshots"): the head of its panel and its empty state
const LEVELS_WHAT = 'Evens out the volume of your presets and snapshots, so they are all as loud as each other.';
const THINGS = {
  presets: {title: 'Presets', sub: 'The whole setlist on one screen', icon: 'presets', shrink: 'Show as a side list', ready: true},
  look: {title: 'Floor look', sub: "What the Floor's own screen shows behind each block", half: 'Focus screen backgrounds', icon: 'floor',
         hint: 'Click a block in the chain to see its kind here. Pick a kind, then a scene from the strip.', shrink: 'Show under the chain'},
  level: {title: 'Levels', sub: 'Evens out the volume of your presets and snapshots', half: LEVELS_WHAT, icon: 'level',
          hint: 'The amp stays silent while it measures (the Floor plays to USB only). Nothing changes until you Apply.', shrink: 'Show under the chain'},
  library: {title: 'NAM library', sub: modeWord('Every capture you have, on the Floor or only on this PC', 'Offline captures and IRs in demo memory'), icon: 'library'},
  tone: {title: 'TONE3000', sub: modeWord('Find captures and send them to the Floor', 'Offline sample tones; no audio'), icon: 'cloud'},
};
// The tools still shown by their old page (library_card.html in the TONE3000 window), which the launcher places over
// the frame's body (TonePreview.place_over) until each has its own view here.
const OLD_PAGES = new Set();
const levelsIn = v => v.full === 'level' || (!v.full && v.half === 'level');
// Whether the side list showing is the one Classic+ opened by itself (workbenchSwitchSide); the player's own choice
// of list makes it theirs.
let sideAuto = false;
function setView(action, name) {
  const next = workbenchView(view, action, name, layout);
  if (layout === 'classicplus' && next.drawer !== view.drawer) sideAuto = false;
  // (closing Levels stops a scan or an Apply and puts the presets back: asked first)
  if (levelsIn(view) && !levelsIn(next) && levelRunning()) {
    confirmBox((levelRunning() === 'apply' ? 'Levels is applying. ' : 'Levels is busy. ') + 'Closing it stops that and puts the presets back as they were.', 'Close Levels')
      .then(ok => { if (ok) commitView(next); });
    return;
  }
  commitView(next);
}
function commitView(next, relaid) {
  // (relaid: the layout changed: everything is drawn again in its new place, even with the same things open)
  const before = view;
  view = next;
  if (view.drawer !== before.drawer) { capKind = ''; capQuery = ''; capQueryText = ''; presetQuery = ''; presetQueryText = ''; unmountPresetDrawer(); unmountLibraryDrawer(); $('drawer').replaceChildren(); shownDrawer = ''; }   // (each drawer its own search)
  if (!relaid && ['drawer', 'half', 'full'].every(size => view[size] === before[size])) return;
  shownRail = '';
  syncFrames(); drawRail(); drawDrawer();
  // (the chain has less, or more, room; a tool's window follows its frame: reading where it is lays the page out)
  if (catalog && state && !view.full) { publishChain(true); shownPanel = ''; publishInspector(); }   // (the panel too: a load made meanwhile, live check 10:45)
  if (catalog && state && !view.full && layout === 'stage') publishChain(true);   // (the stage's chain: sized to the room its dock left)
  syncStage();
  syncTool(); syncLevels();
  // (Floor look opened, in any layout: Art packs and the chip ask what the Floor has now)
  if ([view.half, view.full].includes('look') && ![before.half, before.full].includes('look')) floorAsk('refresh');
  letLookGo();                                                    // (the Presets drawer or view left: HX Edit's list goes back)
}
// A block picked in the chain: HX Edit selects it (its own click on the chain); Levels in the lower half gives way to
// the block's panel, Floor look stays. A "+" open for a new block ends, as its Cancel would (Nick, 2026-11-25: a
// click on another block did nothing useful until Cancel), in every layout; another "+" moves the add there instead
// (openPlacePicker).
// The block is the picked one here at once (localPick, workbenchPicked): lit in the chain, its panel drawn from its
// model, its controls dimmed until HX Edit's reading brings their values; HX Edit's own selection follows.
let localPick = null, hxSelected = null, hxShown = null, pickTimer = 0;
function pickBlock(block, added) {
  // (added: the block just added, picked once HX Edit has it: its "Adding ..." card stays until it shows; settleAdding)
  if (picking && picking.empty && added && picking.adding) picking.adding.picked = {dsp: block.dsp, id: block.id, until: Date.now() + 2000};
  else if (picking && picking.empty) { picking = false; shownPanel = ''; if (catalog && state) publishChain(true); }
  if (state && state.blocks.some(b => same(b, block)) && !same(state.selected, block)) {
    if (!localPick) hxShown = {selected: state.selected, values: state.values, assign: state.assign};
    localPick = workbenchPick(block, localPick, hxSelected, Date.now());
    state.selected = {dsp: block.dsp, id: block.id}; state.values = {}; state.assign = null;
    // (HX Edit never followed, and no reading came to say so: its own selection again, as it last read it)
    clearTimeout(pickTimer);
    pickTimer = setTimeout(() => {
      if (!localPick || Date.now() <= localPick.until || !state) return;
      localPick = null;
      if (hxShown) Object.assign(state, hxShown);
      shownPanel = ''; render();
    }, WORKBENCH_PICK_HOLD_MS + 100);
  }
  ask('select', {dsp: block.dsp, id: block.id});
  settleAdding();
  if (view.half === 'level' && !view.full) setView('select');
  else if (catalog && state && !view.full) { if (layout === 'stage') { publishInspector(); publishChain(); } else { publishChain(); publishInspector(); } }
  else if (catalog && state && view.full) publishMini();
  markComing();
}
function markComing() {
  // (a block picked here whose values HX Edit has not read yet: its controls wait, dimmed, and take no hand)
  $('insp').classList.toggle('coming', !!localPick);
}
let shownTool = '';
function toolCardData(half) {
  const thing = THINGS[half];
  if (!thing) return null;
  return {half, title: thing.title, line: thing.half, hint: thing.hint, icon: RAIL_ICON[thing.icon] || '',
    canExpand: workbenchSizes(layout)[half].includes('full'), demo: !!HX_BOOT.demo,
    look: half === 'look' && look ? buildLookModel() : null};
}
function dispatchTool(half) {
  const data = half ? toolCardData(half) : null;
  const key = data ? JSON.stringify([data.half, data.canExpand, data.look]) : '';
  if (key === shownTool) return;
  shownTool = key;
  dispatch?.({type: 'ui', patch: {tool: data}});
}
let shownFrame = '';
function dispatchViewHeader(full, sub) {
  if (!full) { dispatch?.({type: 'view-header', header: null}); return; }
  const thing = THINGS[full], more = workbenchSizes(layout)[full].length > 1;
  dispatch?.({type: 'view-header', header: {
    title: thing.title, sub: sub === undefined ? thing.sub : sub, canShrink: more,
    shrinkWords: thing.shrink || '', shrinkIcon: ICON.shrink, backIcon: ICON.back,
  }});
}
function syncFrames() {
  const app = $('app'), places = workbenchPlaces(layout, view), full = places.full, half = places.half;
  app.classList.toggle('full', !!full); app.classList.toggle('half', !!half);
  app.classList.toggle('with-drawer', !!places.drawer);           // (the stage makes room for a glass drawer)
  dispatch?.({type: 'ui', patch: {view: {full, half, drawer: places.drawer, rail: places.rail, sidebar: places.sidebar}}});
  dispatchTool(half);
  const key = JSON.stringify([full, half]);
  if (key === shownFrame) return;
  shownFrame = key;
  if (full !== 'tone') unmountTone();
  if (full !== 'presets') unmountPresetGrid();
  if (full !== 'look' && half !== 'look') unmountLookView();
  if (full !== 'level' && half !== 'level') unmountLevelsView();
  if (full !== 'library') unmountLibraryView();
  if (!full) dispatchViewHeader(null);
  if (full) {
    const thing = THINGS[full];
    dispatchViewHeader(full);
    shownMini = '';
    publishMini();
    if (full === 'presets') { shownGrid = ''; drawPresetGrid(); }
    if (full === 'look') { shownLook = ''; publishLook(); }
    if (full === 'level') { shownLevels = ''; publishLevels(); }
    if (full === 'library') { shownLib = ''; publishLibrary(); }
    if (full === 'tone') { publishTone(); ask('tone', {do: 'status'}); }
  } else if (half) {
    if (half === 'look') { shownLook = ''; publishLook(); }
    if (half === 'level') { shownLevels = ''; publishLevels(); }
  }
}
// The chain as small tiles in a full view's header, path by path: a click goes back to the chain with that block.
let shownMini = '';
function miniRows() {
  // each path's blocks in the order of the chain (lane A and lane B place by place)
  return workbenchPaths(shownBlocks(), catalog, state.topology).map(p => {
    const all = [];
    for (let k = 0; k < 8; k++) for (const lane of [p.a, p.b]) if (lane && lane[k]) all.push(lane[k]);
    return {dsp: p.dsp, blocks: all};
  });
}
const miniKey = rows => JSON.stringify([rows.map(r => r.blocks.map(b => [b.id, b.model, b.slot, b.enabled])), (state.captures || []).map(c => [c.slot, c.icon])]);
// The block a TONE3000 preview plays on, while its view is open (the tray's session: tone_view.js steerPreview).
function toneTarget(always) {
  const t = (always || view.full === 'tone') && toneTray ? toneTray.target : null;
  return t && state ? ownBlock((state.blocks || []).find(b => same(b, t)) || null, t) : null;
}
// A NAM block while it plays a preview from slot 128: named and pictured by its own capture (the session remembers its
// slot, "own"), not "IR slot 128" (live 2026-11-25 20:26:31).
function ownBlock(block, choice) {
  if (!block || block.slot !== 128) return block;
  const c = (toneTray && toneTray.choices || []).find(x => same(x, block)) || choice;
  return c && Number.isInteger(c.own) && c.own !== 128 ? {...block, slot: c.own} : block;
}
function miniModel() {
  const now = current(), aim = toneTarget(), rows = miniRows();
  return rows.map(r => ({dsp: r.dsp, blocks: r.blocks.map(block => ({block, name: title(block), pictures: pictures(block),
    tint: tint(block), enabled: !!block.enabled, on: same(block, now), tgt: same(block, aim)}))}));
}
function publishMini() {
  if (!catalog || !state) return;
  const rows = miniModel();
  const key = JSON.stringify(rows.map(r => r.blocks.map(b => [b.block.id, b.block.model, b.block.slot, b.enabled, b.on, b.tgt])));
  if (key === shownMini) return;
  shownMini = key;
  dispatch?.({type: 'ui', patch: {mini: rows}});
}
// A tool still on its old page: its window is placed over the frame's body (the lower half's or the full view's), in
// the page's own pixels; the launcher closes it again when the frame closes ("toolClose"), and says so when it was
// closed from the window itself ({type: "toolClosed"}).
let toolShown = '', toolAskedAt = 0, toolPlaced = '';
// TONE3000 popped out (its own Pop out): its window plays on by itself and the Workbench is back on the chain. Its frame
// closing does not close it; the rail's TONE3000 button brings it back in (with the tray: the preview playing, Heard
// this session); its own Dock opens the view again around it; closed, it ends its preview as before (toolClosed).
let toolPopped = false;
// Its window coming: the view waits TOOL_WAIT_MS for the session's word that it is up (session "toolOpen", or its tray);
// without it, the view says so in plain words and offers Try again (live 2026-11-25 12:31: "Opening TONE3000..." for
// ever after HX Edit refused the open). A late window still takes the view back.
const TOOL_WAIT_MS = 6000;
let toolWaitTimer = 0, toolUp = false;
function waitForTool() {
  toolUp = false; clearTimeout(toolWaitTimer);
  toolWaitTimer = setTimeout(() => {
    if (toolUp || !toolShown || view.full !== toolShown) return;
    send2page('tone-not-open');
  }, TOOL_WAIT_MS);
}
function toolArrived() { toolUp = true; clearTimeout(toolWaitTimer); const box = $('vbody').querySelector('.t3web .waiting'); if (box) box.replaceChildren('Opening TONE3000\u2026'); }
function send2page(why, said) {
  // (the TONE3000 view's waiting line becomes what happened and a way on; said: what the session said failed, J2)
  const box = $('vbody').querySelector('.t3web .waiting');
  if (!box) return;
  clearTimeout(toolWaitTimer);
  const again = el('button', 'btn', 'Try again');
  again.onclick = () => { const name = toolShown; toolShown = ''; box.replaceChildren('Opening TONE3000\u2026'); if (name) syncTool(); };
  const words = el('div', 'notopen');
  words.append(el('b', '', 'TONE3000 did not open.'),
    el('span', '', said || 'HX Edit had no place to open it. Pick a block in the chain, then try again.'), again);
  box.replaceChildren(words);
  if (!said) ask('toolClose', {why});                             // (nothing left half open; the launcher traces it)
}
// One of the top bar's menus is open (the layout menu, the preset list with its setlists), or one of the page's own
// dialogs or notices (the "has unsaved changes" question, Save, a confirmation, a notice to OK: ".modal", ".sticky"):
// the docked tool's window would cover it (a window cannot go under the page), so it steps aside until it closes (U5,
// V2: live 2026-11-25 the unsaved question opened under docked TONE3000 and could not be answered).
let overlayOpen = false;
const topMenuOpen = () => presetListOpen || menuOpen || overlayOpen;
function frameRect() {
  const body = view.full ? $('vbody').querySelector('.t3web') || $('vbody') : $('toolBody'), r = body.getBoundingClientRect(), k = window.devicePixelRatio || 1;
  return {x: Math.round(r.left * k), y: Math.round(r.top * k), w: Math.round(r.width * k), h: Math.round(r.height * k)};
}
function syncTool() {
  const want = view.full || view.half, name = visible && OLD_PAGES.has(want) ? want : '';
  if (!name) { if (toolShown && !toolPopped) { if (toolShown === 'tone') toneGone(); toolShown = ''; ask('toolClose'); } return; }
  const rect = frameRect(), key = JSON.stringify(rect);
  if (toolShown && toolShown !== name && toolPopped) { toolPopped = false; shownRail = ''; drawRail(); }   // (another tool: the launcher closes the one out)
  if (toolShown !== name) { toolShown = name; toolPlaced = key; toolAskedAt = Date.now(); ask('tool', {name, ...rect}); waitForTool(); }
  else if (toolPopped) { toolPlaced = key; toolPopped = false; shownRail = ''; drawRail(); ask('toolDock', rect); }   // (back in)
  else {
    const hide = topMenuOpen(), place = hide ? {...rect, hide: true} : rect, placed = JSON.stringify(place);
    if (placed !== toolPlaced) { toolPlaced = placed; ask('toolPlace', place); }
  }
}
function toolPresentation(mode) {
  // The window's own Pop out ("floating") or Dock ("embedded"), as the launcher saw it (session "presentation")
  if (!toolShown) return;
  const out = mode === 'floating';
  if (out === toolPopped) return;
  toolPopped = out; shownRail = '';
  if (out && view.full === toolShown) setView('back');              // (Back to the chain; the window stays open)
  else if (!out && view.full !== toolShown) setView('open', toolShown);   // (docked again: its view around it)
  drawRail();
}
// The TONE3000 window is gone (closed from the page or from itself): its tray word with it, so the chain's preview
// banner and PREVIEW tag go too (its clean-up ends the preview).
function toneGone() { toneTray = null; shownTray = ''; if (state && catalog) publishChain(); }
function toolClosed() {
  // The tool's window closed. Just after asking for one (a close and an open crossing): ask again. Else it was closed
  // from the window itself (its Close, Esc): its frame closes too.
  const was = toolShown;
  if (was === 'tone') toneGone();
  toolShown = ''; toolPopped = false; shownRail = ''; drawRail();
  if (Date.now() - toolAskedAt < 2500) { syncTool(); return; }
  if (was) setView('close', was);
}
let toneStatus = null;
function unmountTone() {}
function drawRail() {
  const key = JSON.stringify([view, !!options.level, layout, toolPopped]);
  if (key === shownRail) return;
  shownRail = key;
  const button = (name, words, icon, cls, title) => {
    const on = workbenchRailOn(view, name, layout);
    const out = name === 'tone' && toolPopped;
    return {name, words, icon: RAIL_ICON[icon], cls: [cls, on ? 'on' : '', out ? 'out' : ''].join(' ').trim(),
      title: out ? 'TONE3000 is in its own window. Click to bring it back here, with what you heard.' : title,
      on: !!on};
  };
  if (layout === 'classicplus') {
    // Classic+: the lists as the sidebar's tabs, the tools in a box at its foot (the same buttons, the same views)
    dispatch?.({type: 'rail', rail: {ariaLabel: 'Lists', hidden: false,
      items: [button('presets', 'Presets', 'presets', '', 'The setlist’s presets'),
        button('captures', 'Captures', 'capture', '', DRAWERS.captures.hint),
        button('irs', 'IRs', 'ir', '', DRAWERS.irs.hint)],
      tools: [button('tone', 'TONE3000', 'cloud', 'plain', 'Find captures on TONE3000'),
        button('look', 'Floor look', 'floor', '', 'Floor look: in place of the Edit area'),
        ...(options.level ? [button('level', 'Levels', 'level', '', 'Levels: in place of the Edit area')] : []),
        button('library', 'Library', 'library', '', 'The NAM library: every capture you have')]}});
    return;
  }
  dispatch?.({type: 'rail', rail: {ariaLabel: 'Library', hidden: true, tools: null,
    items: [button('presets', 'Presets', 'presets', '', 'The setlist’s presets, beside the chain'),
      button('captures', 'Captures', 'capture', '', DRAWERS.captures.hint),
      button('irs', 'IRs', 'ir', '', DRAWERS.irs.hint), {sep: true},
      button('tone', 'TONE3000', 'cloud', '', 'Find captures on TONE3000 (the whole work area)'), {sep: true},
      button('look', 'Floor look', 'floor', 'un', 'Floor look: under the chain'),
      ...(options.level ? [button('level', 'Levels', 'level', 'un', 'Levels: under the chain')] : []),
      button('library', 'Library', 'library', 'un', 'The NAM library: every capture you have (the whole work area)')]}});
}
function unmountLibraryDrawer() {}
function drawDrawer() {
  const drawer = workbenchPlaces(layout, view).drawer, kind = DRAWERS[drawer];
  if (drawer === 'presets') { if (catalog && state) drawPresetDrawer(); return; }
  unmountPresetDrawer();
  if (!kind || !catalog || !state) { unmountLibraryDrawer(); return; }
  const all = kind.items().filter(c => c && Number.isInteger(c.slot)).slice().sort((a, b) => a.slot - b.slot);
  const now = current(), inUse = now && kind.fits(now) ? now.slot : null;
  const key = JSON.stringify([drawer, all.map(c => [c.slot, c.name, c.icon, c.gear]), capKind, capQuery, capQueryText, inUse, drawer === 'captures' && lib && lib.problem]);
  if (key === shownDrawer) return;
  shownDrawer = key;
  const groupOf = c => kind.kinds ? namKind(c) : '';
  const groups = kind.kinds ? namKinds().map(k => k.name) : [''];
  const counts = new Map(); for (const c of all) counts.set(groupOf(c), (counts.get(groupOf(c)) || 0) + 1);
  if (capKind && !counts.has(capKind)) capKind = '';
  const shown = all.filter(c => (!capKind || groupOf(c) === capKind) && (!capQuery || String(c.name).toLowerCase().includes(capQuery)));
  const rowData = c => {
    const [name, sub] = kind.words(c);
    return {item: c, name, sub, on: c.slot === inUse, slotText: c.slot === inUse ? 'in use' : 'slot ' + c.slot,
      title: name + ' (IR slot ' + c.slot + ')', pictureUrls: drawer === 'captures' ? captureUrls(c) : []};
  };
  const sections = groups.map(group => {
    const rows = shown.filter(c => groupOf(c) === group);
    return rows.length ? {group: group || '', rows: rows.map(rowData)} : null;
  }).filter(Boolean);
  const said = workbenchLibraryWords(drawer === 'captures' ? lib : null, all.length, shown.length, kind);
  const data = {
    which: drawer, title: kind.title, countText: all.length + modeWord(' on the Floor', ' in the demo'),
    search: kind.search, query: capQueryText, kinds: kind.kinds,
    chips: kind.kinds ? [{group: '', label: 'All', count: all.length, on: !capKind},
      ...groups.filter(g => counts.has(g)).map(g => ({group: g, label: g, count: counts.get(g), on: capKind === g}))] : [],
    rows: sections, trouble: said.trouble || '', empty: said.empty || '', foot: kind.foot,
    canManage: drawer === 'captures', expandIcon: ICON.expand, irIcon: RAIL_ICON.ir,
  };
  dispatch?.({type: 'drawer', drawer: data});
}

// A drawer's expand button: to the thing's full view
function expander(title, onclick) {
  const b = el('button', 'xb'); b.innerHTML = ICON.expand; b.title = title; b.setAttribute('aria-label', title); b.onclick = onclick;
  return b;
}
// The Presets drawer: the loaded setlist's names (state.presets, as the top bar's list); a click loads one the same way.
function unmountPresetDrawer() {}
function drawPresetDrawer() {
  // (Batch 3: a small chooser of the setlists; another setlist's presets shown under a strip, nothing loaded)
  const lists = setlistNames(), shown = shownSetlist(), read = namesIn(shown), names = read.names;
  const at = presetListAt();
  const key = JSON.stringify(['presets', names, at, presetQuery, presetQueryText, state.preset && state.preset.setlist, pins, lists, shown, read.state, state.preset && state.preset.name]);
  if (key === shownDrawer) return;
  const first = true;
  shownDrawer = key;
  const top = pinnedIn(shown, names), query = presetQuery;
  const row = (index, pinned) => {
    const name = names[index], number = String(index).padStart(3, '0');
    if (query && !String(name).toLowerCase().includes(query) && !number.includes(query)) return null;
    return {index, number, name: pendingRow(index, names), current: index === at, blank: isBlank(name),
      pinned: isPinned(index, shown), title: number + ' ' + name + (isPinned(index, shown) ? ' (pinned)' : '')};
  };
  const pinnedRows = top.map(index => row(index, true)).filter(Boolean);
  const rows = names.map((name, index) => row(index, false)).filter(Boolean);
  const stripAt = lookingAt();
  const strip = stripAt === null || !state.preset ? null : {
    lookedAtName: setlistName(stripAt), loadedName: number3(state.preset.number) + ' ' + (state.preset.name || ''),
    loadedSetlistName: setlistName(setlistOf()), backLabel: 'Back to ' + setlistName(setlistOf()), backIndex: setlistOf(),
  };
  const data = {
    headerSide: lists.length ? '' : state.preset && Number.isInteger(state.preset.setlist) ? setlistName(state.preset.setlist) : '',
    canExpand: WORKBENCH_SIZES.presets.includes('full') && THINGS.presets.ready,
    expandIcon: ICON.expand,
    setlists: lists.map((name, index) => ({index, label: workbenchSetlistName(lists, index) + (index === setlistOf() ? '  • loaded' : '')})),
    shownSetlist: shown, shownName: setlistName(shown), setlistExists: !!lists.length,
    query: presetQueryText, rows, pinnedRows, readState: read.state,
    wait: read.state === 'failed',
    emptyText: read.state === 'ok' && !rows.length && !pinnedRows.length
      ? (names.length ? 'No preset matches.' : 'Waiting for the setlist from HX Edit.') : '',
    strip, center: first,
  };
  dispatch?.({type: 'preset-drawer', drawer: data});
}

// ---- Presets: pins, and the whole setlist on one screen ------------------------------------------------------------
// A pin is the editor's own setting (settings.json "presetPins": "setlist:number", workbench.py), never the browser's:
// pinned presets sit at the top of the list under the preset's name and of the Presets drawer.
let pins = [];
const STAR = '<svg viewBox="0 0 16 16" class="star"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>';
const setlistOf = () => state && state.preset && Number.isInteger(state.preset.setlist) ? state.preset.setlist : null;
// (pins are "setlist:number": a setlist looked at shows its own)
const isPinned = (number, setlist = setlistOf()) => setlist !== null && pins.includes(setlist + ':' + number);
const pinnedIn = (setlist, names) => (names || []).map((name, number) => number).filter(number => isPinned(number, setlist));
const pinnedHere = () => pinnedIn(setlistOf(), loadedPresets());
function pin(number, on, setlist = setlistOf()) {
  if (setlist === null) return;
  const key = setlist + ':' + number;
  pins = on ? pins.concat(pins.includes(key) ? [] : [key]) : pins.filter(k => k !== key);   // (shown at once; the editor's answer follows)
  ask('pin', {setlist, number, on});
  shownGrid = ''; shownDrawer = ''; shownPresets = ''; render(); if (presetListOpen) fillPresets();
}
// ---- setlists (Batch 3) ---------------------------------------------------------------------------------------------
// The Floor's setlists by their own names (state.setlists: the names HX Edit's own chooser holds, setlists.js). Looking
// at another setlist loads nothing: HX Edit's list is asked for that setlist's names (ask 'setlist'; state.looking follows
// it: reading, ok with the names, or failed) and the loaded preset stays loaded. A preset clicked there goes through
// loadPreset (so the unsaved-changes prompt applies) as {setlist, number}: HX Edit's list loads it, as a double-click
// in it does. Once nothing looks elsewhere, HX Edit's list is asked back to the loaded preset's setlist (settleLook).
let lookAt = null, backAskedAt = 0;
let loadedNames = {setlist: null, names: null};           // the loaded setlist's names as last read (HX Edit's list may show another)
const seenNames = {};                                     // setlist -> its names as read this session (the counts beside them)
const setlistNames = () => state && state.setlists && Array.isArray(state.setlists.names) ? state.setlists.names : [];
const setlistName = index => workbenchSetlistName(setlistNames(), index);
function loadedPresets() {
  if (Array.isArray(state.presets) && state.presets.length) return state.presets;
  return loadedNames.setlist !== null && loadedNames.setlist === setlistOf() ? loadedNames.names : null;
}
const lookingAt = () => lookAt !== null && lookAt !== setlistOf() ? lookAt : null;
const shownSetlist = () => lookingAt() ?? setlistOf();
function namesIn(setlist) {
  // a setlist's names as far as they are read: {state: 'ok' | 'reading' | 'failed', names}
  if (setlist === setlistOf()) { const names = loadedPresets(); return {state: names ? 'ok' : 'reading', names: names || []}; }
  const looked = state.looking;
  if (looked && looked.setlist === setlist) return {state: looked.state, names: looked.state === 'ok' && Array.isArray(looked.names) ? looked.names : []};
  return {state: 'reading', names: []};
}
function lookAtSetlist(index) {
  if (!state || !Number.isInteger(index) || index < 0 || index >= setlistNames().length) return;
  lookAt = index === setlistOf() ? null : index;
  const looked = state.looking, there = looked && looked.setlist === index && looked.state !== 'failed' && state.setlists.shown === index;
  if (lookAt === null) settleLook(true); else if (!there) ask('setlist', {setlist: index});
  shownPresets = ''; shownDrawer = ''; shownGrid = ''; render();
  if (presetListOpen) fillPresets();
}
let backTries = {word: '', count: 0};
function settleLook(now) {
  // Nothing looks at another setlist any more: HX Edit's list goes back to the loaded preset's (workbenchBackAsk: at
  // once on a way out, now = true; else WORKBENCH_BACK_MS apart, WORKBENCH_BACK_TRIES times). Called on every way out
  // (the list closed, the Presets view or drawer left, "Back to", a load of the loaded setlist), after each render, and
  // by BACK_TIMER every second: an idle HX Edit sends no state message (live check 2026-11-24 09:58).
  if (!state || !state.setlists) return;
  const decided = workbenchBackAsk({looking: lookingAt(), loaded: setlistOf(), shown: state.setlists.shown, now: Date.now(),
                                    askedAt: backAskedAt, tries: backTries, force: now === true});
  backTries = decided.tries;
  if (decided.ask) { backAskedAt = Date.now(); ask('setlist', {setlist: setlistOf()}); }
}
// (the retry that does not wait for a state message)
const BACK_TIMER = setInterval(() => { if (visible && state) { letLookGo(); if (lookAt === null) settleLook(false); } }, 1000);
// Background work (Levels scans, library conversions, optimizer jobs, TONE3000 sign-in) queues its messages in the
// backend. Poll them through the page's normal host; Electron needs no second event channel for that.
const TOOL_POLL = setInterval(() => { if (visible && host) ask('poll'); }, 500);
// (a preset of the setlist looked at is being loaded, or the unsaved prompt is open for one: the look is kept)
let holdLookUntil = 0;
const HOLD_LOOK_MS = 8000;
// Nothing shows another setlist any more (the top bar's list closed, the Presets drawer and view not open): it is let go
// and HX Edit's list asked back at once. True when it was let go.
function letLookGo() {
  if (lookAt === null || presetListOpen || view.full === 'presets' || view.drawer === 'presets') return false;
  if (leaving || Date.now() < holdLookUntil) return false;
  lookAt = null; shownPresets = ''; shownDrawer = ''; shownGrid = '';
  settleLook(true);
  return true;
}
function elsewhereStrip(small) {
  // over another setlist's presets: what is looked at, what is still loaded, and the way back
  const at = lookingAt();
  if (at === null || !state.preset) return null;
  const strip = el('div', 'elsewhere' + (small ? ' small' : '')), words = el('span');
  words.append('You are looking at ', el('b', '', setlistName(at)), '. Still loaded: ', el('b', '', number3(state.preset.number) + ' ' + (state.preset.name || '')),
    ' in ' + setlistName(setlistOf()) + '.' + (small ? '' : ' Nothing changes until you click a preset.'));
  const back = el('button', 'btn sm', 'Back to ' + setlistName(setlistOf())); back.onclick = () => lookAtSetlist(setlistOf());
  strip.append(words, el('span', 'sp'), back);
  return strip;
}
function lookWait(setlist, how) {
  // while another setlist's names are read, or when they could not be
  const box = el('div', 'wait');
  if (how === 'failed') {
    const again = el('button', '', 'Try again'); again.onclick = () => { ask('setlist', {setlist}); };
    box.append('HX Edit did not give ' + setlistName(setlist) + '’s presets. ', again);
  } else box.append('Reading ' + setlistName(setlist) + ' from the Floor…');
  return box;
}
// What a click on a preset of the setlist shown does: the loaded setlist's by its number, another's with its setlist.
const presetTarget = number => lookingAt() === null ? number : {setlist: lookingAt(), number};
const isBlank = name => /^new preset$/i.test(String(name || '').trim());
const number3 = n => String(n).padStart(3, '0');
let gridQuery = '', gridQueryText = '', hideBlank = false, shownGrid = '';
function unmountPresetGrid() {}
function drawPresetGrid() {
  if (view.full !== 'presets' || !catalog || !state) return;
  const lists = setlistNames(), shown = shownSetlist(), read = namesIn(shown), names = read.names, setlist = setlistOf();
  const at = presetListAt(), rows = miniRows(), now = current();
  const key = JSON.stringify([names, at, setlist, pins, gridQuery, hideBlank, state.preset && state.preset.name, unsaved(), state.snapshots, state.snapshot, dsp, miniKey(rows), now && [now.dsp, now.id],
                              lists, shown, read.state]);
  if (key === shownGrid) return;
  shownGrid = key;
  const used = names.filter(n => !isBlank(n)).length;
  dispatchViewHeader('presets', THINGS.presets.sub + (names.length ? ' · ' + used + ' of ' + names.length + ' in use' : ''));
  const cards = [];
  names.forEach((name, number) => {
    const blank = isBlank(name), q = gridQuery;
    if (hideBlank && blank && number !== at) return;
    const hit = !!q && (String(name).toLowerCase().includes(q) || number3(number).includes(q));
    cards.push({
      number, number3: number3(number), name: pendingRow(number, names), blank, on: number === at,
      hit, dim: !!q && !hit, pinned: isPinned(number, shown),
      title: number3(number) + ' ' + name + (number === at ? ' (loaded)' : ': click to load it'),
      pinTitle: isPinned(number, shown) ? 'Pinned: click to unpin' : 'Pin it (it then sits at the top of the preset lists)',
    });
  });
  const banks = [[], []];
  for (const card of cards) banks[Math.floor(card.number / 4) % 2].push(card);
  const tabs = lists.map((name, index) => ({
    index, label: workbenchSetlistName(lists, index), on: index === shown, loaded: index === setlist,
    title: index === setlist ? 'The loaded preset’s setlist' : 'Show ' + workbenchSetlistName(lists, index) + '’s presets (nothing is loaded)',
  }));
  const lookAt = lookingAt(), preset = state.preset;
  const strip = lookAt === null || !preset ? null : {
    lookedAtName: setlistName(lookAt), loadedName: number3(preset.number) + ' ' + (preset.name || ''),
    loadedSetlistName: setlistName(setlistOf()), backLabel: 'Back to ' + setlistName(setlistOf()), backIndex: setlistOf(),
  };
  const grid = {
    listsPresent: !!lists.length, tabs, tabsHidden: !lists.length,
    setname: lists.length || setlist === null ? '' : setlistName(setlist), setnameHidden: !!lists.length,
    mainClass: 'main' + (lists.length ? ' t' : '') + (lists.length && strip ? ' s' : ''),
    query: gridQueryText, hideBlank, countText: read.state === 'reading' ? 'Reading ' + setlistName(shown) + ' from the Floor…' :
      read.state === 'failed' ? 'HX Edit did not give ' + setlistName(shown) + '’s presets' :
      names.length ? used + ' of ' + names.length + ' in use' : 'Waiting for the setlist from HX Edit',
    strip, banks, starIcon: STAR,
  };
  if (preset) {
    grid.preset = {
      number: number3(preset.number), setlistName: setlist === null ? null : setlistName(setlist),
      name: presetShownName() + (pendingHere() ? ' (not saved)' : ''), changed: changedHere(),
      paths: rows.map(r => ({dsp: r.dsp, blocks: r.blocks.map(b => ({
        dsp: b.dsp, id: b.id, title: title(b), tint: tint(b), images: pictures(b), off: !b.enabled,
        on: same(b, now), target: same(b, toneTarget()),
      }))})),
      meters: [0, 1].map(k => {
        const v = dsp && dsp[k], share = v && typeof v.used === 'number' && v.budget ? Math.round(100 * v.used / v.budget) : null;
        return {share, width: Math.min(100, share || 0)};
      }),
      snapshots: (state.snapshots || []).map((name, i) => ({index: i, name: name || 'Snapshot ' + (i + 1), on: i === state.snapshot})),
      pinned: isPinned(preset.number), pinIcon: STAR,
    };
  }
  dispatch?.({type: 'preset-grid', grid});
}

// ---- Floor look: the picked block on its scene, and who the look is for ---------------------------------------------
// It works as Focus Mode's Change look does (Nick, 2026-11-23: the grid of kinds read as confusing next to it): the
// block picked in the chain shown on its scene, then This block | This preset | Defaults with a sentence saying who
// the look is for, Background | Picture, and the scenes by name.
// The same looks as Focus Mode's (focus_view.look_view / look_change; settings.json floorLook.assign for the defaults,
// presetLooks for a preset and its blocks): nothing is changed here, each choice is asked of the launcher, which checks
// it, keeps it and sends the looks back ({type: "look"}). "Save for the Floor" writes the file the Floor's picture
// tool reads (the defaults and the capture pictures). The Floor cannot read a preset's own look yet.
let look = null, lookScope = 'block', lookPart = 'scene', lookKind = 'amp', lookFind = '', lookFollowed = '', shownLook = '';
const sceneThumb = name => { const sc = catalog.scenes[name]; return sc ? (sc.small ? sc.small.picture : sc.pictures[sc.pictures.length - 1]) : ''; };
const sceneName = name => catalog.scenes[name] ? catalog.scenes[name].name : '';
const usableScene = name => name && catalog.scenes[name] ? name : null;
const presetKey = () => setlistOf() !== null && state.preset && Number.isInteger(state.preset.number) ? setlistOf() + ':' + state.preset.number : null;
const presetRef = () => ({setlist: setlistOf(), number: state.preset.number});
const keptLook = () => (look && presetKey() && look.presets[presetKey()]) || null;
// (a look kept under another name was another preset's: this number was written over, or the presets were moved)
const presetLook = () => { const kept = keptLook(); return kept && kept.name === (state.preset.name || '') ? kept : null; };
const lookBlockKey = block => isNam(block) && Number.isInteger(block.slot) ? 'slot:' + block.slot : block.model;
const kindKeyOf = block => isNam(block) ? 'amp' : model(block).key || '';      // (a NAM block is an amp to the Floor)
const lookKinds = () => [...(look ? look.categories : []), ['default', 'Everything else']];
const kindLabel = key => (lookKinds().find(([k]) => k === key) || [key, key])[1];
// The kind a block counts as among the defaults ("default": the kinds without a default of their own)
const kindFor = block => { const key = kindKeyOf(block); return look.categories.some(([k]) => k === key) ? key : 'default'; };
function defaultSceneOf(key) {
  return key === 'default' ? usableScene(look.assign.default) : usableScene(look.assign.category[key]) || usableScene(look.assign.default);
}
const factoryOf = key => key === 'default' ? look.factory.default : look.factory.category[key];
// This preset's blocks of a kind
const blocksOfKind = key => state.blocks.filter(b => isChain(b) && kindFor(b) === key);
// A block's scene in this preset: its own, else the preset's, else the default for its kind (Focus Mode's sceneOf)
function blockScene(block) {
  const mine = presetLook(), whole = mine && usableScene(mine.scene), own = usableScene(mine && (mine.blocks[lookBlockKey(block)] || {}).scene);
  const under = whole || defaultSceneOf(kindKeyOf(block));
  return own && own !== under ? {name: own, from: 'own'} : {name: under, from: whole ? 'preset' : 'default'};
}
// A block's own look in this preset ({scene, picture}); a picture given to it there; the picture it has by itself
const ownLook = block => { const mine = presetLook(); return (mine && mine.blocks[lookBlockKey(block)]) || {}; };
const givenPicture = block => { const id = ownLook(block).picture; return id && catalog.pictures && catalog.pictures[id] ? id : null; };
function ownPictureId(block) {
  const taken = capture(block);
  return taken && taken.icon ? 'capture:' + taken.icon : model(block).picture || null;
}
const lookPictures = block => { const given = givenPicture(block); return given ? catalog.pictures[given].urls.concat(pictures(block)) : pictures(block); };
const lookBlock = () => { const now = current(); return now && isChain(now) ? now : null; };
// A picture for a kind: its block picked in the chain, else one of its blocks in this preset, else a model of that kind
function kindPicture(key) {
  const now = lookBlock(), mine = now && kindFor(now) === key ? now : blocksOfKind(key)[0];
  if (mine) return {urls: lookPictures(mine), name: title(mine)};
  const label = kindLabel(key), found = Object.values(catalog.pictures || {}).find(p => p.group === label);
  return found ? {urls: found.urls, name: label} : {urls: [], name: label};
}
function followBlock() {
  // Floor look follows the block picked in the chain: the block itself, and its kind among the defaults
  const now = current(), at = now ? now.dsp + ':' + now.id + ':' + now.model : '';
  if (at === lookFollowed) return;
  lookFollowed = at;
  lookPart = 'scene'; lookFind = '';
  if (now && isChain(now) && look) lookKind = kindFor(now);
}
// The scenes by name; marked: the one these blocks would have anyway; none: a first cell for "no scene of its own"
function sceneGrid(now, pick, {marked = null, mark = 'Default', none = null} = {}) {
  const grid = el('div', 'flgrid');
  if (none) { const off = el('button', 'none' + (now ? '' : ' on')); off.append(el('span', '', none)); off.onclick = () => pick(null); grid.append(off); }
  for (const name of Object.keys(catalog.scenes)) {
    const b = el('button', name === now ? 'on' : '');
    b.style.backgroundImage = `url("${sceneThumb(name)}")`;
    b.append(el('span', '', sceneName(name)));
    if (name === marked) { b.append(el('em', '', mark)); b.title = sceneName(name) + ' (' + mark.toLowerCase() + ')'; } else b.title = sceneName(name);
    b.onclick = () => pick(name);
    grid.append(b);
  }
  return grid;
}
// The block on its scene, as the Floor's Focus View and Focus Mode show it
function sceneGridData(now, scope, extra = {}) {
  const cells = [];
  if (extra.none) cells.push({name: null, label: extra.none, current: !now, marked: false, mark: '', title: '', thumb: ''});
  for (const name of Object.keys(catalog.scenes)) {
    const marked = name === extra.marked;
    cells.push({name, label: sceneName(name), current: name === now, marked,
      mark: marked ? (extra.mark || 'Default') : '',
      title: marked ? sceneName(name) + ' (' + (extra.mark || 'Default').toLowerCase() + ')' : sceneName(name),
      thumb: sceneThumb(name)});
  }
  return {type: 'scenes', scope, category: extra.category === undefined ? null : extra.category,
    key: extra.key || null, none: extra.none || null, now, marked: extra.marked || null, mark: extra.mark || 'Default', cells};
}
function buildLookModel() {
  const block = lookBlock(), mine = presetLook(), whole = mine && usableScene(mine.scene), scope = lookScope;
  const say = [], topActions = [], foot = {text: ''};
  let what = null, grid = null, adoptName = '', moved = 0, types = null;
  const presetWords = () => number3(state.preset.number) + ' ' + (state.preset.name || '');
  if (scope === 'defaults') {
    const label = kindLabel(lookKind), now = defaultSceneOf(lookKind), starting = factoryOf(lookKind);
    say.push({b: lookKind === 'default' ? 'Every other kind of block' : 'Every ' + label + ' block'},
      {t: ', in every preset, unless a preset or a block has a look of its own. These are what the Floor shows.'});
    types = lookKinds().map(([key, words]) => {
      const changed = !!usableScene(factoryOf(key)) && defaultSceneOf(key) !== factoryOf(key);
      if (changed) moved++;
      return {key, label: words, on: key === lookKind, changed, title: changed ? 'Changed from ' + sceneName(factoryOf(key)) : ''};
    });
    what = {type: 'kinds', items: types};
    grid = sceneGridData(now, 'default', {category: lookKind, marked: usableScene(starting)});
    topActions.push({label: modeWord('Save for the Floor', 'Keep in demo session'), primary: true, op: {kind: 'saveLook'},
      title: 'Writes the file the Floor’s picture tool reads: the default backgrounds and the capture pictures'});
    foot.text = 'Save for the Floor writes these to a file. The Floor takes them when HX Edit closes; Art packs says what it has.';
    if (moved) foot.action = {label: 'Put every default back', op: {kind: 'resetDefaults'}};
  } else if (!presetKey()) {
    say.push({t: 'HX Edit has not said which preset this is yet.'});
  } else if (scope === 'preset') {
    const kept = keptLook(), cur = presetLook(), selected = cur && usableScene(cur.scene);
    say.push({b: presetWords()}, {t: '. Every block in this preset that has no look of its own.'});
    if (kept && !cur) adoptName = kept.name;
    what = {type: 'preset', whole: !!selected, background: selected ? sceneThumb(selected) : '', label: selected ? sceneName(selected) : 'By kind of block'};
    grid = sceneGridData(selected, 'preset', {none: 'By kind of block'});
    if (cur) topActions.push({label: 'Put this preset back on the defaults', op: {kind: 'clearPreset'}});
    foot.text = 'Focus Mode shows this at once. The Floor takes this preset’s background when HX Edit closes.';
  } else if (!block) {
    say.push({t: 'Click a block in the chain to change its look.'});
  } else {
    const m = model(block), from = blockScene(block), given = givenPicture(block), shownId = given || ownPictureId(block);
    say.push({b: title(block)}, {t: ' in ' + presetWords() + '. Only this block, only in this preset. Everything else keeps its look.'});
    what = {type: 'parts', items: [
      {id: 'scene', words: 'Background', now: sceneName(from.name), changed: from.from === 'own', background: sceneThumb(from.name)},
      {id: 'picture', words: 'Picture', now: given ? catalog.pictures[given].name : title(block), changed: !!given, urls: lookPictures(block)},
    ]};
    if (lookPart === 'scene') {
      grid = sceneGridData(from.name, 'block', {key: lookBlockKey(block), marked: whole || defaultSceneOf(kindKeyOf(block)),
        mark: whole ? 'Preset' : 'Default'});
      if (from.from === 'own') topActions.push({label: whole ? 'Use the preset’s' : 'Use the default',
        op: {kind: 'scene', scope: 'block', name: null, key: lookBlockKey(block)}});
    } else {
      const query = lookFind.trim().toLowerCase(), group = isNam(block) ? 'NAM' : m.category;
      const all = Object.entries(catalog.pictures || {}).filter(([, p]) => !query || p.name.toLowerCase().includes(query));
      const list = (query ? all : all.filter(([id, p]) => p.group === group || id === shownId)).slice(0, 80);
      grid = {type: 'pictures', query: lookFind, empty: !list.length,
        cells: list.map(([id, p]) => ({id, name: p.name, urls: p.urls, on: id === shownId}))};
      if (given) topActions.push({label: 'Use its own', op: {kind: 'picture', id: null}});
    }
    foot.text = 'Focus Mode shows this at once. The Floor can’t show one block’s own look yet: it shows the preset’s or the default.';
  }
  const byKind = scope === 'defaults', fits = block && (!byKind || kindFor(block) === lookKind);
  const scene = byKind ? defaultSceneOf(lookKind) : block ? blockScene(block).name : (mine && usableScene(mine.scene)) || defaultSceneOf('default');
  const pic = fits ? {urls: lookPictures(block), name: title(block)} : byKind ? kindPicture(lookKind) : {urls: [], name: ''};
  const sc = catalog.scenes[scene];
  const captures = (state.captures || []).filter(c => c.icon);
  return {
    scope, part: lookPart, say, what, grid, topActions, foot, adoptName, scopes: ['block', 'preset', 'defaults', 'packs'],
    floor: floorSnapshot, packsDot: tabDot(floorSnapshot),
    stage: {background: sc ? 'url("' + sc.pictures[sc.pictures.length - 1] + '")' : '', pictureUrls: pic.urls,
      title: pic.name || 'No block picked', sub: fits ? kindLabel(kindFor(block)) : byKind ? sceneName(scene) : ''},
    capturePictures: {count: captures.length, items: captures.slice(0, 10).map(c => ({slot: c.slot, name: c.name, urls: captureUrls(c)}))},
  };
}
function unmountLookView() {}
function publishLook() {
  const full = view.full === 'look', half = !view.full && view.half === 'look';
  if ((!full && !half) || !catalog || !state) return;
  const body = full ? $('vbody') : $('toolBody');
  if (!look) {
    dispatch?.({type: 'ui', patch: {lookView: null}});
    dispatchTool(half ? 'look' : '');
    return;
  }
  followBlock();
  const now = current();
  const key = JSON.stringify([full, half, lookScope, lookPart, lookKind, lookFind, look, presetKey(), state.preset && state.preset.name,
    state.blocks.map(b => [b.dsp, b.id, b.model, b.slot]), now && [now.dsp, now.id], (state.captures || []).map(c => [c.slot, c.icon])]);
  if (key === shownLook) return;
  shownLook = key;
  dispatch?.({type: 'ui', patch: {lookView: buildLookModel()}});
  if (half) dispatchTool('look');
}

// ---- a question before something is done --------------------------------------------------------------------------
// (resolves true, the typed text with withInput, or false)
function confirmBox(words, ok, withInput) {
  if (typeof confirm === 'function') return confirm(words, ok, withInput);
  return Promise.resolve(false);
}

// ---- Levels: bring presets and snapshots to one loudness ------------------------------------------------------------
// The library page's own Level tool (nam_level_flow.LevelFlow, the same HX Edit commands and checks), run in a session
// without a window (TonePreview.WorkbenchSession): the page asks "levels" {do: open | close | one of its commands},
// and the session's status comes back ({type: "session"}: its Level view and message). The safety is LevelFlow's: the
// Floor plays to USB only while it measures, nothing changes until Apply, Cancel or closing puts the presets back.
// The target, the metric and the offsets are kept in settings.json (workbench.prefs), never in the page.
let levelSession = '', levelAskedAt = 0, leveling = null, levelText = '', levelBusy = false;
let levelPrefs = {metric: 'lufs', target: 'middle', custom: null, snapshots: 'all', signal: '', offsets: {}};
let levelScope = 'current', levelFrom = null, levelTo = null, shownLevels = '';
const levelSkipped = new Set();
const wantsLevels = () => levelsIn(view);
// The session serves Levels or the NAM library (its Floor actions), whichever is open: the same one changes page.
let sessionPage = '', floorStatus = null, statusOwner = null;   // (statusOwner: whose view the status text is, workbenchStatusOwner)
const sessionWanted = () => levelsIn(view) ? 'level' : view.full === 'library' ? 'library' : '';
function syncLevels() {
  // (opened only while the Workbench is shown; it stays open while it is hidden, so a scan goes on)
  const want = sessionWanted();
  if (want && visible && (!levelSession || want !== sessionPage)) {
    if (!levelSession) { levelSession = 'asking'; levelAskedAt = Date.now(); }
    sessionPage = want; ask('levels', {do: 'open', page: want});
    if (want === 'library') { shownLib = ''; publishLibrary(); }           // ("Connecting to HX Edit…" until it answers)
  } else if (!want && levelSession) { levelSession = ''; sessionPage = ''; leveling = null; levelText = ''; floorStatus = null; statusOwner = null; ask('levels', {do: 'close'}); }
}
function levelSessionMessage(kind, data) {
  if (kind === 'status') {
    if (!levelSession) return;                                // (a late word from a session already closed)
    // (the session's page as it says it, else the one the page asked for: its text shows only in that view)
    statusOwner = workbenchStatusOwner(statusOwner, data.text, typeof data.levelPage === 'boolean' ? (data.levelPage ? 'level' : 'library') : sessionPage);
    levelSession = 'open'; leveling = data.level || leveling; levelText = workbenchStatusFor(statusOwner, 'level'); levelBusy = !!data.busy;
    floorStatus = {...data, text: workbenchStatusFor(statusOwner, 'library')};
    shownLevels = ''; publishLevels(); shownLib = ''; publishLibrary();
  } else if (kind === 'closed') {
    const was = levelSession;
    levelSession = ''; leveling = null; floorStatus = null; sessionPage = ''; statusOwner = null;
    if (view.full === 'library') {
      // (the library works without it; its Floor actions say so)
      if (was === 'asking' && Date.now() - levelAskedAt < 4000) { syncLevels(); return; }
      shownLib = ''; publishLibrary(); return;
    }
    if (!wantsLevels()) return;
    // (a close and an open crossing: ask again; else the session ended on its own: its frame closes, saying why)
    if (was === 'asking' && Date.now() - levelAskedAt < 4000) { syncLevels(); return; }
    if (levelText) toast('Levels closed: ' + levelText);
    setView('close', 'level');
  }
}
function saveLevelPrefs(change) {
  levelPrefs = {...levelPrefs, ...change};
  ask('prefs', {levels: levelPrefs});
  shownLevels = ''; publishLevels();
}
const levelChoice = () => ({...levelPrefs, skipped: [...levelSkipped]});
const levelRunning = () => (leveling && leveling.running) || null;
const levelUnit = () => levelPrefs.metric === 'peak' ? 'dBFS' : 'LUFS';
const signed1 = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
// The test signal: a recorded guitar, or NAM's input file when it is on this PC
function levelSignal() {
  const guitars = (leveling && leveling.guitars) || [], nam = !!(leveling && leveling.nam), choice = levelPrefs.signal;
  if (choice === 'nam' && nam) return 'nam';
  if (guitars.some(g => g.id === choice)) return choice;
  return (leveling && leveling.lastGuitar) || (guitars.length ? guitars[guitars.length - 1].id : nam ? 'nam' : '');
}
const levelReady = () => levelSignal() === 'nam' ? !!(leveling && leveling.nam) : ((leveling && leveling.guitars) || []).some(g => g.id === levelSignal());
const PER_SNAPSHOT = [7, 12], PER_PRESET = 4;
function levelMinutes(seconds) {
  if (seconds < 55) return Math.max(5, Math.round(seconds / 5) * 5) + ' s';
  const halves = Math.max(2, Math.round(seconds / 30)), whole = Math.floor(halves / 2);
  if (seconds > 600) return Math.round(seconds / 60) + ' min';
  return (whole ? whole : '') + (halves % 2 ? '½' : '') + ' min';
}
function levelEstimate(presets) {
  const count = levelPrefs.snapshots === 'all' ? 8 : Number(levelPrefs.snapshots);
  const a = levelMinutes(presets * (PER_PRESET + count * PER_SNAPSHOT[0])), b = levelMinutes(presets * (PER_PRESET + count * PER_SNAPSHOT[1]));
  return 'About ' + (a === b ? a : a.endsWith(' min') && b.endsWith(' min') ? a.replace(' min', '') + ' to ' + b : a + ' to ' + b);
}
function levelPresets() {
  // [] = the current preset; a range: each number from..to
  if (levelScope !== 'range' || !view.full) return [];
  let from = Number(levelFrom), to = Number(levelTo);
  if (!Number.isInteger(from) || !Number.isInteger(to)) return [];
  from = Math.max(0, Math.min(127, from)); to = Math.max(0, Math.min(127, to));
  if (to < from) [from, to] = [to, from];
  return Array.from({length: to - from + 1}, (_, i) => from + i);
}
async function levelScan() {
  const presets = levelPresets(), now = leveling && leveling.current && leveling.current.preset ? leveling.current.preset.preset : null;
  if (presets.some(n => n !== now) && !await confirmBox('Scan ' + presets.length + (presets.length === 1 ? ' preset' : ' presets') + ' (' + number3(presets[0]) + ' to ' +
      number3(presets[presets.length - 1]) + ')? Each one is loaded on the Floor in turn, so unsaved changes to the current preset are lost. ' +
      levelEstimate(presets.length) + '. Nothing is changed or saved.', 'Scan')) return;
  levelSkipped.clear();
  ask('levels', {do: 'levelScan', arg: JSON.stringify({presets, snapshots: levelPrefs.snapshots === 'all' ? 'all' : Number(levelPrefs.snapshots), signal: levelSignal() || null})});
}
async function levelApply() {
  const plan = workbenchLevelPlan((leveling && leveling.rows) || [], levelChoice()), changes = workbenchLevelChanges(plan);
  const presets = Object.keys(changes).map(Number), now = leveling && leveling.current && leveling.current.preset ? leveling.current.preset.preset : null;
  if (!presets.length) return;
  if (presets.some(n => n !== now) && !await confirmBox('Change the output Level of ' + presets.length + (presets.length === 1 ? ' preset' : ' presets') + ' (' +
      presets.map(number3).join(', ') + ') and save each one on the Floor? The old levels are kept, so Undo can put them back.', 'Apply and save')) return;
  const target = workbenchLevelTarget((leveling && leveling.rows) || [], levelChoice());
  ask('levels', {do: 'levelApply', arg: JSON.stringify({changes, target: {value: target.value, metric: levelPrefs.metric}})});
}
async function levelUndo() {
  const undo = leveling && leveling.undo;
  if (!undo) return;
  if (undo.saved && !await confirmBox('Put the old output levels back on ' + undo.presets.map(number3).join(', ') + ' and save those presets again?', 'Undo')) return;
  ask('levels', {do: 'levelUndo'});
}
async function levelRecord(name) {
  const typed = await confirmBox('Plug your guitar into the Floor’s guitar input and name it (optional), like “Strat · neck”. After a 3-2-1 countdown, play for ' +
    '10 seconds the way you usually do: some chords and some single notes. Nobody hears it. Two seconds of it become the test signal, kept on this PC only. ' +
    'A name you already have is recorded again.', 'Record', name || '');
  if (typed === false) return;
  saveLevelPrefs({signal: ''});                                 // (the new recording becomes the one used)
  ask('levels', {do: 'levelGuitar', arg: typed.slice(0, 40)});
}
function setOffset(row, value) {
  value = Math.max(-12, Math.min(12, Math.round(value * 10) / 10));
  const offsets = {...levelPrefs.offsets};
  if (value) offsets[row.key] = {dB: value, when: new Date().toISOString()}; else delete offsets[row.key];
  saveLevelPrefs({offsets});
}
// One row of the chart: where the sound is now (a dot), the target for it (a ring), and the move between
function levelChartRow(row, scale, full, running) {
  const k = row.held ? 'held' : row.change ? (row.change > 0 ? 'up' : 'dn') : 'same';
  const line = el('div', 'lrow ' + k + (levelSkipped.has(row.preset) ? ' off' : ''));
  const numbers = row.snapshots || [row.snapshot], label = el('span');
  if (numbers.length === 1) label.append(row.snapName || 'Snapshot ' + row.snapshot);
  else {
    const run = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
    label.append('Snapshots ' + (run ? numbers[0] + '–' + numbers[numbers.length - 1] : numbers.join(', ')), el('small', '', ' · sound alike'));
  }
  if (row.varies) { label.append(el('small', '', ' · varies ±' + row.varies.toFixed(1))); label.title = 'Its loudness moves on its own: measured several times, the middle reading counts.'; }
  const track = el('div', 'tr');
  for (const at of [0, 25, 50, 75, 100]) { const g = el('i', 'gl'); g.style.left = at + '%'; track.append(g); }
  if (scale.target != null) { const t = el('i', 'tl'); t.style.left = scale.x(scale.target) + '%'; track.append(t); }
  if (Number.isFinite(row.now) && row.after != null) {
    if (row.change) { const bar = el('i', 'bar3'), a = Math.min(row.now, row.after), b = Math.max(row.now, row.after); bar.style.left = scale.x(a) + '%'; bar.style.width = (scale.x(b) - scale.x(a)) + '%'; track.append(bar); }
    const d0 = el('i', 'd0'); d0.style.left = scale.x(row.now) + '%'; track.append(d0);
    if (row.change) { const d1 = el('i', 'd1'); d1.style.left = scale.x(row.after) + '%'; track.append(d1); }
    track.title = 'Now ' + row.now.toFixed(1) + ' ' + levelUnit() + ', target ' + row.after.toFixed(1);
  }
  const measured = el('span', 'm num', Number.isFinite(row.now) ? row.now.toFixed(1) : '—');
  const change = el('span', 'ch num');
  if (row.held) { change.textContent = row.held; change.title = row.held; }
  else if (!row.change) change.textContent = 'on target';
  else {
    change.textContent = signed1(row.change) + ' dB';
    if (Number.isFinite(row.level)) change.append(el('small', '', ' → ' + signed1(row.output)));
    change.title = "The output block's Level in HX Edit: " + (Number.isFinite(row.level) ? signed1(row.level) + ' → ' + signed1(row.output) + ' dB' : signed1(row.change) + ' dB');
  }
  line.append(label, track, measured, change);
  if (full) {
    // Offset: keep this one louder or quieter than the target on purpose (a lead: +3), remembered for the next scans
    const current = row.offset, step = el('span', 'stepper' + (current ? ' set' : '')), lower = el('button', '', '−'), higher = el('button', '', '+'), field = el('input');
    step.title = 'Offset: louder or quieter than the target on purpose (a lead: +3). Remembered for the next scans of this preset; Undo does not change it.';
    field.value = current ? signed1(current).replace('.0', '') : ''; field.placeholder = '0'; field.maxLength = 5; field.setAttribute('aria-label', 'Offset in dB');
    lower.onclick = () => setOffset(row, current - 0.5); higher.onclick = () => setOffset(row, current + 0.5);
    field.onchange = () => { const v = parseFloat(field.value.replace(',', '.').replace('−', '-')); setOffset(row, Number.isFinite(v) ? v : 0); };
    lower.disabled = higher.disabled = field.disabled = !!running || !Number.isFinite(row.now);
    step.append(lower, field, higher);
    const holder = el('span'); holder.append(step); line.append(holder);
  }
  return line;
}
function levelRowModel(row, scale, full, running) {
  const kind = row.held ? 'held' : row.change ? (row.change > 0 ? 'up' : 'dn') : 'same';
  const numbers = row.snapshots || [row.snapshot];
  let labelMain, labelSmall = '', labelTitle = '';
  if (numbers.length === 1) labelMain = row.snapName || 'Snapshot ' + row.snapshot;
  else {
    const run = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1);
    labelMain = 'Snapshots ' + (run ? numbers[0] + '–' + numbers[numbers.length - 1] : numbers.join(', '));
    labelSmall = ' · sound alike';
  }
  if (row.varies) { labelSmall += ' · varies ±' + row.varies.toFixed(1); labelTitle = 'Its loudness moves on its own: measured several times, the middle reading counts.'; }
  let changeText, changeTitle = '', changeSmall = '';
  if (row.held) { changeText = row.held; changeTitle = row.held; }
  else if (!row.change) changeText = 'on target';
  else {
    changeText = signed1(row.change) + ' dB';
    if (Number.isFinite(row.level)) changeSmall = ' → ' + signed1(row.output);
    changeTitle = "The output block's Level in HX Edit: " + (Number.isFinite(row.level) ? signed1(row.level) + ' → ' + signed1(row.output) + ' dB' : signed1(row.change) + ' dB');
  }
  return {
    key: row.key, kind, off: levelSkipped.has(row.preset), labelMain, labelSmall, labelTitle,
    bar: row.change && Number.isFinite(row.now) && row.after != null
      ? {left: scale.x(Math.min(row.now, row.after)), width: scale.x(Math.max(row.now, row.after)) - scale.x(Math.min(row.now, row.after))} : null,
    nowLeft: Number.isFinite(row.now) ? scale.x(row.now) : null,
    afterLeft: row.change && row.after != null ? scale.x(row.after) : null,
    trackTitle: Number.isFinite(row.now) && row.after != null ? 'Now ' + row.now.toFixed(1) + ' ' + levelUnit() + ', target ' + row.after.toFixed(1) : '',
    measured: Number.isFinite(row.now) ? row.now.toFixed(1) : '—', changeText, changeSmall, changeTitle,
    offset: row.offset, offsetText: row.offset ? signed1(row.offset).replace('.0', '') : '',
    offsetDisabled: !!running || !Number.isFinite(row.now),
  };
}
function buildLevelsModel(full) {
  if (!leveling) return {waiting: levelText || 'Opening Levels…', full};
  const rows = leveling.rows || [], running = levelRunning();
  const choice = levelChoice(), plan = workbenchLevelPlan(rows, choice), target = workbenchLevelTarget(rows, choice);
  const current = leveling.current && leveling.current.preset;
  if (levelFrom === null && current) levelFrom = levelTo = current.preset;
  const presetsScanned = [...new Set(rows.map(r => r.preset))];
  const options = [['middle', 'The middle of the scan'], ...presetsScanned.map(n => ['preset:' + n, 'As loud as ' + number3(n) + ' ' + ((rows.find(r => r.preset === n) || {}).name || '')]), ['custom', 'My own level']];
  const center = target.value != null ? target.value : (() => {
    const values = rows.map(r => r[levelPrefs.metric]).filter(Number.isFinite);
    return values.length ? values.reduce((a, b) => a + b) / values.length : -14;
  })();
  const lo = Math.floor(center - 10), hi = lo + 16;
  const scale = {target: target.value, x: v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100))};
  const ticks = [lo, lo + 4, lo + 8, lo + 12, hi].map(v => ({text: String(v), left: scale.x(v)}));
  if (target.value != null) ticks.push({text: 'Target ' + target.value.toFixed(1) + ' ' + levelUnit(), left: scale.x(target.value), target: true});
  const groups = [...new Set(plan.map(r => r.preset))].map(number => {
    const mine = plan.filter(r => r.preset === number), last = (leveling.leveled || {})[[mine[0].setlist ?? '', number, mine[0].name || ''].join(':')];
    const left = (leveling.skipped || {})[number] || [];
    return {
      number, numText: number3(number), name: mine[0].name || '', current: current && current.preset === number,
      skipped: levelSkipped.has(number), snapshotCount: mine.reduce((n, r) => n + (r.snapshots || [r.snapshot]).length, 0),
      lastLeveledText: last ? 'last leveled ' + new Date(last.when).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) + (last.with ? ' with ' + last.with : '') : '',
      canSkip: presetsScanned.length > 1, skipLabel: levelSkipped.has(number) ? 'Include' : 'Skip',
      notScanned: left.length ? 'Not scanned: snapshot' + (left.length === 1 ? ' ' : 's ') + left.join(', ') + '. Choose All in use to include ' + (left.length === 1 ? 'it' : 'them') + '.' : '',
      rows: mine.map(row => levelRowModel(row, scale, full, running)),
    };
  });
  const guitars = leveling.guitars || [], signal = levelSignal(), guitar = guitars.find(g => g.id === signal);
  const chosen = plan.filter(r => r.use), chosenPresets = new Set(chosen.map(r => r.preset));
  const lastUndo = leveling.undo;
  const count = Math.max(1, levelPresets().length);
  return {
    full, waiting: null, message: levelText, ready: levelReady(), running,
    targetOptions: options.map(([value, label]) => ({value, label})),
    targetValue: options.some(([value]) => value === levelPrefs.target) ? levelPrefs.target : 'middle',
    custom: levelPrefs.custom == null ? '' : String(levelPrefs.custom), customVisible: levelPrefs.target === 'custom',
    metric: levelPrefs.metric, snapshots: levelPrefs.snapshots,
    guitars: guitars.map(g => ({id: g.id, name: g.name})), namAvailable: !!leveling.nam, signal,
    recordLabel: guitar ? 'Record again…' : 'Record my guitar…', recordPrimary: !guitars.length,
    recordDisabled: !!running || levelBusy, recordHidden: signal === 'nam',
    removeVisible: !!guitar, removeDisabled: !!running || levelBusy,
    scanLabel: rows.length ? 'Scan again' : 'Scan', scanDisabled: !!running || levelBusy || !levelReady(),
    scanTitle: levelReady() ? 'Measure the chosen presets and snapshots. Nothing changes until you Apply.' : 'First, record your guitar: 10 seconds of normal playing.',
    cancelVisible: running === 'scan' || running === 'guitar',
    progress: running ? {text: leveling.progress || '', fraction: Number.isFinite(leveling.fraction) ? Math.round(100 * Math.max(0, Math.min(1, leveling.fraction))) : null}
      : {text: !levelReady() ? 'First, record your guitar: 10 seconds of normal playing.' : levelEstimate(count) + (levelPresets().length > 1 ? ' for ' + levelPresets().length + ' presets' : ' for this preset') + '.', hint: true},
    applyLabel: !chosen.length ? 'Apply' : 'Apply ' + chosen.length + ' change' + (chosen.length === 1 ? '' : 's') + (chosenPresets.size > 1 ? ' to ' + chosenPresets.size + ' presets' : ''),
    applyDisabled: !!running || levelBusy || !chosen.length,
    applyTitle: 'Set each output Level as shown. The current preset is changed but not saved; other presets are changed and saved (the old levels are kept for Undo).',
    undoLabel: lastUndo ? 'Undo last Apply (' + lastUndo.presets.map(number3).join(', ') + (lastUndo.saved ? ', saved' : '') + ')' : 'Undo last Apply',
    undoDisabled: !lastUndo || !!running || levelBusy,
    scope: levelScope, rangeFrom: levelFrom ?? '', rangeTo: levelTo ?? '', rangeHidden: levelScope !== 'range',
    setlistLabel: state.preset && Number.isInteger(state.preset.setlist) ? 'in ' + setlistName(state.preset.setlist) : '',
    axis: {title: target.value != null ? target.why : '', ticks, targetLeft: target.value != null ? scale.x(target.value) : null},
    groups, empty: !rows.length,
    emptyTitle: running ? 'Scanning…' : 'Nothing measured yet',
    emptyText: 'Choose the presets and snapshots on the left, then Scan. The amp stays silent: the Floor plays to USB only while it measures. Nothing changes until you Apply.',
    levelsWhat: LEVELS_WHAT,
  };
}
function unmountLevelsView() {}
function publishLevels() {
  const full = view.full === 'level', half = !view.full && view.half === 'level';
  if ((!full && !half) || !catalog || !state) return;
  const body = full ? $('vbody') : $('toolBody');
  const key = JSON.stringify([full, half, leveling, levelText, levelBusy, levelPrefs, levelScope, levelFrom, levelTo, [...levelSkipped]]);
  if (key === shownLevels) return;
  shownLevels = key;
  dispatch?.({type: 'ui', patch: {levelsView: buildLevelsModel(full)}});
}
// ---- NAM library: every capture on this PC (stage 5, part 1) --------------------------------------------------------
// The library itself ({type: "library"}: workbench.library_view, sent again whenever it changes). Its edits go to the
// launcher ("library" {do, id, value}: workbench.checked_library), files and folders are chosen in the pane's own
// dialogs ("choose" {kind, id}). Nothing here touches the Floor; putting a capture on it comes next (part 2).
let lib = null, libWhere = 'all', libGear = null, libInstrument = '', libQuery = '', libQueryText = '', libSort = 'newest', libLayout = 'pictures', libSelected = '', shownLib = '';
function libPicture(ident) {
  // a picture id: an uploaded one (a data: URI in the message), else one of the built-in capture pictures
  if (!ident) return [];
  if (lib && lib.pictures && lib.pictures[ident]) return [lib.pictures[ident]];
  return captureUrls({icon: ident});
}
const onFloor = row => (row.irSlots || []).length > 0;
const libDate = when => { const d = new Date(when + 'T12:00:00'); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'}); };
function libRows() {
  const rows = ((lib && lib.rows) || []).filter(row =>
    (libWhere === 'all' || (libWhere === 'floor') === onFloor(row)) && (libGear === null || row.gear === libGear) &&
    (!libInstrument || row.instrument === libInstrument || row.instrument === 'any') &&
    (!libQuery || String(row.name).toLowerCase().includes(libQuery)));
  const by = {newest: (a, b) => String(b.added).localeCompare(String(a.added)) || a.name.localeCompare(b.name),
              name: (a, b) => a.name.localeCompare(b.name),
              kind: (a, b) => String(a.gearLabel).localeCompare(String(b.gearLabel)) || a.name.localeCompare(b.name),
              slot: (a, b) => ((a.irSlots || [])[0] || 999) - ((b.irSlots || [])[0] || 999) || a.name.localeCompare(b.name)}[libSort];
  return rows.sort(by);
}
const libAsk = (doing, row, value) => ask('library', {do: doing, id: row ? row.id : null, value});
function libFromWords(row) {
  const source = String(row.source || '');
  if (/^https:\/\/(www\.)?tone3000\.com\//.test(source)) return 'tone3000';
  return source === 'file' ? 'file' : source ? 'other' : '';
}
function picturePicker(row) {
  dispatch?.({type: 'picture-picker', row});
}
// Putting a capture on the Floor: the library page's own actions in the session (stage 5 part 2), for the NAM block
// selected in HX Edit (the session is bound to it). Load: into the lowest empty slot, then on that block. Use: the
// capture already on the Floor, on that block. Preview: in User IR 128 on that block until it ends (End preview, or
// leaving the library, puts the block back). Replace: when every slot is taken, which one to use instead.
// Slot 128 holds something that is not a preview of ours (the preview's answer: replace [[128, name]]): the mock-up's
// question; only "Replace it and preview" replaces it (the session's own "replace" of slot 128).
// ---- the Floor's slots (Batch 3): the library's second tab ---------------------------------------------------------
// Every used slot of the Floor's 128 (captures and plain IRs share them: state.captures, state.irs; 128, the preview
// slot, has a strip of its own: state.slot128), which presets use it (usage: floor_memory's record, only presets opened
// in this editor, said so), the free slots folded into lines. Clear always asks first, with what is taken off, that a
// capture stays in the library on this PC, which known presets use the slot, and that Undo does not bring it back;
// then "clear" {slots} (workbench.checked_clear -> nam_view clearSlotsChecked: HX Edit's own Clear, never a slot the
// loaded preset uses). previews: the previews this editor put in 128 (a leftover of ours is replaced without asking).
let libTab = 'captures', slotFilter = 'all', slotQuery = '', slotQueryText = '', slotSelected = null, shownSlots = '';
let usage = [], previews = [];
const slotChecked = new Set();
const TICK = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5l2.6 2.6L10 3.4"/></svg>';
const presetWords = u => number3(u.preset) + ' ' + u.name + (u.setlist !== setlistOf() ? ' (' + setlistName(u.setlist) + ')' : '');
function slotFacts() {
  // what the view lists: the used slots with their kind, who uses them, and the library's capture for each
  const rows = workbenchSlotRows(state.captures, state.irs, state.otherCaptures), here = new Map();
  for (const b of state.blocks || []) if (Number.isInteger(b.slot)) here.set(b.slot, 'Path ' + (b.dsp + 1));
  const loaded = state.preset ? {setlist: setlistOf(), number: state.preset.number} : null;
  // (a slot holding a Pedal, Light or Lighter version of a library capture: state.versionCaptures, row.version)
  const versions = new Map((state.versionCaptures || []).filter(v => v && Number.isInteger(v.slot)).map(v => [v.slot, v]));
  // (the loaded preset unsaved still uses, as saved, the slots it saved: workbenchLoadedUse)
  const mine = workbenchLoadedUse(usage, loaded);
  for (const row of rows) {
    row.users = workbenchSlotUsers(usage, row.slot, loaded);
    row.here = here.has(row.slot);
    if (mine && !row.here && mine.slots.includes(row.slot)) row.users.push({setlist: mine.setlist, preset: mine.preset, name: mine.name + ' (as saved)'});
    const version = row.kind === 'capture' ? versions.get(row.slot) : null, all = (lib && lib.rows) || [];
    row.libRow = row.kind !== 'capture' ? null : version ? all.find(r => r.id === version.id) || null : all.find(r => (r.irSlots || []).includes(row.slot)) || null;
    row.version = version ? String(version.version) : row.libRow ? 'original' : null;
  }
  return {rows, here};
}
// What the library page says where it lists no capture (workbenchLibraryWords; the Captures drawer has its own, DRAWERS)
const LIBRARY_WORDS = {empty: 'No captures yet. Import .nam files, or find some on TONE3000.', none: 'No capture matches.'};
function troubleNote(words, folder) {
  const note = el('div', 'libtrouble', words);
  if (folder) note.append(el('small', '', 'Library folder: ' + folder));
  return note;
}
function buildLibraryData() {
  const all = (lib && lib.rows) || [];
  const rows = libRows();
  if (libTab === 'captures' && lib && rows.length && !rows.some(row => row.id === libSelected)) libSelected = rows[0].id;
  if (libTab === 'slots') {
    const facts = slotFacts().rows;
    if (!facts.some(row => row.slot === slotSelected)) slotSelected = facts.length ? facts[0].slot : null;
    for (const slot of [...slotChecked]) if (!facts.some(row => row.slot === slot && !row.here)) slotChecked.delete(slot);
  }
  const said = lib ? workbenchLibraryWords(lib, all.length, rows.length, LIBRARY_WORDS) : {trouble: '', empty: '', none: ''};
  return {
    tab: libTab, tabs: [['captures', 'Captures'], ['slots', modeWord('Floor slots', 'Demo slots')]].map(([key, label]) => ({key, label})),
    library: lib, state, catalog, rows, all, selected: libSelected,
    filter: {where: libWhere, gear: libGear, instrument: libInstrument, query: libQueryText, sort: libSort, layout: libLayout},
    slot: {filter: slotFilter, query: slotQueryText, selected: slotSelected, checked: [...slotChecked]},
    floorStatus, session: levelSession, usage, previews, demo: !!HX_BOOT.demo, words: said,
  };
}
function unmountLibraryView() {}
function publishLibrary() {
  if (view.full !== 'library' || !catalog || !state) return;
  const body = $('vbody');
  const data = buildLibraryData(), said = data.words;
  dispatch?.({type: 'ui', patch: {libraryView: data}});
  dispatchViewHeader('library', THINGS.library.sub + ' · ' + (said.trouble ? 'not available right now' : (data.all.length + ' capture' + (data.all.length === 1 ? '' : 's'))));
}

// ---- TONE3000's tray: what you chose on the site and where it is now (stage 6) -------------------------------------
// The TONE3000 window's own session tells it ({type: "session", kind: "tone"}: tone_preview browse's tray) while the
// window sits in the Workbench: getting ready (downloading, converting), ready (previewing on the selected NAM block:
// Load on Floor, Keep on this PC: the window's own commands, "tray" -> TonePreview.tone_action), on the Floor.
let toneTray = null, shownTray = '';
// The Floor's IR slots in use: this PC's captures, the other captures on the Floor (not in this PC's library: on a
// fresh install, all of them) and the plain IRs; free: of slots 1-127 (128 is kept for previews). Before, the other
// captures were not counted: a fresh install's tray said 120 free while the Floor slots view said 30 of 128 used (J3).
// (each slot once: workbenchSlotCount)
const floorUsed = () => workbenchSlotCount(state.captures, state.irs, state.otherCaptures).used;
const floorFree = () => Math.max(0, 127 - floorUsed());
function buildTrayData() {
  const t = toneTray || {tray: []};
  const all = t.tray || [], free = Array.isArray(t.free_slots) ? t.free_slots : [];
  const playing = all.find(item => item.state === 'ready' && item.trial === t.trial) || null;
  const items = all.filter(item => item !== playing);
  const aim = toneTarget(true), choices = Array.isArray(t.choices) ? t.choices : [];
  const tone = t.tone || null, profiles = tone && Array.isArray(tone.profiles) ? tone.profiles : [];
  const choiceViews = choices.map(c => {
    const block = ownBlock((state.blocks || []).find(b => same(b, c)), c), on = same(c, t.target);
    const name = block ? title(block) : c.name || 'NAM';
    return {dsp: c.dsp, id: c.id, on, enabled: c.enabled !== false, pedal: !!c.pedal, name,
      pictures: block ? pictures(block) : captureUrls({}), path: 'Path ' + (c.dsp + 1),
      title: c.pedal ? 'NAM Pedal block: plays pedal versions only' : on ? 'The preview plays on this block' :
        'Play the preview on ' + name + ', Path ' + (c.dsp + 1) + (c.enabled === false ? ' (this block is off: switch it on to hear it)' : '')};
  });
  const itemViews = items.map(it => {
    let sub, tag = '', tagClass = '';
    if (it.state === 'getting') { sub = 'downloading and fitting it to the Floor'; tag = 'Getting ready'; tagClass = 'wait'; }
    else if (it.state === 'failed') { sub = 'did not get ready'; tag = it.text || 'Something went wrong. Pick it again on the site.'; tagClass = 'bad'; }
    else if (it.state === 'floor') { sub = 'in your library'; tag = '✓ Slot ' + it.slot + ' · in the Captures drawer'; tagClass = 'ok'; }
    else { sub = it.kept ? 'in your library' : 'heard, not kept'; }
    if (it.gear) sub = (catalog && lib && lib.gears && lib.gears[it.gear] ? lib.gears[it.gear] : it.gear) + ' · ' + sub;
    return {name: it.name, iconUrls: captureUrls({icon: it.icon}), state: it.state, sub, tag, tagClass};
  });
  const groups = [['Getting ready', v => v.state === 'getting' || v.state === 'failed'],
    ['Heard this session', v => v.state === 'ready'], [modeWord('On the Floor', 'In this demo'), v => v.state === 'floor']]
    .map(([title, test]) => ({title, items: itemViews.filter(test)})).filter(group => group.items.length);
  const noChoiceNote = t.none ? 'This preset has no NAM block: add one to hear a tone here.'
    : !choices.length ? 'Looking at the preset’s NAM blocks…' : '';
  const emptyText = !all.length ? 'Pick a tone on the site. It shows here while it gets ready; then you can load it on the Floor. '
    + (t.ask || t.none ? '' : aim && !t.bound ? 'It plays on ' + title(aim) + ', Path ' + (aim.dsp + 1) + '.' : t.bound === false ? 'Select a NAM block in the chain first: the preview plays on it.' : '') : '';
  return {
    playing: playing ? {name: playing.name, iconUrls: captureUrls({icon: playing.icon}), kept: !!playing.kept,
      where: aim ? title(aim) + ', Path ' + (aim.dsp + 1) : 'the NAM block'} : null,
    tone: tone ? {title: tone.title, profiles: profiles.map((p, index) => ({id: p.id, name: p.name || 'Profile ' + (index + 1)})),
      profile: Number.isInteger(tone.profile) ? tone.profile : null} : null,
    choices: choiceViews, noChoiceNote, ask: !!t.ask, target: !!t.target, hasPlayBlock: !!t.none === false && choices.length > 0,
    said: t.said || '', busy: !!t.busy, replace: Array.isArray(t.replace) ? t.replace : [],
    canRetry: !!t.can_retry, offerPreview: !!(tone && !playing && t.bound && !t.busy), offerPage: !!tone,
    groups, emptyText, text: t.text && !t.said ? t.text : '', freeSlots: free, freeFirst: free.length ? free[0] : null,
    floorFree: floorFree(), trial: t.trial,
  };
}
function publishTone() {
  if (view.full !== 'tone') return;
  dispatch?.({type: 'ui', patch: {toneView: buildTrayData(), toneStatus: toneStatus || {}}});
}
function refreshTone() { if (view.full === 'tone') publishTone(); }
function libraryRow(kind, c, on) {
  const row = el('button', 'caprow' + (on ? ' on' : '')), [name, sub] = kind.words(c);
  const words = el('div'); words.append(el('b', '', name), el('small', '', sub));
  row.append(kind.picture(c), words, el('em', 'num', on ? 'in use' : 'slot ' + c.slot));
  row.title = name + ' (IR slot ' + c.slot + ')';
  row.onpointerdown = event => liftLibrary(event, kind, c, row);
  return row;
}
function putLibrary(kind, c) {
  // a click: on the selected block of the drawer's kind only (never turns another block into one of that kind)
  const block = current();
  if (!block || !isChain(block) || (!HX_BOOT.demo && !kind.fits(block))) { toast(kind.select); return; }
  if (block.slot !== c.slot) kind.swap(block, c);
}
// A capture or an IR dragged from the drawer: onto an empty place (a block with it, where its path has room) or onto
// a block of its kind (swapped). As a block's drag, nothing opens while it is held.
function liftLibrary(event, kind, c, row) {
  if (event.button !== 0) return;
  const start = {x: event.clientX, y: event.clientY}, engine = {model: kind.model(), dsp: -1};
  let held = null, over = null;
  const board = $('board');
  const move = e => {
    if (!held) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 7) return;
      held = true; dragging = {library: c};
      board.classList.add('dragging', kind.drag); row.classList.add('lifted');
      for (const target of board.querySelectorAll('.slot.spot')) target.classList.toggle('off-path', !fitsOn(engine, Number(target.dataset.dsp)));
      const ghost = el('div', 'ghost'); ghost.style.setProperty('--c', kind.tint.join(' '));
      ghost.append(kind.picture(c));
      document.body.append(ghost); held = ghost;
    }
    held.style.left = (e.clientX - 46) + 'px'; held.style.top = (e.clientY - 46) + 'px';
    const under = document.elementFromPoint(e.clientX, e.clientY);
    let near = under && (under.closest('.tile.' + kind.tile) || under.closest('.slot.spot:not(.off-path)'));
    if (near && near.style.visibility === 'hidden') near = null;
    let best = Infinity;
    if (!near) for (const slot of board.querySelectorAll('.slot.spot:not(.off-path)')) {
      if (slot.style.visibility === 'hidden') continue;
      const r = slot.getBoundingClientRect(), dx = Math.abs(e.clientX - (r.left + r.width / 2)), dy = Math.abs(e.clientY - (r.top + r.height / 2));
      if (dx < 44 && dy < 44 && dx * dx + dy * dy < best) { best = dx * dx + dy * dy; near = slot; }
    }
    if (over !== near) { if (over) over.classList.remove('over'); over = near || null; if (near) near.classList.add('over'); }
    held.classList.toggle('aimed', !!near);
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (!held) { putLibrary(kind, c); return; }                  // (not moved: a click)
    held.remove(); row.classList.remove('lifted');
    if (over) over.classList.remove('over');
    board.classList.remove('dragging', kind.drag);
    dragging = null;
    if (over && over.classList.contains('tile')) {
      const block = state.blocks.find(b => b.dsp === Number(over.dataset.dsp) && b.id === over.dataset.id);
      if (block && kind.fits(block) && block.slot !== c.slot) kind.swap(block, c);
    } else if (over) kind.add({dsp: Number(over.dataset.dsp), lane: Number(over.dataset.lane), place: Number(over.dataset.place)}, c);
    publishChain(true);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

// ---- everything together -----------------------------------------------------------------------------------------
// The steps made on this preset as the Workbench saw them (workbenchOwnSteps, workbenchRedo; a redo asked for here is
// one): Undo and Redo's fallback where HX Edit's own answer cannot be read (workbenchUndoRedo).
let redoTrack = null, redoAskedAt = 0, ownSteps = null;
function render() {
  if (!catalog || !state) return;
  settleAdding();                                                   // (an add's "Adding ..." card: ended once it is picked)
  const preset = state.preset ? state.preset.setlist + ':' + state.preset.number : '';
  ownSteps = workbenchOwnSteps(ownSteps, state.undoAt, preset, state.undoSize);
  redoTrack = workbenchRedo(redoTrack, ownSteps.steps, ownSteps.preset, Date.now() - redoAskedAt < 3000);
  drawBar();
  drawRail();
  drawDrawer();
  syncStage();
  // (the stage's chain is sized to the room its dock leaves: the dock first)
  if (!view.full) { if (layout === 'stage') { publishInspector(); publishChain(); } else { publishChain(); publishInspector(); } } else { publishMini(); if (view.full === 'presets') drawPresetGrid(); }
  publishLook(); publishLevels(); publishLibrary(); refreshTone();
  markComing();
  // (Batch 3: nothing shows another setlist any more, the list under the name, the drawer and the view all closed or
  // back: HX Edit's list goes back to the loaded preset's setlist)
  letLookGo();
  settleLook(false);
}
function receive(message) {
  if (!message || typeof message !== 'object') return;
  onMessage?.(message);
  if (message.type === 'catalog') { catalog = message.catalog; shownChain = ''; shownPanel = ''; }
  else if (message.type === 'state') {
    const before = state && state.preset ? state.preset.setlist + ':' + state.preset.number : '', undoBefore = state && state.undoAt;
    state = message.state;
    // (a block picked here: shown picked until HX Edit's reading has it too; the values read meanwhile are the old
    // block's and wait; workbenchPicked)
    hxSelected = state && state.selected ? {dsp: state.selected.dsp, id: state.selected.id} : null;
    hxShown = state ? {selected: state.selected, values: state.values, assign: state.assign} : null;
    if (localPick && state) {
      const seen = workbenchPicked(localPick, state.selected, state.blocks, Date.now());
      localPick = seen.pick;
      if (localPick) { state.selected = seen.selected; state.values = {}; state.assign = null; }
    }
    const after = state && state.preset ? state.preset.setlist + ':' + state.preset.number : '';
    if (before !== after) snapGroup = null;
    // (a pending preset name is for that preset only: leaving it unsaved drops it; the outcome of a rename asked after
    // a Save: done, the stored name is the Floor's now; not done, said so and the old name shows)
    if (before !== after) pendingName = null;
    const outcome = state.presetRename;
    if (renameAsked && outcome && outcome.setlist === renameAsked.setlist && outcome.number === renameAsked.number && outcome.name === renameAsked.name && outcome.state !== 'asked') {
      if (outcome.state === 'failed') toast('HX Edit did not rename ' + number3(renameAsked.number) + ' on the Floor. Its name is as it was.');
      if (pendingName && pendingName.key === renameAsked.key) pendingName = null;
      renameAsked = null; shownPresets = ''; shownDrawer = ''; shownGrid = '';
    }

    // (Batch 3: the loaded setlist's names are kept while HX Edit's list shows another; each setlist read is kept for
    // the counts beside its name; a preset of the setlist looked at was loaded: it is the loaded one now)
    if (Array.isArray(state.presets) && state.presets.length && setlistOf() !== null) { loadedNames = {setlist: setlistOf(), names: state.presets}; seenNames[setlistOf()] = state.presets; }
    if (state.looking && state.looking.state === 'ok' && Array.isArray(state.looking.names)) seenNames[state.looking.setlist] = state.looking.names;
    if (lookAt !== null && lookAt === setlistOf()) lookAt = null;
    // (a Clear that did not happen stays on screen until OK: live check 2026-11-24 10:43, a 6 s word was missed)
    if (state.clearNote && state.clearNote.at !== seenClearNote) { seenClearNote = state.clearNote.at; stickyNote(state.clearNote.text); }
    // (another preset: unchanged from where HX Edit's undo position stands now; also once that position can be read)
    if (before !== after || savedMark.key !== after || (typeof savedMark.at !== 'number' && typeof state.undoAt === 'number')) savedMark = {key: after, at: state.undoAt, settle: Date.now() + WORKBENCH_LOAD_SETTLE_MS};
    // (for WORKBENCH_LOAD_SETTLE_MS after a load, a step HX Edit makes by itself moves the mark with it, unless the page asked for
    // a change meanwhile: live check 2026-11-24 10:40, a block picker side chosen for the new preset's block made a
    // "Change Model" step (BACKLOG: fix-side-change-model) and the dot showed on a preset nobody touched)
    else savedMark = workbenchSettledMark(savedMark, after, state.undoAt, Date.now(), editAskedAt);
    // (a preview that ended with its block back on its own capture: its own two steps are not a change; live check
    // 2026-11-24 11:47, 032 kept the dot after End preview. A change made during it keeps the dot.)
    savedMark = workbenchPreviewMark(savedMark, after, state.undoAt, state.previewEnded, Date.now());


    // (values set in other snapshots are shown as set until HX Edit's own record agrees: forgotten on another preset
    // or an undo)
    if (before !== after || (typeof undoBefore === 'number' && typeof state.undoAt === 'number' && state.undoAt < undoBefore)) snapHeld.clear();
    if (picking && picking.block && !(current() && isChain(current()))) picking = false;
    if (picking && picking.empty && !picking.adding && state.blocks.some(b => b.dsp === picking.dsp && /^block/.test(b.id) && b.position === picking.place && b.path === picking.lane)) picking = false;
    settleUndo(); settleStep();
    settleReplaced();
    if (addFollow && catalog) {                                    // (the block just added: picked once it is there)
      const next = workbenchAddSelect(addFollow, state, catalog.nam[0], Date.now());
      if (next.done) addFollow = null;
      if (next.select) pickBlock(next.select, true);
    }
  }
  else if (message.type === 'dsp') { dsp = message.dsp; shownChain = ''; }
  else if (message.type === 'dspCosts') { costs = message.costs && typeof message.costs === 'object' ? message.costs : {}; shownPanel = ''; }
  else if (message.type === 'options') {
    options = message.options || {};
    // (the kept layout; an answer to an earlier pick that crosses a newer one is not followed)
    if (!(layoutAsked && Date.now() - layoutAsked.at < 2000 && options.layout !== layoutAsked.name)) setLayout(options.layout, false);
    drawRail(); return;
  }
  else if (message.type === 'notice') {                         // (a change refused: shown as it is)
    addFollow = null; swapAsked = null; replaced = null; toast(message.text);
    snapHeld.clear(); shownPanel = ''; render(); return;
  }
  else if (message.type === 'shown') {
    // (hidden, a tool's window goes back over HX Edit's own panel: shown again, it is placed over its frame again)
    visible = message.shown === true; toolShown = '';
    if (!visible) { closePresets(); closeMenu(); dispatch?.({type: 'clear-toast'}); } else { render(); syncTool(); syncLevels(); }
    return;
  }
  else if (message.type === 'toolClosed') { toolClosed(); return; }
  else if (message.type === 'library') { lib = message.library && typeof message.library === 'object' ? message.library : null; shownLib = ''; shownDrawer = ''; publishLibrary(); drawDrawer(); return; }
  else if (message.type === 'session' && message.kind === 'toneEnded') { toneGone(); shownChain = ''; if (state && catalog) publishChain(); return; }
  else if (message.type === 'session' && message.kind === 'tone') { toolArrived(); toneTray = message.data || null; shownTray = ''; refreshTone(); publishMini(); publishChain(); return; }
  else if (message.type === 'session' && message.kind === 'toolOpen') { toolArrived(); return; }
  else if (message.type === 'session' && message.kind === 'toolFailed') { send2page('tone-failed', String(message.data && message.data.text || '') || 'Its window could not start.'); return; }
  else if (message.type === 'session' && message.kind === 'presentation') { toolPresentation(message.data && message.data.mode); return; }
  else if (message.type === 'session' && message.kind === 'notice') { stickyNote(message.data && message.data.text); return; }
  else if (message.type === 'session') { levelSessionMessage(message.kind, message.data || {}); return; }

  else if (message.type === 'prefs') {
    const kept = message.prefs && message.prefs.levels;
    if (kept && typeof kept === 'object') { levelPrefs = {...levelPrefs, ...kept, offsets: kept.offsets && typeof kept.offsets === 'object' ? kept.offsets : {}}; shownLevels = ''; publishLevels(); }
    return;
  }
  else if (message.type === 'tone') { toneStatus = message.tone && typeof message.tone === 'object' ? message.tone : null; if (view.full === 'tone') publishTone(); return; }
  else if (message.type === 'look') { look = message.look && typeof message.look === 'object' ? message.look : null; shownLook = ''; }
  else if (message.type === 'floor') { floorState(message.floor); return; }
  else if (message.type === 'usage') { usage = Array.isArray(message.usage) ? message.usage : []; shownSlots = ''; }
  else if (message.type === 'previews') { previews = Array.isArray(message.previews) ? message.previews : []; shownSlots = ''; }
  else if (message.type === 'pins') { pins = Array.isArray(message.pins) ? message.pins.filter(k => typeof k === 'string') : []; shownGrid = ''; shownDrawer = ''; shownPresets = ''; if (presetListOpen) fillPresets(); }
  else return;
  render();
}
bridge.setReceiver(receive);

// Tuner: pitch of an audio input the PC offers (the Helix's USB input when it is listed), shown as note and cents.
// The Floor's USB input has several channels: the loudest one is the one tuned.
const tuner = (() => {
  let box = null, stream = null, context = null, frame = 0;
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const WINDOW = 2048;
  const rmsOf = input => {
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    return Math.sqrt(sum / input.length);
  };
  // YIN: difference function, cumulative mean normalisation, first dip under the threshold.
  const yin = (input, rate) => {
    const tauMax = Math.min(1400, input.length - WINDOW), tauMin = Math.floor(rate / 1500);
    const diff = new Float32Array(tauMax + 1);
    let running = 0;
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let i = 0; i < WINDOW; i++) { const delta = input[i] - input[i + tau]; sum += delta * delta; }
      running += sum;
      diff[tau] = running ? sum * tau / running : 1;
    }
    for (let tau = Math.max(2, tauMin); tau < tauMax; tau++) {
      if (diff[tau] >= 0.15) continue;
      while (tau + 1 < tauMax && diff[tau + 1] < diff[tau]) tau++;
      const a = diff[tau - 1], b = diff[tau], c = diff[tau + 1], shift = (a - 2 * b + c) ? (a - c) / (2 * (a - 2 * b + c)) : 0;
      const hz = rate / (tau + shift);
      if (hz < 40 || hz > 1500) return null;
      const midi = 69 + 12 * Math.log2(hz / 440), rounded = Math.round(midi);
      return { name: NAMES[(rounded % 12 + 12) % 12], octave: Math.floor(rounded / 12) - 1, hz, cents: Math.round((midi - rounded) * 100) };
    }
    return null;
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (context) context.close();
    stream = context = null;
  };
  const close = () => { stop(); if (box) box.hidden = true; $('tuner').setAttribute('aria-pressed', 'false'); };
  const start = async (deviceId) => {
    stop();
    const note = box.querySelector('.tnr-note'), read = box.querySelector('.tnr-read'), needle = box.querySelector('.tnr-bar i'), pick = box.querySelector('select');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { read.textContent = 'No audio input available here'; return; }
    try {
      const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 8 } };
      if (deviceId) audio.deviceId = { exact: deviceId };
      stream = await navigator.mediaDevices.getUserMedia({ audio });
    } catch (error) { read.textContent = 'Input refused or unavailable (' + (error && error.name || 'error') + ')'; return; }
    if (!box || box.hidden) { stop(); return; }
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
    const helix = inputs.find(d => /helix|line 6/i.test(d.label));
    const current = stream.getAudioTracks()[0].getSettings().deviceId;
    if (!deviceId && helix && helix.deviceId !== current) { start(helix.deviceId); return; }
    pick.replaceChildren(...inputs.map(d => Object.assign(document.createElement('option'), { value: d.deviceId, textContent: d.label || 'Audio input', selected: d.deviceId === (deviceId || current) })));
    context = new AudioContext();
    await context.resume();
    const source = context.createMediaStreamSource(stream);
    const channels = Math.max(1, Math.min(16, source.channelCount || stream.getAudioTracks()[0].getSettings().channelCount || 1));
    const splitter = context.createChannelSplitter(channels);
    source.connect(splitter);
    const analysers = Array.from({ length: channels }, (_, i) => {
      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      splitter.connect(analyser, i);
      return analyser;
    });
    const buffers = analysers.map(() => new Float32Array(4096));
    const tick = () => {
      let loud = 0, level = 0;
      analysers.forEach((analyser, i) => {
        analyser.getFloatTimeDomainData(buffers[i]);
        const rms = rmsOf(buffers[i]);
        if (rms > level) { level = rms; loud = i; }
      });
      const found = level >= 0.003 ? yin(buffers[loud], context.sampleRate) : null;
      const where = channels > 1 ? '\nch ' + (loud + 1) + '/' + channels : '';
      if (found) {
        note.textContent = found.name + found.octave;
        read.textContent = found.hz.toFixed(1) + ' Hz\n' + (found.cents > 0 ? '+' : '') + found.cents + ' cents' + where;
        note.style.color = Math.abs(found.cents) <= 5 ? '#d7ed65' : Math.abs(found.cents) <= 15 ? '#f0c94a' : '';
        needle.style.left = (50 + Math.max(-50, Math.min(50, found.cents))) + '%';
      } else {
        note.textContent = '\u2014'; note.style.color = ''; needle.style.left = '50%';
        read.textContent = level < 0.0003 ? 'No signal on this input' + where : 'Level ' + Math.round(20 * Math.log10(level)) + ' dB, play one note' + where;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
  };
  const toggle = () => {
    if (box && !box.hidden) { close(); return; }
    if (!box) {
      box = document.createElement('div');
      box.className = 'tnr';
      box.innerHTML = '<div class="tnr-head"><span>Tuner</span><button type="button" aria-label="Close the tuner">Close</button></div><div class="tnr-main"><div class="tnr-note">\u2014</div><div class="tnr-read"></div></div><div class="tnr-bar"><i></i></div><div class="tnr-scale"><span>-50</span><span>0</span><span>+50</span></div><select aria-label="Audio input"></select>';
      box.querySelector('button').onclick = close;
      box.querySelector('select').onchange = e => start(e.target.value);
      document.body.append(box);
    }
    box.hidden = false;
    $('tuner').setAttribute('aria-pressed', 'true');
    start();
  };
  return { toggle, close };
})();
addEventListener('pointerdown', e => {
  if (presetListOpen && !e.target.closest('#presetList, #presetButton')) closePresets();
  if (menuOpen && !e.target.closest('#menu, #menuButton')) closeMenu();
});
addEventListener('keydown', e => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && visible && !e.target.closest('input')) {
    const block = current();
    if (block && isChain(block)) { e.preventDefault(); removeBlock(block); }
    return;
  }
  if (e.key === 'F2' && visible && !e.target.closest('input, textarea')) { e.preventDefault(); startRename('preset'); return; }
  // (the click rule: Enter replaces with what is lined up)
  if (e.key === 'Enter' && visible && lined && !naming && !presetRename && !e.target.closest('input, textarea, select')) { e.preventDefault(); replaceLined(); return; }
  // Ctrl+S in the pane: the Workbench's own Save (HX Edit's Save, then a pending preset name; the pane's browser keys are
  // off, so nothing else takes it). HX Edit's own Ctrl+S and File > Save Preset do not rename a pending name.
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 's' && visible && !naming && !presetRename && !leaving) { e.preventDefault(); confirmSavePreset(); return; }
  if (e.key !== 'Escape' || !visible) return;
  if (presetListOpen) closePresets(); else if (menuOpen) closeMenu(); else if (picking && !view.full) closePicker();
  else if (view.full || view.half) setView('escape');
});
drawRail(); drawDrawer();
let resizing = 0;
if (window.ResizeObserver) {
  let boardHeight = 0;
  new ResizeObserver(entries => {
    const h = Math.round(entries[0].contentRect.height);
    if (layout !== 'stage' || h === boardHeight) { boardHeight = h; return; }
    boardHeight = h;
    cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { if (catalog && state && !view.full) publishChain(); });
  }).observe($('board'));
}
addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { if (catalog && state && !view.full) publishChain(); syncTool(); }); });

}
