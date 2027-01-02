// The live USB session hosted in the USB worker: it reads HX Edit's catalog, opens the editor over the
// blocking transfer bridge and answers the typed live-worker requests from the main-process client.

import path from "node:path";

import type { LiveSessionService } from "../../domain/backend/live";
import type { FloorLookSettings } from "../../domain/backend/live/floor/types";
import type {
  LiveWorkerEvent,
  LiveWorkerOpenOptions,
  LiveWorkerOpenResult,
  LiveWorkerRequest,
  LiveWorkerResponse,
} from "../../domain/backend/live/liveWorkerProtocol";
import { liveWorkerFailure, liveWorkerSuccess } from "../../domain/backend/live/liveWorkerProtocol";
import { notice } from "../../domain/backend/session/messages";
import type { ServerMessage } from "../../shared/protocol/messages";
import { loadDemoCatalog } from "../services/DemoCatalogLoader";
import { LiveLibraryService, liveLibraryFolder } from "../services/LiveLibraryService";
import { LiveSettingsStore } from "../services/LiveSettingsStore";
import { LiveSlotService } from "../services/LiveSlotService";
import type { LiveToneHost } from "../services/LiveToneHost";
import { LiveToneTrayBinding } from "../services/LiveToneTrayBinding";
import { LiveFloorService } from "../services/floor/LiveFloorService";
import {
  createLiveConverter,
  errorText,
  floorFolders,
  floorToolRoots,
  foldersFrom,
  isRecord,
  liveLibrary,
  liveToneHost,
  runtimeOf,
  settingsFile,
  toEnv,
  type LiveWorkerBrowser,
  pollLiveSession,
  quietly,
} from "./LiveWorkerSupport";
import { checkUpdatesAnswer } from "./LiveWorkerUpdates";
import { liveBootMessagesFor } from "./LiveWorkerBoot";
import { LiveNotificationPump } from "./LiveNotificationPump";
import { firmwareWorkerHost } from "./FirmwareWorkerHost";
import { snapshotAmpAction } from "../services/floor/SnapshotAmpActions";
import { requireEditable, requireHlx, requireLibrary, requireSession } from "./LiveWorkerRequirements";
import { startLiveHardware } from "./LiveWorkerHardware";
import { createLiveParity } from "./LiveWorkerParity";
import { createLiveLookWorker, liveLookAfterAnswer } from "./LiveLookWorker";
import type { UsbTransferBridge } from "./UsbTransferBridge";

type LeaseState = "held" | "releasing" | "released" | "tool-running" | "resuming" | "failed";

export class LiveSessionWorker {
  private session: LiveSessionService | null = null;
  private slots: LiveSlotService | null = null;
  private trayBinding: LiveToneTrayBinding | null = null;
  private library: LiveLibraryService | null = null;
  private tone: LiveToneHost | null = null;
  private converter: ReturnType<typeof createLiveConverter> | undefined;
  private bridge: UsbTransferBridge | null = null;
  private floor: LiveFloorService | null = null;
  private loaded: Awaited<ReturnType<typeof loadDemoCatalog>> | null = null;
  private settingsStore: LiveSettingsStore | null = null;
  private settings: Record<string, unknown> | null = null;
  private dataFolder = "";
  private jobs: Awaited<ReturnType<typeof createLiveParity>>["jobs"] | null = null;
  private liveLook: ReturnType<typeof createLiveLookWorker> | null = null;
  private openOptions: LiveWorkerOpenOptions | null = null;
  private resources = "";
  private hlxAvailable = true;
  private floorArtAvailable = true;
  private folders: Record<string, string> = {};
  private events: ServerMessage[] = [];
  private floorLease = false;
  private leaseState: LeaseState = "held";
  private closing = false;
  private applicationVersion = "0.0.0";
  private pump: LiveNotificationPump | null = null;

  /** Initializes the LiveSessionWorker instance and its dependencies. */
  constructor(
    private readonly browser?: LiveWorkerBrowser,
    private readonly emitEvent?: (event: LiveWorkerEvent) => void,
  ) {}

  /** Implements the `answer` helper in the live session worker module. */
  async answer(request: LiveWorkerRequest): Promise<LiveWorkerResponse> {
    try {
      const payload = await this.dispatch(request);
      return liveWorkerSuccess(request.id, request.method, payload);
    } catch (error) {
      return liveWorkerFailure(request.id, request.method, "LIVE_ERROR", errorText(error));
    }
  }

