// The Electron app: lifecycle, backend startup, protocol serving, IPC registration, windows and menus. It owns no UI
// logic; every service it calls is injected through the composition root.

import { WebContentsView } from "electron";
import type { Event as ElectronEvent } from "electron";

import type { ApplicationOptions } from "./ApplicationOptions";
import { startApplicationSession } from "./ApplicationSession";
import { liveFixtureRequested } from "./LiveFixture";
import { applicationMenuActions } from "./ApplicationMenu";
import { CatalogBootstrap } from "./CatalogBootstrap";
import { CatalogDialog } from "./CatalogDialog";
import { MenuBuilder, type MenuActions } from "./MenuBuilder";
import { WindowManager } from "./WindowManager";
import { CatalogImporter } from "../services/catalog/CatalogImporter";
import { CatalogStore } from "../services/catalog/CatalogStore";
import { APP_ORIGIN, APP_SCHEME, AppProtocolService } from "../services/AppProtocolService";
import type { LiveSessionWorkerClient } from "../services/LiveSessionWorkerClient";
import type { DemoApiService } from "../services/DemoApiService";
import type { ILibraryDialogService, LibraryOptions } from "../services/LibraryDialogService";
import { LibraryDialogService } from "../services/LibraryDialogService";
import { FloorJobService } from "../services/floor/FloorJobService";
import { registerSettingsIpc } from "../ipc/FloorSettingsIpcController";
import { IpcRouter } from "../ipc/IpcRouter";
import { LibraryIpcController } from "../ipc/LibraryIpcController";
import { PresetIpcController } from "../ipc/PresetIpcController";
import { SessionIpcController } from "../ipc/SessionIpcController";
import { ToneKeyIpcController } from "../ipc/ToneKeyIpcController";
import { FloorJobIpcController } from "../ipc/FloorJobIpcController";
import { registerToneView } from "./ToneViewWiring";
import { resolveDevTools } from "./ApplicationFlags";

export type { ApplicationOptions };

export class Application {
  private readonly options: ApplicationOptions;
  private readonly windowManager: WindowManager;
  private readonly router: IpcRouter;
  private readonly devTools: boolean;
  private localApi: DemoApiService | null = null;
  private liveClient: LiveSessionWorkerClient | null = null;
  private bootConfig: unknown = null;
  private library: ILibraryDialogService | null = null;
  private quitting = false;
  private stopping = false;
  private catalog!: CatalogStore;
  private catalogDialog!: CatalogDialog;
  private catalogBootstrap!: CatalogBootstrap;
  private catalogGenerationId: string | null = null;
  /** The one long Floor job service; its progress messages go to the Workbench window. */
  readonly jobs: FloorJobService;

  /** Initializes the Application instance and its dependencies. */
  constructor(options: ApplicationOptions) {
    this.options = options;
    this.devTools = resolveDevTools(options);
    this.windowManager = new WindowManager({
      app: options.app,
      BrowserWindow: options.BrowserWindow,
      shell: options.shell,
      preloadPath: options.preloadPath,
      keyPreloadPath: options.keyPreloadPath,
      keyHtmlPath: options.keyHtmlPath,
      appOrigin: APP_ORIGIN,
      windowTitle: options.windowTitle,
      devTools: this.devTools,
      /** Implements the `log` helper in the application module. */
      log: (line) => this.options.logger.log(line),
    });
    this.createCatalog(options);
    this.jobs = new FloorJobService((message) => this.windowManager.sendMessages([message]));
    this.router = new IpcRouter({
      ipcMain: options.ipcMain,
      /** Returns the main window. */
      getMainWindow: () => this.windowManager.getMainWindow(),
      /** Returns the key window. */
      getKeyWindow: () => this.windowManager.getKeyWindow(),
    });
  }

  /** Build the managed catalog store, importer, native dialog flow and startup bootstrap. */
  private createCatalog(options: ApplicationOptions): void {
    const rendererRoot = options.paths.rendererRoot({ packaged: options.app.isPackaged });
    this.catalog = new CatalogStore({ root: options.catalogRoot, rendererRoot });
    const importer = new CatalogImporter({ store: this.catalog, rendererRoot });
    this.catalogDialog = new CatalogDialog({
      appName: options.appName,
      dialog: options.messageDialog,
      store: this.catalog,
      importer,
      sessionGenerationId: () => this.catalogGenerationId,
      onActivated: () => this.clearLegacyCatalogSetting(),
    });
    this.catalogBootstrap = new CatalogBootstrap({
      appName: options.appName,
      store: this.catalog,
      dialog: this.catalogDialog,
      configStore: options.configStore,
      paths: options.paths,
      env: options.env,
      platform: process.platform,
      logger: { log: (line) => this.options.logger.log(line) },
    });
  }

  /** Implements the `start` operation. */
  start(): void {
    this.options.protocol.registerSchemesAsPrivileged([
      {
        scheme: APP_SCHEME,
        privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
      },
    ]);
    const gotLock = this.options.app.requestSingleInstanceLock();
    if (!gotLock) {
      this.options.app.quit();
      return;
    }
    this.registerAppEvents();
    this.options.app
      .whenReady()
      .then(() => this.onReady())
      .catch((error) => this.showFatal(error));
  }

  /** Registers the app events. */
  private registerAppEvents(): void {
    const app = this.options.app;
    app.on("second-instance", () => this.windowManager.focusMain());
    app.on("window-all-closed", () => app.quit());
    app.on("before-quit", (event) => this.onBeforeQuit(event));
    app.on("activate", () => {
      if (!this.windowManager.getMainWindow() && this.localApi) this.createWorkbenchWindow();
    });
  }

