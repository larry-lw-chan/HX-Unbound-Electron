// The desktop app's native menus. Plain objects, so node --test can check the shape without a running Electron.

import type { MenuItemConstructorOptions } from "electron";

export interface MenuActions {
  importNam(): unknown;
  importNamFolder(): unknown;
  openNative(): unknown;
  importJson(): unknown;
  exportPreset(): unknown;
  exportHls(): unknown;
  backupCreate(): unknown;
  backupExtract(): unknown;
  backupRestore(): unknown;
  tuner(): unknown;
  toneKey(): unknown;
  catalog(): unknown;
  revealData(): unknown;
  nextPreset(): unknown;
  reloadFloor(): unknown;
  openDocs(): unknown;
  openProject(): unknown;
  checkUpdates(): unknown;
  commandCenter(): unknown;
  globalEq(): unknown;
  favorites(): unknown;
  importPresetsFile(): unknown;
  importSetlistFile(): unknown;
  importBundleFile(): unknown;
  exportPresetsFile(): unknown;
  exportSetlistFile(): unknown;
  exportBundleFile(): unknown;
}

export const MENU_ACTION_NAMES = [
  "importNam",
  "importNamFolder",
  "openNative",
  "importJson",
  "exportPreset",
  "exportHls",
  "backupCreate",
  "backupExtract",
  "backupRestore",
  "tuner",
  "toneKey",
  "catalog",
  "revealData",
  "nextPreset",
  "reloadFloor",
  "openDocs",
  "openProject",
  "checkUpdates",
  "commandCenter",
  "globalEq",
  "favorites",
  "importPresetsFile",
  "importSetlistFile",
  "importBundleFile",
  "exportPresetsFile",
  "exportSetlistFile",
  "exportBundleFile",
] as const;

export type MenuActionName = (typeof MENU_ACTION_NAMES)[number];

export interface MenuBuilderOptions {
  actions: MenuActions;
  isMac: boolean;
  devTools: boolean;
  appName: string;
}

type MenuItem = MenuItemConstructorOptions;

export class MenuBuilder {
  private readonly actions: MenuActions;
  private readonly isMac: boolean;
  private readonly devTools: boolean;
  private readonly appName: string;

  /** Initializes the MenuBuilder instance and its dependencies. */
  constructor({ actions, isMac, devTools, appName }: MenuBuilderOptions) {
    this.actions = actions;
    this.isMac = isMac;
    this.devTools = devTools;
    this.appName = appName;
  }

  /** Implements the `build` operation. */
  build(): MenuItem[] {
    return [
      ...(this.isMac ? [this.appMenu()] : []),
      this.fileMenu(),
      this.editMenu(),
      this.workbenchMenu(),
      this.viewMenu(),
      this.windowMenu(),
      this.helpMenu(),
    ];
  }

  /** Implements the `item` helper in the menu builder module. */
  private item(label: string, action: MenuActionName, extra: Partial<MenuItem> = {}): MenuItem {
    return {
      label,
      /** Implements the `click` helper in the menu builder module. */
      click: () => {
        void this.actions[action]();
      },
      ...extra,
    };
  }

  /** Implements the `separator` helper in the menu builder module. */
  private separator(): MenuItem {
    return { type: "separator" };
  }

  /** Implements the `appMenu` helper in the menu builder module. */
  private appMenu(): MenuItem {
    return {
      label: this.appName,
      submenu: [
        { role: "about" },
        this.separator(),
        { role: "services" },
        this.separator(),
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        this.separator(),
        { role: "quit" },
      ],
    };
  }

  /** Implements the `fileMenu` helper in the menu builder module. */
  private fileMenu(): MenuItem {
    return {
      label: "File",
      submenu: [
        this.item("Import NAM Captures…", "importNam"),
        this.item("Import a Folder of NAM Captures…", "importNamFolder"),
        this.separator(),
        this.item("Open Helix File (HLX, HLS, HLB)…", "openNative"),
        this.item("Import Preset JSON…", "importJson"),
        this.item("Export Preset JSON…", "exportPreset", { accelerator: "CmdOrCtrl+S" }),
        this.item("Export Helix File…", "exportHls"),
        this.separator(),
        this.item("Import Setlist (HLS)…", "importSetlistFile"),
        this.item("Import Bundle (HLB)…", "importBundleFile"),
        this.item("Import Presets (HLX)…", "importPresetsFile"),
        this.item("Export Setlist (HLS)…", "exportSetlistFile"),
        this.item("Export Bundle (HLB)…", "exportBundleFile"),
        this.item("Export Preset (HLX)…", "exportPresetsFile"),
        this.separator(),
        this.item("Create Backup (HXB)…", "backupCreate"),
        this.item("Extract Backup…", "backupExtract"),
        this.item("Restore Backup…", "backupRestore"),
        this.separator(),
        this.item("Reload From Helix Floor", "reloadFloor"),
        this.separator(),
        this.isMac ? { role: "close" } : { role: "quit" },
      ],
    };
  }

  /** Implements the `editMenu` helper in the menu builder module. */
  private editMenu(): MenuItem {
    return {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        this.separator(),
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    };
  }

  /** Implements the `workbenchMenu` helper in the menu builder module. */
  private workbenchMenu(): MenuItem {
    return {
      label: "Workbench",
      submenu: [
        this.item("Tuner", "tuner", { accelerator: "CmdOrCtrl+T" }),
        this.separator(),
        this.item("Command Center…", "commandCenter", { accelerator: "CmdOrCtrl+Shift+M" }),
        this.item("Global EQ…", "globalEq", { accelerator: "CmdOrCtrl+Shift+G" }),
        this.item("Favorites…", "favorites", { accelerator: "CmdOrCtrl+Shift+F" }),
        this.separator(),
        this.item("Catalog…", "catalog"),
        this.item("TONE3000 Publishable Key…", "toneKey"),
        this.item("Reveal Data Folder", "revealData"),
        this.separator(),
        this.item("Switch Demo Preset", "nextPreset"),
      ],
    };
  }

  /** Implements the `viewMenu` helper in the menu builder module. */
  private viewMenu(): MenuItem {
    return {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        this.separator(),
        { role: "togglefullscreen" },
        ...(this.devTools
          ? [
              this.separator(),
              { role: "reload" as const },
              { role: "forceReload" as const },
              { role: "toggleDevTools" as const },
            ]
          : []),
      ],
    };
  }

  /** Implements the `windowMenu` helper in the menu builder module. */
  private windowMenu(): MenuItem {
    return {
      label: "Window",
      submenu: this.isMac
        ? [{ role: "minimize" }, { role: "zoom" }, this.separator(), { role: "front" }]
        : [{ role: "minimize" }, { role: "close" }],
    };
  }

  /** Implements the `helpMenu` helper in the menu builder module. */
  private helpMenu(): MenuItem {
    return {
      label: "Help",
      submenu: [
        this.item("Check for Updates…", "checkUpdates"),
        this.separator(),
        this.item("HX Edit Unbound Documentation", "openDocs"),
        this.item("HX Edit Unbound on GitHub", "openProject"),
        ...(this.isMac ? [] : [this.separator(), { role: "about" as const }]),
      ],
    };
  }
}

/** Compatibility helper for the menu-shape tests. */
export function buildTemplate(options: MenuBuilderOptions): MenuItemConstructorOptions[] {
  return new MenuBuilder(options).build();
}
