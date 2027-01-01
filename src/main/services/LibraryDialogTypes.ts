// The Workbench file dialog shapes and the library service contract; free of Electron imports for node --test.

import type { DropRequest, LibraryChoice } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";

export interface FileFilter {
  name: string;
  extensions: string[];
}
export interface OpenDialogOptions {
  title?: string;
  properties?: string[];
  filters?: FileFilter[];
}
export interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}
export interface DialogAdapter {
  showOpenDialog(window: unknown, options: OpenDialogOptions): Promise<{ canceled: boolean; filePaths: string[] }>;
  showSaveDialog(window: unknown, options: SaveDialogOptions): Promise<{ canceled: boolean; filePath?: string }>;
}
export interface NativeImageLike {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  resize(options: { width: number; height: number; quality?: string }): NativeImageLike;
  toPNG(): Buffer;
}
export interface NativeImageAdapter {
  createFromPath(file: string): NativeImageLike;
}
export interface LibraryOptions {
  dialog: DialogAdapter;
  nativeImage: NativeImageAdapter;
  baseUrl: string;
  window?: unknown;
  fetchImpl?: typeof fetch;
}
/** The parity file-dialog kinds the library service accepts through its `choose` entry point. */
export type ParityDialogKind = Extract<
  LibraryChoice["kind"],
  | "backup"
  | "extractBackup"
  | "restoreBackup"
  | "importPreset"
  | "importPresets"
  | "importSetlist"
  | "importBundle"
  | "exportPreset"
  | "exportSetlist"
  | "exportBundle"
  | "exportFavourite"
  | "favExport"
  | "exportFavourites"
  | "importFavourites"
>;

export interface ILibraryDialogService {
  choose(choice: LibraryChoice): Promise<ServerMessage[]>;
  importDropped(request: DropRequest): Promise<ServerMessage[]>;
  exportPreset(): Promise<ServerMessage[]>;
  importJson(): Promise<ServerMessage[]>;
  openNative(): Promise<ServerMessage[]>;
  exportHls(): Promise<ServerMessage[]>;
  collectNam(folder: string, found?: string[], limit?: number): Promise<string[]>;
  uploadNamFiles(filePaths: string[]): Promise<ServerMessage[]>;
  importNamFolder(): Promise<ServerMessage[]>;
  exportCapture(id: string): Promise<ServerMessage[]>;
}
