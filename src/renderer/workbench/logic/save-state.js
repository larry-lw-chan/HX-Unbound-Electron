// Pure unsaved/saved and preview/save sequencing rules for the loaded preset.

// ---- changes that are not saved ------------------------------------------------------------------------------------
// The loaded preset has changes that were not saved when HX Edit's undo position is no longer where it stood when the
// preset was loaded, or when a Save was last asked for here (mark: {key: "setlist:number", at}; the page keeps it).
// HX Edit keeps its undo position through a preset load and through a Save (seen live 2026-11-23), so the position
// alone says nothing. Without a mark for this preset, or a position that could be read, nothing counts as changed.
export function workbenchUnsaved(undoAt, preset, mark) {
  if (!preset || typeof undoAt !== 'number' || !mark || mark.key !== preset || typeof mark.at !== 'number') return false;
  return undoAt !== mark.at;
}

// Right after a load HX Edit can add an undo step by itself (live check 2026-11-24 10:40: the block picker's side
// chosen for the new preset's selected block made a "Change Model" step; BACKLOG "fix-side-change-model"). For
// WORKBENCH_LOAD_SETTLE_MS after the load (mark.settle) such a step moves the mark with it, unless the page asked for a
// change of its own after the load (editAskedAt). A change made on the Floor itself in those 2.5 s is not counted.
export const WORKBENCH_LOAD_SETTLE_MS = 2500;
export function workbenchSettledMark(mark, key, undoAt, now, editAskedAt) {
  if (!mark || mark.key !== key || !mark.settle || now > mark.settle || typeof undoAt !== 'number' || undoAt === mark.at) return mark;
  if (editAskedAt && editAskedAt >= mark.settle - WORKBENCH_LOAD_SETTLE_MS) return mark;
  return {...mark, at: undoAt};
}

// A preview adds two undo steps of its own: the block to slot 128, and back to its own capture when it ends. When it
// ended so, with nothing else changed meanwhile (tone_view previewEnded: {from, to, at}: the position before it and
// after the step back), the preset is as it was: the mark moves from `from` to `to`. Only while the mark stood at
// `from` (the preset was unchanged when the preview began), only at exactly `to` (one step more is a real change), and
// only for WORKBENCH_PREVIEW_END_MS after it ended. (live check 2026-11-24 11:47: 032 kept the dot after End preview)
export const WORKBENCH_PREVIEW_END_MS = 8000;
export function workbenchPreviewMark(mark, key, undoAt, ended, now) {
  if (!mark || mark.key !== key || !ended || typeof ended.from !== 'number' || typeof ended.to !== 'number' ||
      typeof ended.at !== 'number' || now > ended.at + WORKBENCH_PREVIEW_END_MS) return mark;
  if (mark.at !== ended.from || undoAt !== ended.to) return mark;
  return {...mark, at: undoAt};
}

// ---- a Save while a preview plays ----------------------------------------------------------------------------------
// HX Edit's Save stores the edit buffer as it is: with a preview on, the NAM block on slot 128, which the preview's
// clean-up then empties (live check 2026-11-24 13:09, "Save, then load" offered during a preview). So the Workbench's
// Save first ends the preview and saves only once it has ended. Which preview plays, as the page sees it: 'library'
// (the library's own session: its End preview), 'tray' (a TONE3000 tone in the tray: its Stop preview), 'session'
// (HX Edit's script says one plays, neither of those shows it: nothing the page can end), or ''.
export function workbenchPreviewOn(state, floor, tray) {
  const set = value => value !== null && value !== undefined;
  if (floor && set(floor.trial)) return 'library';
  if (tray && set(tray.trial) && Array.isArray(tray.tray) && tray.tray.some(item => item && item.state === 'ready' && item.trial === tray.trial)) return 'tray';
  if (state && state.previewing === true) return 'session';
  return '';
}
// Waiting for it to end (held: {since, until, offAt}): 'wait', 'save' or 'give-up' (not ended by `until`: no Save).
// Ended: saved once HX Edit's undo record has the step back (tone_view previewEnded.to, so the unsaved mark counts
// from there), or WORKBENCH_PREVIEW_STEP_MS after the preview went off without one (a capture the block moved on to).
export const WORKBENCH_PREVIEW_END_WAIT_MS = 10000, WORKBENCH_PREVIEW_STEP_MS = 1500;
export function workbenchSaveHold(held, now, on, undoAt, ended) {
  if (on) return {next: now > held.until ? 'give-up' : 'wait', offAt: 0};
  const offAt = held.offAt || now;
  const fresh = !!ended && typeof ended.at === 'number' && ended.at >= held.since && typeof ended.to === 'number';
  if (!fresh || undoAt === ended.to || now - offAt >= WORKBENCH_PREVIEW_STEP_MS) return {next: 'save', offAt};
  return {next: 'wait', offAt};
}
