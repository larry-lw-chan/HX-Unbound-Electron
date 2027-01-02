// The live Floor look/Art-pack port: owns the store, downloads, transfer runner and page messages for one
// session. It keeps working while the hardware lease has closed the editor session.

import type { ChildProcess } from "node:child_process";

import { isRecord } from "../../../domain/backend/catalog/catalogRecord";
import { notice } from "../../../domain/backend/session/messages";
import type {
  FloorLookSettings,
  FloorPackDownload,
  FloorPackState,
  FloorToolEvent,
} from "../../../domain/backend/live/floor/types";
import type { LiveFloorPort, LiveHost } from "../../../domain/backend/live/liveTypes";
import type { ServerMessage } from "../../../shared/protocol/messages";
import type { PythonRuntime } from "../PythonRuntimeLocator";
import type { LiveLibraryService } from "../LiveLibraryService";
import type { LiveSlotService } from "../LiveSlotService";
import { captureIds } from "./FloorCaptureStore";
import { recordToolResult } from "./FloorEventRecorder";
import {
  downloadCompleted,
  prepareTransfer,
  serviceReadiness,
  serviceState,
  serviceStore,
  useGearChoice,
} from "./FloorServiceSession";
import { FloorFiles } from "./FloorFiles";
import { FloorPackDownloads, type ArtVariant } from "./FloorPacks";
import { floorMessage, lookStore, probeUsb, refreshSlots } from "./FloorServiceSupport";
import type { FloorAssetFolders } from "./FloorStoreBuilder";
import { FloorTransferRunner, type FloorLease, type FloorTransferJob } from "./FloorTransferRunner";
import type { FloorToolAction } from "./FloorToolRunner";
import type { FloorToolResult } from "./FloorToolRunner";

export interface LiveFloorServiceOptions {
  library: LiveLibraryService;
  settings: FloorLookSettings;
  dataFolder: string;
  rendererRoot: string;
  floorArt?: boolean;
  env: Record<string, string | undefined>;
  folders: FloorAssetFolders;
  toolRoots: string[];
  runtime: PythonRuntime | null;
  currentHost: () => LiveHost | null;
  currentSlots: () => LiveSlotService | null;
  lease?: FloorLease;
  emit?: (messages: ServerMessage[]) => void;
  saveSettings?: () => void;
  usbReady?: boolean;
  launchedAt?: number;
  spawnProcess?: (command: string, args: string[], env: NodeJS.ProcessEnv) => ChildProcess;
}

export class LiveFloorService implements LiveFloorPort {
  private readonly files: FloorFiles;
  private readonly downloads: FloorPackDownloads;
  private readonly transfer: FloorTransferRunner;
  private readonly usbReady: boolean;
  private readonly launchedAt: number;
  private lastState: FloorPackState | null = null;
  private lastDownloadDone: string | null = null;
  private closed = false;

  /** Initializes the LiveFloorService instance and its dependencies. */
  constructor(private readonly options: LiveFloorServiceOptions) {
    this.files = new FloorFiles(options.library.repository.folder);
    this.usbReady = options.usbReady ?? probeUsb(options.runtime?.command ?? null);
    this.launchedAt = options.launchedAt ?? Date.now();
    this.downloads = new FloorPackDownloads({
      dataFolder: options.dataFolder,
      /** Implements the `captureIcons` helper in the live floor service module. */
      captureIcons: () => captureIds(options.folders.captures),
      /** Handles the update event. */
      onUpdate: (state) => this.downloadUpdated(state),
    });
    this.transfer = new FloorTransferRunner({
      ...(options.lease ? { lease: options.lease } : {}),
      ...(options.spawnProcess ? { spawnProcess: options.spawnProcess } : {}),
      /** Handles the event event. */
      onEvent: (event) => this.toolEvent(event),
      /** Handles the finished event. */
      onFinished: (job, result) => this.finished(job, result),
      /** Handles the idle event. */
      onIdle: () => this.announce(),
      /** Handles the error event. */
      onError: (message) => this.emitNotice(message),
    });
  }

  /** Implements the `messages` helper in the live floor service module. */
  messages(_fresh?: boolean): ServerMessage[] {
    this.lastState = this.state();
    return floorMessage(this.lastState);
  }

  /** Implements the `handle` operation. */
  async handle(value: unknown): Promise<ServerMessage[]> {
    if (!isRecord(value) || typeof value["do"] !== "string") return this.notice("Unknown Art packs request.");
    const doing = value["do"];
    if (doing === "refresh") return this.refresh();
    if (doing === "use") return this.use(value["choice"]);
    if (doing === "restarted") return this.restarted();
    if (doing === "artGet") return this.startDownload(value["variant"]);
    if (doing === "artStop") return this.stopDownload();
    if (doing === "check") return this.startTransfer("status", value["discard"] === true);
    if (doing === "apply") return this.startTransfer("look", value["discard"] === true);
    if (doing === "send") return this.startTransfer("send", value["discard"] === true);
    return this.notice("Unknown Art packs request.");
  }

  /** Saves the look. */
  async saveLook(discard = false): Promise<ServerMessage[]> {
    if (this.transfer.busy) return this.notice("The Floor is busy with a transfer. Wait for it to finish.");
    if (this.downloads.state()?.running) return this.notice("Finish or stop the Art pack download first.");
    const host = this.options.currentHost();
    if (!host) return this.notice("The live session is not open.");
    if (!this.files.sent()) {
      const store = serviceStore(this.options, host, false);
      await this.files.writeSend(lookStore(store.store, this.files.sent()));
      return [
        ...this.messages(true),
        ...this.notice("The Floor look was saved. Send to Floor first to put pictures on it."),
      ];
    }
    return this.startTransfer("look", discard);
  }

