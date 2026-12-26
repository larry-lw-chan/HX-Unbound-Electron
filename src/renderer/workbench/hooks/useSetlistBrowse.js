import { useCallback, useState } from 'react';

// Looking at another setlist without loading it. The page's settle/revert rules are pure and
// remain in workbench/logic/setlists.js.
export function useSetlistBrowse({current = null, onSettle} = {}) {
  const [looking, setLooking] = useState(null);
  const look = useCallback(index => setLooking(index), []);
  const settle = useCallback(() => {
    const index = looking;
    setLooking(null);
    if (onSettle) onSettle(index);
    return index;
  }, [looking, onSettle]);
  const back = useCallback(() => setLooking(current), [current]);
  const now = looking ?? current;
  return {looking, now, look, settle, back};
}
