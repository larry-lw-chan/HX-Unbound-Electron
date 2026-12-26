import { useWorkbench } from '../WorkbenchContext.jsx';

// The save flow's page-side state (unsaved mark, confirmation, a held save) is computed by the
// engine and published as context UI; the commands stay the engine's action object.
export function useSaveFlow() {
  const {ui, actions} = useWorkbench();
  const bar = ui.presetBar || {};
  return {
    save: () => actions.savePreset && actions.savePreset(),
    unsaved: !!bar.edited,
    holding: !!bar.holding,
    saveLabel: bar.saveLabel || 'Save',
  };
}
