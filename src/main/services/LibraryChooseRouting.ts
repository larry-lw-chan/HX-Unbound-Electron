// Maps the page's file-dialog choice kinds onto the library dialog operation that serves them. The
// parity kinds reuse the existing Helix-file dialogs; backup and favourite kinds await their handlers.

export type LibraryChooseRoute =
  "nam" | "namFolder" | "picture" | "export" | "exportPreset" | "exportHls" | "openNative" | "unavailable" | "none";

const ROUTES: Record<string, LibraryChooseRoute> = {
  nam: "nam",
  namFolder: "namFolder",
  picture: "picture",
  export: "export",
  exportPreset: "exportPreset",
  exportSetlist: "exportHls",
  exportBundle: "exportHls",
  importPreset: "openNative",
  importPresets: "openNative",
  importSetlist: "openNative",
  importBundle: "openNative",
  backup: "unavailable",
  extractBackup: "unavailable",
  restoreBackup: "unavailable",
  exportFavourite: "unavailable",
  favExport: "unavailable",
  exportFavourites: "unavailable",
  importFavourites: "unavailable",
};

/** Returns the operation that serves a choose kind, or "none" for an unknown kind. */
export function chooseRoute(kind: string): LibraryChooseRoute {
  return ROUTES[kind] ?? "none";
}
