// The File menu's preset-file dialogs: choose the .hlx/.hls/.hlb files to import, or where to save
// an export. The chosen request is handed back to the page, which asks the live session's files
// action to do the job — the dialog itself never touches a preset or the Floor.

import type { LibraryChoice } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { PresetFileRequest } from "../../shared/types/floorFiles";
import type { DialogAdapter } from "./LibraryDialogTypes";

/** How one import kind's files are chosen. */
const IMPORT_FILTERS = {
  importSetlist: { name: "Helix setlist", extensions: ["hls"] },
  importBundle: { name: "Helix bundle", extensions: ["hlb"] },
  importPresets: { name: "Helix presets", extensions: ["hlx"] },
} as const;

/** The default file name of one export kind. */
const EXPORT_NAMES = {
  exportPreset: { name: "preset.hlx", label: "Helix preset", extensions: ["hlx"] },
  exportSetlist: { name: "setlist.hls", label: "Helix setlist", extensions: ["hls"] },
  exportBundle: { name: "bundle.hlb", label: "Helix bundle", extensions: ["hlb"] },
} as const;

/** The request to import the files the player picked (empty when they cancelled). */
function importRequest(
  dialog: DialogAdapter,
  window: unknown,
  choice: LibraryChoice,
): Promise<PresetFileRequest | null> {
  const kind = choice.kind as keyof typeof IMPORT_FILTERS;
  const filter = IMPORT_FILTERS[kind];
  const properties = kind === "importPresets" ? ["openFile", "multiSelections"] : ["openFile"];
  return dialog
    .showOpenDialog(window, {
      title: `Import ${filter.name.toLowerCase()}`,
      properties,
      filters: [{ name: filter.name, extensions: [...filter.extensions] }],
    })
    .then((picked) =>
      picked.canceled || picked.filePaths.length === 0
        ? null
        : ({
            what: kind,
            paths: picked.filePaths,
          } as PresetFileRequest),
    );
}

/** The request to export to the file the player named (empty when they cancelled). */
function exportRequest(
  dialog: DialogAdapter,
  window: unknown,
  choice: LibraryChoice,
): Promise<PresetFileRequest | null> {
  const kind = choice.kind as keyof typeof EXPORT_NAMES;
  const named = EXPORT_NAMES[kind];
  return dialog
    .showSaveDialog(window, {
      title: `Export ${named.label.toLowerCase()}`,
      defaultPath: named.name,
      filters: [{ name: named.label, extensions: [...named.extensions] }],
    })
    .then((picked) => {
      if (picked.canceled || !picked.filePath) return null;
      const seen = choice.seen;
      return { what: kind, paths: [picked.filePath], ...(seen ? { seen } : {}) } as PresetFileRequest;
    });
}

/** Chooses the files for one preset-file dialog kind and hands the request back to the page. */
export async function choosePresetFileDialog(
  dialog: DialogAdapter,
  window: unknown,
  choice: LibraryChoice,
): Promise<ServerMessage[]> {
  const request =
    choice.kind in IMPORT_FILTERS
      ? await importRequest(dialog, window, choice)
      : await exportRequest(dialog, window, choice);
  return request ? [{ type: "fileChosen", request }] : [];
}