  /** Implements the `dispatch` helper in the live session worker module. */
  private async dispatch(request: LiveWorkerRequest): Promise<unknown> {
    switch (request.method) {
      case "open":
        return this.open(request.options);
      case "boot":
        return liveBootMessagesFor(this.session, this.floor);
      case "ask":
        return this.ask(request.request);
      case "poll":
        return this.pollEvents();
      case "preset":
        return requireSession(this.session).presetDocument();
      case "import-document":
        requireHlx(this.hlxAvailable);
        return requireSession(this.session).importDocument(request.document);
      case "import-native":
        requireHlx(this.hlxAvailable);
        return requireSession(this.session).importNativeData(request.data, request.filename);
      case "import-nam":
        requireEditable(this.session);
        return requireLibrary(this.library).importNam(request.data, request.filename);
      case "import-capture":
        requireEditable(this.session);
        return requireLibrary(this.library).importCapture(request.data, request.filename);
      case "import-ir":
        requireEditable(this.session);
        return requireLibrary(this.library).importIr(request.data, request.filename);
      case "import-picture":
        requireEditable(this.session);
        return requireLibrary(this.library).importPicture(request.value);
      case "export-native":
        requireHlx(this.hlxAvailable);
        return requireSession(this.session).exportNativeData(request.suffix);
      case "export-nam":
        requireEditable(this.session);
        return requireLibrary(this.library).exportNam(request.identity);
      case "library-view":
        return requireLibrary(this.library).view();
      case "status":
        return requireSession(this.session).deviceStatus();
      case "firmware":
        return firmwareWorkerHost.handle(this.session, request.request);
      case "close":
        await this.close();
        return null;
    }
  }

  /** Implements the `ask` helper in the live session worker module. */
  private ask(request: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    if (isRecord(request) && request["name"] === "poll") return this.pollEvents();
    if (isRecord(request) && request["name"] === "updates")
      return checkUpdatesAnswer(this.applicationVersion, this.browser, request["value"]);
    if (isRecord(request) && request["name"] === "firmware")
      return firmwareWorkerHost.answerAsk(this.session, request["value"]);
    if (isRecord(request) && request.name === "snapAmp" && this.session)
      return snapshotAmpAction(this.session, request.value);
    if (isRecord(request) && request.name === "liveLook" && this.liveLook) return this.liveLook.handle(request.value);
    if (this.session === null) {
      return notice("The live session is busy with the Floor. Try again when it finishes.");
    }
    return liveLookAfterAnswer(this.liveLook, request, this.session.handle(request));
  }

  /** Implements the `pollEvents` helper in the live session worker module. */
  private pollEvents(): ServerMessage[] {
    const messages = this.session !== null ? this.session.pollMessages() : [];
    if (this.events.length > 0) messages.push(...this.events.splice(0, this.events.length));
    if (this.leaseState === "failed" && !this.floorLease && !this.closing) void this.releaseFloor();
    return messages;
  }

