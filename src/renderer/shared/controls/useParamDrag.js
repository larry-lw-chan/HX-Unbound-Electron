// Pointer, wheel and keyboard handling for a block parameter, plus the short-lived value that
// keeps a control from jumping back to HX Edit's last reading while a drag is in flight.

import { useEffect, useReducer, useRef } from 'react';
import { clamp, ownValueAt as ownValueAtPure, positions, shown, turn } from './format.js';

// A small stateful helper used both by the React controls and (during the migration) by the
// remaining page code. The held map belongs to the page, so every control sees the same values.
export function createParamTools({ getCatalog, getState, ask, slotLabel, held = new Map() }) {
  const catalog = () => getCatalog() || {};
  const state = () => getState() || {};
  const valueOf = key => {
    const mine = held.get(key);
    if (mine && (mine.until === 0 || Date.now() < mine.until)) return mine.value;
    return (state().values || {})[key];
  };
  const setValue = (block, key, value, phase) => {
    held.set(key, {value, until: phase === 'begin' || phase === 'move' ? 0 : Date.now() + 600});
    ask('set', {dsp: block.dsp, id: block.id, key, value, phase});
  };
  const synced = p => !!(p.sync && valueOf(p.sync.switch) === true);
  const notes = () => ((catalog().controls && catalog().controls.sync_note) || {}).format || [];
  const shownValue = (p, v) => shown(catalog(), p, v, slotLabel);
  const text = p => {
    if (synced(p)) {
      const note = valueOf(p.sync.note);
      return typeof note === 'number' ? notes()[Math.round(note) - (p.sync.min || 0)] || '' : '';
    }
    return shownValue(p, valueOf(p.id));
  };
  // What a dial turns right now: its own value, or the note when it follows the tempo. Whole steps
  // for a list of positions, a note or a whole-number value.
  const turning = p => {
    if (synced(p)) return {key: p.sync.note, min: p.sync.min, max: p.sync.min + notes().length - 1, whole: true};
    return {key: p.id, min: p.min, max: p.max, whole: p.kind === 'steps' || p.whole === true};
  };
  const position = p => {
    const t = turning(p), v = valueOf(t.key);
    if (typeof v !== 'number') return 0;
    return t.whole ? clamp((v - t.min) / Math.max(1, t.max - t.min)) : turn(p, v);
  };
  const ownValueAt = (p, x) => ownValueAtPure(p, x);
  const valueAt = (p, x) => {
    if (!synced(p)) return ownValueAt(p, x);
    const t = turning(p);
    return t.min + Math.round(clamp(x) * (t.max - t.min));
  };

  const wireControl = (el, p, block, redraw) => {
    // A control changes the block as HX Edit's sliders do: the '.lever' (a switch) flips with a
    // click, the '.dial' turns with a vertical drag, the wheel or the arrow keys, and goes back
    // to its default with a double-click; a '.sync' button makes a time follow the tempo.
    // A '.track' (the Workbench's Classic+ sliders) is the same control laid flat.
    const lever = el.querySelector('.lever'), dial = el.querySelector('.dial, .track'), sync = el.querySelector('.sync');
    const across = !!dial && dial.classList.contains('track');
    const along = e => { const r = dial.getBoundingClientRect(); return (e.clientX - r.left) / Math.max(1, r.width); };
    if (sync) sync.onclick = () => { setValue(block, p.sync.switch, !synced(p), 'single'); redraw(); };
    if (lever) {
      lever.onclick = () => {
        const now = valueOf(p.id);
        setValue(block, p.id, typeof now === 'number' ? (now === p.max ? p.min : p.max) : now !== true, 'single');
        redraw();
      };
      return;
    }
    let from = null, last = null, waiting = false, nudging = null;
    const push = (value, phase) => { last = value; setValue(block, turning(p).key, value, phase); redraw(); };
    // A press alone changes nothing (and a double-click is two of them): the drag begins with its first change.
    dial.onpointerdown = e => {
      if (e.button !== 0) return;
      try { dial.setPointerCapture(e.pointerId); } catch (_) { /* a pointer that is already gone */ }
      from = {y: e.clientY, x: position(p), moved: false}; last = valueAt(p, from.x); el.classList.add('live');
      if (across) dial.onpointermove(e);                    // (a press on the track goes there: a change of its own)
    };
    dial.onpointermove = e => {
      if (!from) return;
      const value = valueAt(p, across ? along(e) : from.x + (from.y - e.clientY) / (e.shiftKey ? 900 : 190));
      if (value === last) return;
      if (!from.moved) { from.moved = true; setValue(block, turning(p).key, last, 'begin'); }
      last = value; held.set(turning(p).key, {value, until: 0}); redraw();
      if (waiting) return;                                  // one message a frame is plenty
      waiting = true;
      requestAnimationFrame(() => { waiting = false; if (from) setValue(block, turning(p).key, last, 'move'); });
    };
    dial.onpointerup = dial.onpointercancel = () => {
      if (!from) return;
      const moved = from.moved;
      from = null; el.classList.remove('live');
      if (moved) push(last, 'end');
    };
    // The wheel and the arrow keys: a run of small steps is one drag for HX Edit's undo.
    const nudge = (direction, fine) => {
      const t = turning(p), step = t.whole ? 1 / Math.max(1, t.max - t.min) : fine ? .002 : .01;
      const value = valueAt(p, position(p) + direction * step);
      if (nudging === null) push(valueAt(p, position(p)), 'begin'); else clearTimeout(nudging);
      push(value, 'move');
      nudging = setTimeout(() => { nudging = null; push(last, 'end'); }, 350);
    };
    // (not a slider's track: in a list of them the wheel scrolls the list, a change by a passing wheel would be unasked)
    if (!across) dial.onwheel = e => { e.preventDefault(); if (!from) nudge(e.deltaY < 0 ? 1 : -1, e.shiftKey); };
    dial.onkeydown = e => {
      if (['ArrowUp', 'ArrowRight'].includes(e.key)) nudge(1, e.shiftKey);
      else if (['ArrowDown', 'ArrowLeft'].includes(e.key)) nudge(-1, e.shiftKey);
      else return;
      e.preventDefault();
    };
    dial.ondblclick = () => { if (!synced(p) && typeof p.default === 'number') push(p.default, 'single'); };
  };

  return {
    held, valueOf, setValue, synced, notes, positions: p => positions(catalog(), p),
    shown: shownValue, turn, text, turning, position, ownValueAt, valueAt, wireControl,
  };
}

