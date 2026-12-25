// Pure Floor-slot rules: used slots, free ranges, preset users and capture versions.

// ---- the Floor's slots (Batch 3) -------------------------------------------------------------------------------------
// Every used slot of 1..127 (captures and plain IRs share them; 128 is the preview slot, shown apart), in order:
// {slot, name, kind: 'capture' | 'ir', icon, gear}. A slot listed twice keeps its capture.
// others: the slots holding a capture that is not one of the library's listed ones (state.otherCaptures): used too.
export function workbenchSlotRows(captures, irs, others) {
  const rows = new Map();
  for (const c of Array.isArray(irs) ? irs : []) if (c && Number.isInteger(c.slot) && c.slot >= 1 && c.slot <= 127) rows.set(c.slot, {slot: c.slot, name: String(c.name || ''), kind: 'ir'});
  for (const c of Array.isArray(others) ? others : []) if (c && Number.isInteger(c.slot) && c.slot >= 1 && c.slot <= 127) rows.set(c.slot, {slot: c.slot, name: String(c.name || ''), kind: 'capture', icon: '', gear: ''});
  for (const c of Array.isArray(captures) ? captures : []) {
    if (c && Number.isInteger(c.slot) && c.slot >= 1 && c.slot <= 127) rows.set(c.slot, {slot: c.slot, name: String(c.name || ''), kind: 'capture', icon: c.icon || '', gear: c.gear || ''});
  }
  return [...rows.values()].sort((a, b) => a.slot - b.slot);
}
// The Floor's used slots 1-127 by kind, each slot once, as the Floor slots view lists them (workbenchSlotRows). While the
// slot check runs again after a preset change, a capture seen before is still listed (focus_view focusCaptures) and its
// slot also as another capture (nam_view otherCaptures): added up, the Captures tab said 56 of 128 while Floor slots
// said 33 (live 2026-11-30). {captures, irs, used}.
export function workbenchSlotCount(captures, irs, others) {
  const rows = workbenchSlotRows(captures, irs, others), caps = rows.filter(row => row.kind === 'capture').length;
  return {captures: caps, irs: rows.length - caps, used: rows.length};
}
// The free slots of 1..last between the used ones, folded into ranges: [[from, to], ...].
export function workbenchFreeRanges(used, last = 127) {
  const taken = new Set(used), ranges = [];
  let from = null;
  for (let slot = 1; slot <= last + 1; slot++) {
    const free = slot <= last && !taken.has(slot);
    if (free && from === null) from = slot;
    if (!free && from !== null) { ranges.push([from, slot - 1]); from = null; }
  }
  return ranges;
}
// The presets this editor has seen use a slot (usage: [{setlist, preset, name, slots}], floor_memory: only presets
// opened here), the loaded one left out (the page says "This preset" for it): [{setlist, preset, name}].
export function workbenchSlotUsers(usage, slot, loaded) {
  return (Array.isArray(usage) ? usage : []).filter(u => u && Array.isArray(u.slots) && u.slots.includes(slot) &&
    !(loaded && u.setlist === loaded.setlist && u.preset === loaded.number)).map(u => ({setlist: u.setlist, preset: u.preset, name: u.name}));
}
// Where a capture's version lives, for its line in the library's Versions list (versions live on this PC; the Floor
// holds the ones the player keeps there): slots, the slots holding it; presets, how many presets this editor has seen
// use one of them (usage, as workbenchSlotUsers), the loaded one counted when its blocks use one (here: their slots);
// removable, on the Floor and no preset known to use it (Remove from Floor). Only presets opened here are known.
// The loaded preset's own record (usage): the slots its blocks play and, while it is unsaved after a change of capture,
// the slots it saved, which a Don't save goes back to (nam_view's version round; live check 2026-11-30 18:11: slot 127
// read "no presets" with Remove from Floor while 032 played a Light version unsaved). null: not read.
export function workbenchLoadedUse(usage, loaded) {
  return (loaded && (Array.isArray(usage) ? usage : []).find(u => u && Array.isArray(u.slots) && u.setlist === loaded.setlist &&
    u.preset === loaded.number)) || null;
}
export function workbenchVersionPlace(slots, usage, loaded, here) {
  const where = [...new Set((Array.isArray(slots) ? slots : []).filter(s => Number.isInteger(s) && s >= 1 && s <= 127))].sort((a, b) => a - b);
  if (!where.length) return {slots: [], presets: 0, removable: false, text: 'Only on this PC'};
  const seen = new Set(), blocks = new Set([...(Array.isArray(here) ? here : []), ...(workbenchLoadedUse(usage, loaded)?.slots || [])]);
  for (const slot of where) for (const u of workbenchSlotUsers(usage, slot, loaded)) seen.add(u.setlist + ':' + u.preset);
  const presets = seen.size + (where.some(slot => blocks.has(slot)) ? 1 : 0);
  return {slots: where, presets, removable: presets === 0,
          text: 'On the Floor: ' + (where.length === 1 ? 'slot ' : 'slots ') + where.join(', ') + ' · ' +
                (presets ? presets + (presets === 1 ? ' preset' : ' presets') : 'no presets')};
}
// The Floor slots view's leftovers: the slots holding a lighter version of a library capture (Pedal, Light, Lighter:
// row.version) that no preset is known to use, the loaded one included (row.here, row.users: slotFacts).
export function workbenchUnusedVersions(rows) {
  return (Array.isArray(rows) ? rows : []).filter(r => r && typeof r.version === 'string' && r.version !== 'original' &&
    !r.here && !(Array.isArray(r.users) && r.users.length));
}