  /** Implements the `open` operation. */
  private async open(options: LiveWorkerOpenOptions): Promise<LiveWorkerOpenResult> {
    await this.close();
    this.closing = false;
    this.leaseState = "held";
    this.resources = options.resources;
    this.applicationVersion = options.applicationVersion ?? "0.0.0";
    this.hlxAvailable = options.hlx !== false;
    this.floorArtAvailable = options.floorArt !== false;
    this.openOptions = options;
    const env = toEnv(options.env);
    this.settingsStore = new LiveSettingsStore(settingsFile(env));
    const settings = (this.settings = this.settingsStore.load());
    const loaded = await loadDemoCatalog({
      resources: options.resources,
      rendererRoot: options.rendererRoot,
      ...(options.backendRoot ? { backendRoot: options.backendRoot } : {}),
      dataFolder: (this.dataFolder = path.dirname(liveLibraryFolder(env))),
      settings,
      env,
    });
    this.folders = foldersFrom((this.loaded = loaded));
    const converter = (this.converter = createLiveConverter(options));
    const library = (this.library = liveLibrary(loaded, options, converter));
    this.trayBinding = new LiveToneTrayBinding((this.tone = liveToneHost(library, options, converter, this.browser)));
    try {
      this.floor = this.createFloorService(options, loaded, settings, this.dataFolder);
      return await this.startHardware();
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  /** Creates the floor service. */
  private createFloorService(
    options: LiveWorkerOpenOptions,
    loaded: Awaited<ReturnType<typeof loadDemoCatalog>>,
    settings: Record<string, unknown>,
    dataFolder: string,
  ): LiveFloorService {
    const runtime = runtimeOf(options);
    return new LiveFloorService({
      library: requireLibrary(this.library),
      settings: settings as FloorLookSettings,
      dataFolder,
      rendererRoot: options.rendererRoot,
      floorArt: this.floorArtAvailable,
      env: toEnv(options.env),
      folders: floorFolders(loaded),
      toolRoots: floorToolRoots(options),
      runtime,
      /** Implements the `currentHost` helper in the live session worker module. */
      currentHost: () => this.session,
      currentSlots: () => this.slots,
      lease: {
        /** Implements the `acquire` helper in the live session worker module. */
        acquire: () => this.acquireFloor(),
        /** Implements the `started` helper in the live session worker module. */
        started: () => this.markToolRunning(),
        /** Implements the `release` helper in the live session worker module. */
        release: () => this.releaseFloor(),
      },
      /** Implements the `emit` helper in the live session worker module. */
      emit: (messages) => this.events.push(...messages),
      /** Saves the settings. */
      saveSettings: () => this.settingsStore?.save(settings),
      launchedAt: Date.now(),
    });
  }

  /** Starts the hardware. */
  private async startHardware(): Promise<LiveWorkerOpenResult> {
    const options = this.openOptions;
    const { loaded, library, tone, floor } = this;
    if (!options || !loaded || !library || !tone || !floor) throw new Error("The live session is not configured.");
    const opened = await startLiveHardware({
      loaded,
      resources: this.resources,
      hlx: this.hlxAvailable,
      library,
      tone,
      floor,
      converter: this.converter,
      /** Saves the settings. */
      saveSettings: (value) => this.settingsStore?.save(value),
    });
    ({ session: this.session, slots: this.slots, bridge: this.bridge } = opened);
    const parity = await createLiveParity(opened.session, this.dataFolder, this.resources, (m) => this.events.push(m));
    this.jobs = parity.jobs;
    opened.session.ports.parity = parity.port;
    this.liveLook = createLiveLookWorker(
      opened.session,
      options,
      this.settings ?? {},
      this.dataFolder,
      this.floorArtAvailable,
      (message) => this.events.push(message),
      () => this.floor?.lookRecord() ?? null,
    );
    this.trayBinding?.attach(opened.session, opened.slots);
    opened.session.notificationsActive = true;
    library.attachSlots(opened.slots);
    this.startPump(opened.session);
    this.leaseState = "held";
    return { folders: this.folders, boot: liveBootMessagesFor(this.session, this.floor) };
  }

  /** Starts the notification pump for a freshly opened hardware session. */
  private startPump(session: LiveSessionService): void {
    if (this.emitEvent === undefined) return;
    this.pump?.stop();
    this.pump = new LiveNotificationPump({
      /** Reads notifications and their resulting messages from the session. */
      poll: () => pollLiveSession(session),
      /** Posts the messages to the main-process client. */
      emit: (messages) => {
        session.syncTrace?.mark("push", `messages=${messages.length}`);
        this.emitEvent?.({ method: "live-event", messages });
      },
    });
    this.pump.start();
  }

  /** Stops the hardware. */
  private async stopHardware(): Promise<void> {
    this.pump?.stop();
    this.pump = null;
    this.liveLook?.close();
    this.liveLook = null;
    const session = this.session;
    const slots = this.slots;
    const bridge = this.bridge;
    this.trayBinding?.detach(slots);
    this.session = null;
    this.slots = null;
    this.bridge = null;
    if (slots !== null) {
      try {
        await slots.close();
      } catch {
        // A background job may already be gone.
      }
    }
    this.library?.attachSlots(null);
    if (session !== null) {
      try {
        session.dispose();
      } catch {
        // The unit or the transfer worker may already be gone.
      }
    }
    if (bridge !== null) {
      try {
        bridge.close();
      } catch {
        // The transfer worker may already be gone.
      }
    }
  }

  /** Implements the `markToolRunning` helper in the live session worker module. */
  private markToolRunning(): void {
    if (!this.closing) this.leaseState = "tool-running";
  }

  /** Implements the `acquireFloor` helper in the live session worker module. */
  private async acquireFloor(): Promise<void> {
    if (this.floorLease) throw new Error("The Floor is already using the USB link.");
    if (this.slots?.isHardwareBusy()) throw new Error("A Level or optimizer job is still running.");
    this.floorLease = true;
    this.leaseState = "releasing";
    try {
      await this.stopHardware();
      this.leaseState = "released";
    } catch (error) {
      this.leaseState = "failed";
      throw error;
    }
  }

  /** Implements the `releaseFloor` helper in the live session worker module. */
  private async releaseFloor(): Promise<void> {
    try {
      if (this.closing || (!this.floorLease && this.leaseState !== "failed")) return;
      this.leaseState = "resuming";
      const result = await this.startHardware();
      this.events.push(...result.boot);
    } catch (error) {
      this.leaseState = "failed";
      this.events.push(...notice(`HX Edit could not reopen the live session: ${errorText(error)}`));
    } finally {
      this.floorLease = false;
    }
  }

  /** Implements the `close` operation. */
  private async close(): Promise<void> {
    this.closing = true;
    this.trayBinding?.close();
    this.trayBinding = null;
    const floor = this.floor;
    this.floor = null;
    if (floor !== null) await quietly(() => floor.close());
    await this.stopHardware();
    const tone = this.tone;
    this.tone = null;
    if (tone !== null) {
      this.browser?.cancelPending();
      await quietly(() => tone.close());
    }
    const library = this.library;
    this.library = null;
    if (library !== null) await quietly(() => library.close());
    this.loaded = null;
    this.openOptions = null;
    this.converter = undefined;
    this.settingsStore = null;
    this.settings = null;
    this.resources = "";
    this.folders = {};
    this.events = [];
    this.floorLease = false;
    this.leaseState = "held";
  }
}