// React hook used by ParamControl. The hook owns the held map and reattaches the same pointer /
// wheel / key behaviour to the rendered element. Display values are derived on each React render.
export function useParamDrag({catalog, state, ask, param, block, slotLabel, valueOfValue}) {
  const held = useRef(null);
  if (!held.current) held.current = new Map();
  const elRef = useRef(null);
  const latest = useRef({});
  latest.current = {catalog, state, ask, param, block, slotLabel};
  const [, redraw] = useReducer(x => x + 1, 0);
  const toolsRef = useRef(null);
  if (!toolsRef.current) {
    toolsRef.current = createParamTools({
      getCatalog: () => latest.current.catalog,
      getState: () => latest.current.state,
      ask: (...args) => latest.current.ask(...args),
      slotLabel: v => latest.current.slotLabel && latest.current.slotLabel(v),
      held: held.current,
    });
  }
  const tools = toolsRef.current;
  const blockKey = block ? `${block.dsp}|${block.id}` : '';
  useEffect(() => {
    held.current.clear();
    redraw();
  }, [blockKey]);
  useEffect(() => {
    const el = elRef.current;
    if (!el || !param || !block) return undefined;
    tools.wireControl(el, param, block, redraw);
    return () => {
      for (const node of el.querySelectorAll('.lever, .dial, .track, .sync')) {
        node.onclick = node.onpointerdown = node.onpointermove = node.onpointerup = node.onpointercancel = null;
        node.onwheel = node.onkeydown = node.ondblclick = null;
      }
    };
  }, [param && param.id, blockKey, param && param.sync && param.sync.switch, tools]);
  return {
    ref: elRef,
    valueOf: key => tools.valueOf(key),
    value: valueOfValue !== undefined ? valueOfValue : (param ? tools.valueOf(param.id) : undefined),
    text: param ? tools.text(param) : '',
    position: param ? tools.position(param) : 0,
    synced: param ? tools.synced(param) : false,
    notes: tools.notes(),
    tools,
    redraw,
  };
}
