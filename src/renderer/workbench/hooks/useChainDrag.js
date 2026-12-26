import { useCallback, useState } from 'react';

// The small state a block drag needs: what is being dragged, the point over which it hovers,
// and whether a move has started. The signal graph itself stays in workbench/logic/chain.js.
export function useChainDrag({onDrop} = {}) {
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const start = useCallback(item => { setDragging(item); setOver(null); }, []);
  const move = useCallback(spot => { if (dragging) setOver(spot); }, [dragging]);
  const end = useCallback((spot = over) => {
    const item = dragging;
    setDragging(null); setOver(null);
    if (item && spot && onDrop) onDrop(item, spot);
    return item;
  }, [dragging, over, onDrop]);
  const cancel = useCallback(() => { setDragging(null); setOver(null); }, []);
  return {dragging, over, start, move, end, cancel};
}
