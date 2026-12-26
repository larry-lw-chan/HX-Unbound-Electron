import { useCallback, useState } from 'react';

// Unsaved mark, preview hold, and save confirmation. The pure decisions are in
// workbench/logic/save-state.js; this hook only remembers what the open page is doing.
export function useSaveFlow({ask, word = ''} = {}) {
  const [mark, setMark] = useState({word, undoAt: null});
  const [holding, setHolding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const markDirty = useCallback(undoAt => setMark(old => ({...old, word, undoAt})), [word]);
  const markSaved = useCallback(() => { setMark({word, undoAt: null}); setHolding(false); }, [word]);
  const save = useCallback(then => {
    if (!confirming) { setConfirming(true); return; }
    setConfirming(false); setHolding(true);
    ask?.('save');
    if (then) then();
  }, [ask, confirming]);
  return {mark, holding, confirming, markDirty, markSaved, save, cancel: () => setConfirming(false)};
}
