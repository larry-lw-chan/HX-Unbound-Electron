// Pure optimistic-chain rules: show a requested move, add or remove until a reading from HX Edit confirms it.

export function workbenchPending(blocks, pending, namEngine) {
  // The chain as the page shows it while a change it asked for is on its way: HX Edit passes through other states
  // first (a moved block is briefly in neither place; an added capture first reads as a NAM block on IR slot 1), so the
  // change asked for is shown from the click until a reading has it. {blocks, settled}: settled when the reading
  // already shows the change (the page then forgets it; it also gives up after a few seconds: a change refused).
  const all = Array.isArray(blocks) ? blocks : [];
  if (!pending) return {blocks: all, settled: true};
  const chain = block => /^block\d{1,2}$/.test(block.id);
  const at = block => block.dsp === pending.dsp && chain(block) && block.position === pending.place && block.path === pending.lane;
  if (pending.action === 'move') {
    // (pending.block: the block as it was when it was dragged, for a reading that has it in neither place)
    // (pending.to: the other path's DSP, when the block goes there: HX Edit pastes a copy there, with a block name of
    // that path, and then removes the block from its own; settled once the copy is there and the block is gone)
    const to = Number.isInteger(pending.to) ? pending.to : pending.dsp, across = to !== pending.dsp;
    const there = b => b.dsp === to && chain(b) && b.position === pending.place && b.path === pending.lane;
    const block = all.find(b => b.dsp === pending.dsp && b.id === pending.id), was = block || pending.block;
    if (!was) return {blocks: all, settled: true};
    const arrived = all.some(b => b !== block && there(b) && b.model === was.model);
    if (across ? arrived && !(block && block.model === was.model) : arrived || (block && block.position === pending.place && block.path === pending.lane)) {
      return {blocks: all, settled: true};
    }
    const moved = {...was, dsp: to, position: pending.place, path: pending.lane, ...(across ? {id: 'pending'} : {})};
    const rest = all.filter(b => b !== block && !(across && there(b)));
    return {blocks: !across && block ? all.map(b => b === block ? moved : b) : rest.concat([moved]), settled: false};
  }
  if (pending.action === 'remove') {
    if (!all.some(b => b.dsp === pending.dsp && b.id === pending.id)) return {blocks: all, settled: true};
    return {blocks: all.filter(b => !(b.dsp === pending.dsp && b.id === pending.id)), settled: false};
  }
  if (pending.action === 'add') {
    // (a slot alone: a capture, on NAM's engine; a slot with a model: an IR block with that IR, as focus_view.js adds)
    const model = pending.slot && !pending.symbol ? namEngine : pending.symbol;
    const there = all.find(at);
    if (workbenchAdded(all, pending, namEngine)) return {blocks: all, settled: true};
    const shown = {dsp: pending.dsp, id: there ? there.id : 'pending', model, position: pending.place, path: pending.lane, enabled: true,
                   ...(pending.slot ? {slot: pending.slot} : {})};
    return {blocks: there ? all.map(b => b === there ? {...b, ...shown} : b) : all.concat([shown]), settled: false};
  }
  return {blocks: all, settled: true};
}

// ---- after an add, the new block is the picked one (Nick, 2026-11-24) -------------------------------------------
// The block an add asked for, once a reading shows it at its place with the model asked for (a capture: NAM's engine
// with that slot; an IR: the IR block with that IR), else null. The add is asked only on an empty place.
export function workbenchAdded(blocks, add, namEngine) {
  if (!add) return null;
  const model = add.slot && !add.symbol ? namEngine : add.symbol;
  return (Array.isArray(blocks) ? blocks : []).find(b => b && b.dsp === add.dsp && /^block\d{1,2}$/.test(b.id) && b.position === add.place &&
    b.path === add.lane && b.model === model && (!add.slot || b.slot === add.slot)) || null;
}
