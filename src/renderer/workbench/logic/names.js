// Pure preset and snapshot naming rules: allowed text, pending names and a name box's submit value.

// ---- a name box of our own: a preset's name, a snapshot's ---------------------------------------------------------
// The Floor keeps 16 characters for a preset's name and 10 for a snapshot's, in its own font: the printable ASCII
// characters (space to "~"). What it would refuse is left out as it is typed, quietly; anything past the limit too.
export const WORKBENCH_NAME_LIMITS = Object.freeze({preset: 16, snapshot: 10});
export function workbenchNameTyped(text, limit) {
  return String(text == null ? '' : text).replace(/[^\x20-\x7e]/g, '').slice(0, limit);
}
// The name to send when Enter is pressed, or null when there is nothing to do: nothing left once the spaces at its
// end are gone, or the same name as now.
export function workbenchNameDone(text, before, limit) {
  const name = workbenchNameTyped(text, limit).replace(/\s+$/, '');
  return name && name !== String(before == null ? '' : before).replace(/\s+$/, '') ? name : null;
}

// A preset's new name is kept pending until the next Save (Nick, 2026-11-24: HX Edit renames only the copy stored on
// the Floor, so the Workbench renames it right after HX Edit's Save): {key: "setlist:number", name}, for that preset
// only. Enter with the stored name again: nothing pending.
export function workbenchPendingNamed(key, name, stored) {
  const clean = String(name == null ? '' : name).replace(/\s+$/, '');
  return !key || !clean || clean === String(stored == null ? '' : stored).replace(/\s+$/, '') ? null : {key, name: clean};
}
// The pending name of the preset loaded now (key), or null: a pending name never follows to another preset.
export function workbenchPendingHere(pending, key) {
  return pending && key && pending.key === key ? pending : null;
}
