// Pure undo/redo availability rules based on HX Edit's undo position.

// The steps made on the loaded preset since it came up, from HX Edit's undo position as it moves. That position is not
// a count: it is the index into HX Edit's ring of 33 undo records (editor+0x290 holds 33: 32 steps; a Levels scan ran
// it to 32 and on to 0, sweep 2026-11-24 23:35), and a preset load leaves it where it was (7@3:31, 7@3:32 in the sweep;
// HX Edit's history clear, editor vtable+0x20 -> 0x291b20, empties the records and keeps the index). So the change of
// each reading is taken round the ring (size), and a preset loaded starts at 0 steps. {preset, at, steps}; steps null
// when the position cannot be read. (A reading without the preset's header, as during an undo: the same preset.)
export function workbenchOwnSteps(track, at, preset, size) {
  if (!Number.isInteger(at)) return {preset: preset || (track && track.preset) || '', at: null, steps: null};
  if (!preset && track) preset = track.preset;
  if (!track || track.preset !== preset || !Number.isInteger(track.at) || !Number.isInteger(track.steps)) return {preset, at, steps: 0};
  const ring = Number.isInteger(size) && size >= 2 ? size : null;
  let move = at - track.at;
  if (ring) { move = ((move % ring) + ring) % ring; if (move > ring / 2) move -= ring; }
  return {preset, at, steps: Math.max(0, track.steps + move)};
}

// Whether the bar offers Undo and Redo. HX Edit's own Edit-menu answers decide wherever they could be read (undo,
// redo: target_binding canUndo / canRedo; null when not read): HX Edit empties its own history on a preset load (live
// check 2026-11-25 00:55, `undo-can undo:false redo:false` straight after `preset 31`), so they never offer another
// preset's steps, and they keep the steps made on this preset before the Workbench first saw it (in Classic, in Focus
// Mode, before a layout switch or a relaunch of the pane: the review of 1d3675f). Only an answer that could not be
// read falls back on the steps the Workbench itself saw made on this preset (workbenchOwnSteps, workbenchRedo).
export function workbenchUndoRedo(undo, redo, own, redoTrack) {
  return {undo: typeof undo === 'boolean' ? undo : !(own && own.steps === 0),
          redo: typeof redo === 'boolean' ? redo : !!(redoTrack && redoTrack.redo)};
}
export function workbenchRedo(track, at, preset, redoing) {
  // Whether there is something to redo, from HX Edit's undo position (at: the steps that can be undone) as it
  // changes: an undo lowers it and leaves a step to redo; a new change raises it and leaves none, unless it is the
  // redo asked for (redoing). A preset loaded starts afresh. {preset, at, top, redo}; redo true when unknown.
  if (!Number.isInteger(at)) return {preset, at: null, top: null, redo: true};
  // (a reading without the preset's header, as while HX Edit reloads the preset's contents for an undo: the same preset)
  if (!preset && track) preset = track.preset;
  if (!track || track.preset !== preset || !Number.isInteger(track.at) || !Number.isInteger(track.top)) return {preset, at, top: at, redo: false};
  const top = Math.max(at > track.at && !redoing ? at : track.top, at);
  return {preset, at, top, redo: at < top};
}
