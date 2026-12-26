import { useEffect, useRef, useState } from 'react';

// Pointer dragging for the Workbench signal chain: a block to any place, or the split / mixer
// along lane A. The hook owns the transient drag state; a drop is reported by its callbacks.
export function useChainDrag({onMove, onMoveNode}) {
  const [drag, setDrag] = useState(null);
  const session = useRef(null);
  const justDragged = useRef(false);
  const latest = useRef({});
  latest.current = {onMove, onMoveNode};

  const cleanup = () => {
    const s = session.current;
    if (!s) return;
    removeEventListener('pointermove', s.move);
    removeEventListener('pointerup', s.up);
    removeEventListener('pointercancel', s.up);
    session.current = null;
  };
  useEffect(() => cleanup, []);

  const start = (event, kind, payload) => {
    if (event.button !== 0) return;
    const startX = event.clientX, startY = event.clientY;
    const s = {kind, payload, startX, startY, active: false, target: null};
    const move = e => {
      if (!s.active) {
        if (kind === 'block') {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) < 7) return;
        } else if (Math.abs(e.clientX - startX) < 5) return;
        s.active = true;
        s.grabX = kind === 'block' ? Math.max(0, Math.min(92, startX - (s.payload.tile?.getBoundingClientRect().left || startX))) : 0;
        s.grabY = kind === 'block' ? Math.max(0, Math.min(92, startY - (s.payload.tile?.getBoundingClientRect().top || startY))) : 0;
      }
      if (kind === 'block') {
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const slot = under && under.closest ? under.closest('.slot.spot') : null;
        const target = slot && slot.dataset.place !== undefined
          ? {dsp: Number(slot.dataset.dsp), lane: Number(slot.dataset.lane), place: Number(slot.dataset.place)} : null;
        s.target = target;
        setDrag({kind: 'block', block: s.payload.block, x: e.clientX, y: e.clientY,
          grabX: s.grabX, grabY: s.grabY, target});
      } else {
        setDrag({kind: 'node', which: s.payload.which, dsp: s.payload.dsp});
      }
    };
    const up = e => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
        session.current = null;
      setDrag(null);
      if (!s.active) return;
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
      if (kind === 'block') {
        if (s.target && latest.current.onMove) latest.current.onMove(s.payload.block, s.target);
      } else {
        const {dsp, id, grid, gaps} = s.payload;
        if (grid && gaps && gaps.length) {
          const box = grid.getBoundingClientRect(), step = Number(grid.dataset.step) || box.width / 8;
          const x = e.clientX - box.left;
          const gap = gaps.reduce((best, candidate) => Math.abs(candidate * step - x) < Math.abs(best * step - x) ? candidate : best, gaps[0]);
          if (latest.current.onMoveNode) latest.current.onMoveNode(dsp, id, gap);
        }
      }
    };
    s.move = move; s.up = up;
    session.current = s;
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };

  const beginBlock = (event, block) => start(event, 'block', {block, tile: event.currentTarget});
  const beginNode = (event, p, which) => {
    const grid = event.currentTarget.closest('.grid8');
    const block = which === 'split' ? p.split : p.join;
    start(event, 'node', {dsp: p.dsp, id: which, grid, gaps: block && block.gaps || [], which});
  };
  return {drag, beginBlock, beginNode, justDragged};
}
