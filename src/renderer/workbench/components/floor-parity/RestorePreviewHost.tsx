// Mount point for the restore preview dialog: reads the restorePreview server snapshot, shows the
// part/unit chooser, sends the chosen parts on confirm and clears the preview either way.

import { useWorkbenchRuntime, useWorkbenchStore } from "../../WorkbenchContext";
import RestoreDialog, { type RestorePreview } from "./RestoreDialog";

/** Shows the restore preview dialog while the server snapshot holds one. */
export default function RestorePreviewHost() {
  const { ask, store } = useWorkbenchRuntime();
  const restore = useWorkbenchStore((state) => state.server.restorePreview ?? null);
  if (!restore) return null;
  /** Clears the preview so the dialog closes before the chosen restore starts. */
  const dismiss = (): void => {
    store.getState().applyServerMessage({ type: "restorePreview", restore: null });
  };
  return (
    <RestoreDialog
      preview={restore as unknown as RestorePreview}
      onCancel={dismiss}
      onConfirm={(parts) => {
        dismiss();
        ask("backup", { what: "restore", path: restore.path, parts });
      }}
    />
  );
}
