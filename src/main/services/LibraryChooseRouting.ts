// Maps the page's file-dialog choice kinds onto the library dialog operation that serves them. The
// parity kinds reuse the existing Helix-file dialogs; favourites go through their own file handlers.

export type LibraryChooseRoute =
  | "nam"
  | "namFolder"
  | "picture"
  | "export"
  | "exportPreset"
  | "exportHls"
  | "openNative"
  | "favourites"
  | "presetFiles"
  | "unavailable"
  | "none";

const ROUTES: Record<string, LibraryChooseRoute> = {
  nam: "nam",
  namFolder: "namFolder",
  picture: "picture",
  export: "export",
  exportPreset: "presetFiles",
  exportSetlist: "presetFiles",
  exportBundle: "presetFiles",
  importPresets: "presetFiles",
  importSetlist: "presetFiles",
  importBundle: "presetFiles",
  backup: "unavailable",
  extractBackup: "unavailable",
  restoreBackup: "unavailable",
  exportFavourite: "favourites",
  favExport: "favourites",
  exportFavourites: "favourites",
  importFavourites: "favourites",
};

/** Returns the operation that serves a choose kind, or "none" for an unknown kind. */
export function chooseRoute(kind: string): LibraryChooseRoute {
  return ROUTES[kind] ?? "none";
}