  /** Handles the before quit event. */
  private onBeforeQuit(event: ElectronEvent): void {
    this.quitting = true;
    if (this.stopping) return;
    this.stopping = true;
    event.preventDefault();
    /** Implements the `finished` helper in the application module. */
    const finished = (): void => this.options.app.quit();
    /** Closes the live. */
    const closeLive = (): Promise<void> => {
      const client = this.liveClient;
      this.liveClient = null;
      return client ? client.close() : Promise.resolve();
    };
    void closeLive().then(finished, finished);
  }

  /** Handles the ready event. */
  private async onReady(): Promise<void> {
    this.options.app.setAboutPanelOptions({
      applicationName: this.options.appName,
      applicationVersion: this.options.app.getVersion(),
      version: `Electron ${process.versions.electron}`,
      credits: "The Workbench editor, in one app.",
    });
    try {
      if (!(await this.startSession())) return;
    } catch (error) {
      await this.showFatal(error);
      return;
    }
    this.handleProtocol();
    this.registerIpc();
    this.createWorkbenchWindow();
    this.installMenu();
  }

  /** A verified import makes the managed catalog authoritative; the saved legacy source is no longer kept. */
  private clearLegacyCatalogSetting(): void {
    const config = this.options.configStore.load();
    if (typeof config.resources !== "string") return;
    const { resources: _removed, ...rest } = config;
    this.options.configStore.save(rest);
  }

  /** Resolves the managed catalog, then starts the session. False means the user quit the catalog setup. */
  private async startSession(): Promise<boolean> {
    const catalog = await this.catalogBootstrap.resolve();
    if (!catalog) {
      this.quitting = true;
      this.options.app.quit();
      return false;
    }
    this.catalogGenerationId = catalog.snapshot?.generationId ?? null;
    const liveFixture = liveFixtureRequested(this.options.app.isPackaged, this.options.env);
    const started = await startApplicationSession(this.options, liveFixture, catalog);
    this.localApi = started.localApi;
    this.liveClient = started.liveClient;
    this.bootConfig = started.bootConfig;
    this.liveClient?.setMessageSink((messages) => this.windowManager.sendMessages(messages));
    return true;
  }

  /** Handles the protocol. */
  private handleProtocol(): void {
    if (!this.localApi) throw new Error("The Workbench session is not ready.");
    const service = new AppProtocolService({
      rendererRoot: this.options.paths.rendererPageRoot({ packaged: this.options.app.isPackaged }),
      bootConfig: this.bootConfig,
      localApi: this.localApi,
    });
    this.options.protocol.handle(APP_SCHEME, (request) => service.handle(request));
  }

  /** Registers the ipc. */
  private registerIpc(): void {
    this.router.register(new LibraryIpcController(() => this.library));
    this.router.register(new PresetIpcController(() => this.library));
    this.router.register(new SessionIpcController({ getLocalApi: () => this.localApi }));
    this.router.register(new ToneKeyIpcController(this.options.toneKey));
    registerSettingsIpc(this.router, this.windowManager, this.options);
    this.router.register(new FloorJobIpcController({ getJobs: () => this.jobs }));
    registerToneView(this.router, {
      newView: (webPreferences) => new WebContentsView({ webPreferences }),
      window: () => this.windowManager.getMainWindow(),
      send: (messages) => this.windowManager.sendMessages(messages),
      pick: (toneId) => void this.liveClient?.handle({ name: "tone", value: { do: "pick", toneId: Number(toneId) } }),
    });
  }

  /** Creates the workbench window. */
  private createWorkbenchWindow(): void {
    const window = this.windowManager.createWorkbenchWindow();
    const libraryOptions: LibraryOptions = {
      dialog: this.options.dialog,
      nativeImage: this.options.nativeImage,
      baseUrl: APP_ORIGIN,
      window,
    };
    if (this.localApi) libraryOptions.fetchImpl = this.demoFetch(this.localApi);
    this.library = new LibraryDialogService(libraryOptions);
  }

  /** Implements the `demoFetch` helper in the application module. */
  private demoFetch(api: DemoApiService): typeof fetch {
    return (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return api.handle(new Request(url, init));
    };
  }

  /** Installs the menu. */
  private installMenu(): void {
    const builder = new MenuBuilder({
      actions: this.menuActions(),
      isMac: process.platform === "darwin",
      devTools: this.devTools,
      appName: this.options.appName,
    });
    this.options.Menu.setApplicationMenu(this.options.Menu.buildFromTemplate(builder.build()));
  }

  /** Implements the `menuActions` helper in the application module. */
  private menuActions(): MenuActions {
    return applicationMenuActions({
      /** Returns the library. */
      getLibrary: () => this.library,
      /** Shows the managed catalog status. */
      showCatalog: () => this.catalogDialog.showStatus(),
      /** Sends the page action. */
      sendPageAction: (action) => this.windowManager.sendPageAction(action),
      /** Opens the key window. */
      openKeyWindow: () => this.windowManager.openKeyWindow(),
      /** Sends the messages. */
      sendMessages: (messages) => this.windowManager.sendMessages(messages),
      paths: this.options.paths,
      shell: this.options.shell,
      docsUrl: this.options.docsUrl,
      projectUrl: this.options.projectUrl,
    });
  }

  /** Shows the fatal. */
  private async showFatal(error: unknown): Promise<void> {
    const detail = String((error as Error | undefined)?.message ?? error);
    this.options.logger.log(`fatal: ${detail}`);
    try {
      await this.options.messageDialog.showMessageBox({
        type: "error",
        title: this.options.appName,
        message: "HX Edit Unbound could not start",
        detail: `${detail}\n\nDetails are in ${this.options.logFilePath}.`,
        buttons: ["Quit"],
      });
    } catch {
      // No display to ask on.
    }
    this.quitting = true;
    this.options.app.quit();
  }
}
