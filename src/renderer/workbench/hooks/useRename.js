import { useWorkbench } from '../WorkbenchContext.jsx';

// Preset and snapshot inline-rename state from the Workbench context UI (the engine evaluates
// the names and the limits; these bindings are what the feature components call).
export function useRename() {
  const {ui, actions} = useWorkbench();
  return {
    preset: ui.presetRename || null,
    snapshot: ui.snapshotRename || null,
    beginPreset: () => actions.beginPresetRename && actions.beginPresetRename(),
    finishPreset: value => actions.finishPresetRename && actions.finishPresetRename(value),
    cancelPreset: () => actions.cancelPresetRename && actions.cancelPresetRename(),
    beginSnapshot: index => actions.beginSnapshotRename && actions.beginSnapshotRename(index),
    finishSnapshot: value => actions.finishSnapshotRename && actions.finishSnapshotRename(value),
    cancelSnapshot: () => actions.cancelSnapshotRename && actions.cancelSnapshotRename(),
  };
}
