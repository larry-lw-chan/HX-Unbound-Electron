// Pure selection and click-timing rules: pick feedback, add-to-selection waits, repeat choices and scene settling.

import { workbenchAdded } from './pending.js';

// What the page waits for after it asked for an add: that place, what was asked, the block picked then and the preset.
// HX Edit can be slow to show a new block (a capture's slot or an IR is set once the block is there: 467b644), so it
// waits up to WORKBENCH_ADD_SELECT_MS; past that, or if the add was refused, nothing is picked.
export const WORKBENCH_ADD_SELECT_MS = 6000;
export const workbenchPresetKey = state => state && state.preset ? state.preset.setlist + ':' + state.preset.number : '';
export function workbenchAddFollow(add, state, now) {
  return {dsp: add.dsp, lane: add.lane, place: add.place, symbol: add.symbol, slot: add.slot,
          was: state && state.selected ? {dsp: state.selected.dsp, id: state.selected.id} : null,
          preset: workbenchPresetKey(state), until: now + WORKBENCH_ADD_SELECT_MS};
}
// For each reading while it waits: {select: {dsp, id} | null, done}. The new block is picked once it is there, as a
// click on it picks it (one ask, no undo step of the page's own), unless HX Edit already has it selected. Nothing is
// picked, and the wait ends, when another block was picked meanwhile (by the player, here or on the Floor), another
// preset came up, or the time ran out. (A reading without the preset's header, as during an undo, is the same preset.)
export function workbenchAddSelect(follow, state, namEngine, now) {
  if (!follow || !state) return {select: null, done: !follow};
  const sel = state.selected || null, key = workbenchPresetKey(state);
  const made = workbenchAdded(state.blocks, follow, namEngine);
  if (made && sel && sel.dsp === made.dsp && sel.id === made.id) return {select: null, done: true};
  // (a reading with nothing selected, as HX Edit may give while it adds, is not another pick)
  const was = follow.was, moved = !!sel && !(was && sel.dsp === was.dsp && sel.id === was.id);
  if ((key && follow.preset && key !== follow.preset) || moved || now > follow.until) return {select: null, done: true};
  return made ? {select: {dsp: made.dsp, id: made.id}, done: true} : {select: null, done: false};
}
// A block picked here shows as the picked one at once (Nick, 2026-11-25: "picking a block is not snappy"), drawn from
// what the page knows (its model, the catalog), before HX Edit's reading says it is selected. The page's pick holds
// until that reading comes (the pick is dropped then), and is dropped, showing HX Edit's own selection, when the block
// is gone, the time runs out, or HX Edit shows a block that is neither the one picked nor one it was on since (from:
// HX Edit's selection when the first of quick picks was made, and the picks made after it): the player picked
// elsewhere, on the Floor or in HX Edit. -> {pick (kept, or null), selected (what the page shows)}
export const WORKBENCH_PICK_HOLD_MS = 2500;
export function workbenchPicked(pick, selected, blocks, now) {
  if (!pick) return {pick: null, selected};
  const is = (a, b) => !!a && !!b && a.dsp === b.dsp && a.id === b.id;
  const there = (Array.isArray(blocks) ? blocks : []).some(b => is(b, pick));
  const before = (pick.from || []).some(f => is(f, selected));
  if (is(selected, pick) || !there || now > pick.until || (selected && !before)) return {pick: null, selected};
  return {pick, selected: {dsp: pick.dsp, id: pick.id}};
}
// The pick made now, over the one still held (quick clicks): what HX Edit may still show meanwhile is kept in from.
export function workbenchPick(block, held, hxSelected, now) {
  const from = held ? held.from.concat([{dsp: held.dsp, id: held.id}]) : [hxSelected || null];
  return {dsp: block.dsp, id: block.id, from: from.filter(Boolean).slice(-6), until: now + WORKBENCH_PICK_HOLD_MS};
}

// A model or a capture asked for a block that is asked again before a reading shows the first (a double-click on a row,
// Nick's habit from Classic, where a double-click replaces): the same choice for the same block within
// WORKBENCH_SWAP_REPEAT_MS. Asked twice, HX Edit made it twice: two undo steps, and the first Undo seemed to do nothing.
export const WORKBENCH_SWAP_REPEAT_MS = 1500;
// Rig on stage's pinned scene (Reveal B11: one scene for the preset) is frozen once the blocks shown belong to the
// preset: the same preset (key) and the same blocks and selection (sig) for WORKBENCH_SCENE_SETTLE_MS. On a switch the
// page could see the new preset's header while the old preset's blocks and selection still showed, and froze the old
// preset's scene under the new key (live 2026-11-26 00:5x: 032's "Studio Desk" on 031). track: {key, sig, since} or
// null; returns {settled, track}. Pure.
export const WORKBENCH_SCENE_SETTLE_MS = 700;
export function workbenchSceneSettled(track, key, sig, now) {
  if (!track || track.key !== key || track.sig !== sig) return {settled: false, track: {key, sig, since: now}};
  return {settled: now - track.since >= WORKBENCH_SCENE_SETTLE_MS, track};
}
// A click on a choice (the picker's card, Classic+'s row, the input/output chooser's tile): the second click on the
// same choice within WORKBENCH_DOUBLE_MS is its double-click. The first click lines the choice up and redraws the list,
// so the browser's own dblclick went to a new element and never fired (PR #9 review, P2). last: {key, at} or null;
// returns {double, last}: a double clears it (a third click starts afresh). Pure.
export const WORKBENCH_DOUBLE_MS = 500;
export function workbenchSecondClick(last, key, now) {
  if (last && last.key === key && now - last.at >= 0 && now - last.at <= WORKBENCH_DOUBLE_MS) return {double: true, last: null};
  return {double: false, last: {key, at: now}};
}

export function workbenchSwapRepeat(asked, block, choice, now) {
  // (the same model's other version, its stereo one from HX Edit's Stereo folder or its mono one from Mono, is another
  // choice: asked)
  return !!asked && !!block && !!choice && asked.dsp === block.dsp && asked.id === block.id && now - asked.at < WORKBENCH_SWAP_REPEAT_MS &&
    (choice.symbol ? asked.symbol === choice.symbol && (asked.stereo ?? null) === (choice.stereo ?? null) : asked.slot === choice.slot);
}