  /** The look record the pinned live tool reads, and its staging and last-sent files. */
  lookRecord(): { record: Record<string, unknown>; storePath: string; recordPath: string } | null {
    const host = this.options.currentHost();
    if (!host || !this.files.sent()) return null;
    const store = serviceStore(this.options, host, false);
    return {
      record: lookStore(store.store, this.files.sent()),
      storePath: this.files.sendPath,
      recordPath: this.files.sentPath,
    };
  }

  /** Implements the `close` operation. */
  async close(): Promise<void> {
    this.closed = true;
    this.downloads.cancel();
    await this.downloads.wait();
    await this.transfer.close();
  }

  /** Implements the `state` helper in the live floor service module. */
  private state(): FloorPackState {
    return serviceState(
      this.options,
      this.files,
      this.downloads,
      this.transfer.busy,
      this.lastState,
      this.usbReady,
      this.launchedAt,
      this.transfer.view(),
    );
  }

  /** Implements the `refresh` helper in the live floor service module. */
  private refresh(): ServerMessage[] {
    refreshSlots(this.options.currentSlots());
    return this.messages(true);
  }

  /** Implements the `use` operation. */
  private use(choice: unknown): ServerMessage[] {
    if (!useGearChoice(this.options, choice)) return this.notice("That gear choice is not available.");
    this.saveSettings();
    return this.messages(true);
  }

  /** Implements the `restarted` helper in the live floor service module. */
  private async restarted(): Promise<ServerMessage[]> {
    await this.files.clearRestart();
    return this.messages(true);
  }

  /** Starts the download. */
  private startDownload(variant: unknown): ServerMessage[] {
    if (variant !== "named" && variant !== "plain" && variant !== "captures") {
      return this.notice("Unknown Art pack.");
    }
    if (this.transfer.busy) return this.notice("The Floor is busy with a transfer. Wait for it to finish.");
    if (!this.downloads.start(variant as ArtVariant)) return this.notice("An Art pack is already downloading.");
    this.lastDownloadDone = null;
    return this.messages(true);
  }

  /** Stops the download. */
  private stopDownload(): ServerMessage[] {
    this.downloads.cancel();
    return this.messages(true);
  }

  /** Implements the `downloadUpdated` helper in the live floor service module. */
  private downloadUpdated(state: FloorPackDownload): void {
    if (this.closed) return;
    const done = downloadCompleted(this.options, state, this.lastDownloadDone);
    if (done) {
      this.lastDownloadDone = done;
      this.saveSettings();
    }
    this.announce();
  }

  /** Starts the transfer. */
  private async startTransfer(action: FloorToolAction, discard = false): Promise<ServerMessage[]> {
    if (this.transfer.busy) return this.notice("The Floor is already busy with a transfer.");
    if (this.downloads.state()?.running) return this.notice("Finish or stop the Art pack download first.");
    const readiness = serviceReadiness(this.options, this.usbReady);
    if (action === "status") {
      if (!readiness.canRead) return this.notice(`The Floor cannot be read: ${readiness.missing.join("; ")}`);
    } else if (!readiness.ready) {
      return this.notice(`The Floor is not ready: ${readiness.missing.join("; ")}`);
    }
    const host = this.options.currentHost();
    if (!host) return this.notice("The live session is not open.");
    if (action === "look" && !this.files.sent()) {
      return this.notice("The Floor look needs a first Send to Floor to put pictures on it.");
    }
    if (this.options.currentSlots()?.isHardwareBusy()) {
      return this.notice("A Level or optimizer job is running; wait for it to finish before using the Floor.");
    }
    if (host.currentPreset.modified && !discard) {
      return this.notice(
        "Save or discard your preset changes before using the Floor. Normal live editing pauses while the tool runs.",
      );
    }
    const job = await prepareTransfer(this.options, action, host, readiness, this.files);
    if (Array.isArray(job)) return job;
    const initial = this.state();
    if (!this.transfer.start(job)) {
      return this.notice("The Floor is already busy with a transfer.");
    }
    this.emitNotice("Normal live editing is paused while the Floor tool runs.");
    this.lastState = { ...initial, pending: true, transfer: this.transfer.view() };
    return floorMessage(this.lastState);
  }

  /** Implements the `toolEvent` helper in the live floor service module. */
  private toolEvent(event: FloorToolEvent): void {
    if (event.message) this.emitNotice(event.message);
    this.announce();
  }

  /** Implements the `finished` helper in the live floor service module. */
  private async finished(job: FloorTransferJob, result: FloorToolResult): Promise<void> {
    await recordToolResult(this.files, job.action, result);
    if (result.cancelled) this.emitNotice("The Floor transfer was cancelled.");
    else if (result.error) this.emitNotice(`Floor: ${result.error}`);
  }

  /** Implements the `announce` helper in the live floor service module. */
  private announce(): void {
    if (this.closed) return;
    this.options.emit?.(this.messages());
  }

  /** Implements the `emitNotice` helper in the live floor service module. */
  private emitNotice(text: string): void {
    this.options.emit?.(notice(text));
  }

  /** Implements the `notice` helper in the live floor service module. */
  private notice(text: string): ServerMessage[] {
    return notice(text);
  }

  /** Saves the settings. */
  private saveSettings(): void {
    try {
      this.options.saveSettings?.();
    } catch (error) {
      this.emitNotice(`The settings could not be saved (${error instanceof Error ? error.message : String(error)}).`);
    }
  }
}
