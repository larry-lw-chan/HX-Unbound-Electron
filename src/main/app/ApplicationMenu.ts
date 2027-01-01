// Builds the Application menu's action table from the window, library and shell ports.

import type { Shell } from "electron";

import type { MenuAction } from "../../shared/ipc/contracts";
import type { ServerMessage } from "../../shared/protocol/messages";
import type { ILibraryDialogService } from "../services/LibraryDialogService";
import { notice } from "../services/libraryFiles";
import type { IPathResolver } from "../services/PathResolver";
import { openWebExternal, revealDataFolder } from "./ApplicationShell";
import type { MenuActions } from "./MenuBuilder";

export interface ApplicationMenuDeps {
  getLibrary(): ILibraryDialogService | null;
  showCatalog(): Promise<void> | void;
  sendPageAction(action: MenuAction): Promise<void> | void;
  openKeyWindow(): void;
  sendMessages(messages: ServerMessage[]): ServerMessage[];
  paths: IPathResolver;
  shell: Pick<Shell, "openExternal" | "openPath">;
  docsUrl: string;
  projectUrl: string;
}

/** Implements the `libraryReader` helper in the application menu module. */
function libraryReader(deps: ApplicationMenuDeps): () => ILibraryDialogService {
  return () => {
    const library = deps.getLibrary();
    if (!library) throw new Error("The library is not ready.");
    return library;
  };
}

/** Implements the `messageSender` helper in the application menu module. */
function messageSender(deps: ApplicationMenuDeps): (work: () => Promise<ServerMessage[]>) => Promise<ServerMessage[]> {
  return (work) =>
    Promise.resolve()
      .then(work)
      .then((messages) => deps.sendMessages(messages))
      .catch((error) => deps.sendMessages(notice((error as Error).message)));
}

/** Implements the `applicationMenuActions` helper in the application menu module. */
export function applicationMenuActions(deps: ApplicationMenuDeps): MenuActions {
  const library = libraryReader(deps);
  const tool = messageSender(deps);
  return {
    /** Imports the NAM. */
    importNam: () => tool(() => library().choose({ kind: "nam" })),
    /** Imports the NAM folder. */
    importNamFolder: () => tool(() => library().choose({ kind: "namFolder" })),
    /** Opens the native. */
    openNative: () => tool(() => library().openNative()),
    /** Imports the JSON. */
    importJson: () => tool(() => library().importJson()),
    /** Exports the preset. */
    exportPreset: () => tool(() => library().exportPreset()),
    /** Exports the hls. */
    exportHls: () => tool(() => library().exportHls()),
    /** Asks the page for a whole-Floor backup file. */
    backupCreate: () => deps.sendPageAction("backupCreate"),
    /** Asks the page to extract a backup. */
    backupExtract: () => deps.sendPageAction("backupExtract"),
    /** Asks the page to restore a backup. */
    backupRestore: () => deps.sendPageAction("backupRestore"),
    /** Implements the `tuner` helper in the application menu module. */
    tuner: () => deps.sendPageAction("tuner"),
    /** Returns the tone key. */
    toneKey: () => deps.openKeyWindow(),
    /** Shows the managed catalog status and import action. */
    catalog: () => deps.showCatalog(),
    /** Implements the `revealData` helper in the application menu module. */
    revealData: () => revealDataFolder(deps.paths, deps.shell),
    /** Implements the `nextPreset` helper in the application menu module. */
    nextPreset: () => deps.sendPageAction("nextPreset"),
    /** Implements the `reloadFloor` helper in the application menu module. */
    reloadFloor: () => deps.sendPageAction("reloadFloor"),
    /** Opens the docs. */
    openDocs: () => openWebExternal(deps.shell, deps.docsUrl),
    /** Opens the project. */
    openProject: () => openWebExternal(deps.shell, deps.projectUrl),
    /** Asks the page to run the Check for Updates action. */
    checkUpdates: () => deps.sendPageAction("checkUpdates"),
    /** Asks the page to open the Command Center panel. */
    commandCenter: () => deps.sendPageAction("commandCenter"),
    /** Asks the page to open the Global EQ panel. */
    globalEq: () => deps.sendPageAction("globalEq"),
    /** Asks the page to open the Favorites panel. */
    favorites: () => deps.sendPageAction("favorites"),
    /** Asks the page to choose preset files to import. */
    importPresetsFile: () => deps.sendPageAction("importPresetsFile"),
    /** Asks the page to choose the setlist file to import. */
    importSetlistFile: () => deps.sendPageAction("importSetlistFile"),
    /** Asks the page to choose the bundle file to import. */
    importBundleFile: () => deps.sendPageAction("importBundleFile"),
    /** Asks the page to choose where the loaded preset is exported. */
    exportPresetsFile: () => deps.sendPageAction("exportPresetsFile"),
    /** Asks the page to choose where the loaded setlist is exported. */
    exportSetlistFile: () => deps.sendPageAction("exportSetlistFile"),
    /** Asks the page to choose where the bundle is exported. */
    exportBundleFile: () => deps.sendPageAction("exportBundleFile"),
  };
}
