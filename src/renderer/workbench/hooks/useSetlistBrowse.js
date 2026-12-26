import { useWorkbench } from '../WorkbenchContext.jsx';

// Looking at another setlist without loading it: the engine owns the list, its read state and
// the return-to-loaded-setlist rule. This is the component-facing command surface.
export function useSetlistBrowse() {
  const {actions} = useWorkbench();
  return {
    look: index => actions.lookAtSetlist && actions.lookAtSetlist(index),
    retry: setlist => actions.retrySetlist && actions.retrySetlist(setlist),
  };
}
