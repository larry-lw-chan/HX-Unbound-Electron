// The File menu's backup dialogs: choose where a new .hxb goes, which one to extract and where, or which
// one to restore. The chosen paths are handed back to the page, which asks the live session's backup
// action — the dialog itself never reads or writes a Floor.

import type { LibraryChoice } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { BackupRequest } from "../../shared/types/floorFiles";
import type { DialogAdapter } from "./LibraryDialogTypes";

const FILTER = [{ name: "Helix Floor backup", extensions: ["hxb"] }];

/** Reads one chosen .hxb path, or null when the dialog was cancelled. */
function openBackupPath(dialog: DialogAdapter, window: unknown, title: string): Promise<string | null> {
  return dialog
    .showOpenDialog(window, { title, properties: ["openFile"], filters: FILTER })
    .then((picked) => (picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0] || null));
}

/** Answers a backup dialog kind with the request the page then passes to the backup action. */
export async function chooseBackupDialog(
  dialog: DialogAdapter,
  window: unknown,
  choice: LibraryChoice,
): Promise<ServerMessage[]> {
  if (choice.kind === "backup") {
    const picked = await dialog.showSaveDialog(window, {
      title: "Create a Floor backup",
      defaultPath: "floor-backup.hxb",
      filters: FILTER,
    });
    if (picked.canceled || !picked.filePath) return [];
    return [{ type: "backupChosen", request: { what: "create", path: picked.filePath } as BackupRequest }];
  }
  const path = await openBackupPath(
    dialog,
    window,
    choice.kind === "extractBackup" ? "Choose the backup to extract" : "Choose the backup to restore",
  );
  if (!path) return [];
  if (choice.kind === "restoreBackup") return [{ type: "backupChosen", request: { what: "preview", path } }];
  const folder = await dialog.showOpenDialog(window, {
    title: "Choose a folder to extract the backup into",
    properties: ["openDirectory", "createDirectory"],
  });
  if (folder.canceled || folder.filePaths.length === 0) return [];
  return [
    {
      type: "backupChosen",
      request: { what: "extract", path, folder: folder.filePaths[0] as string } as BackupRequest,
    },
  ];
}
