// The live session's User-IR slots and capture installs (live_slots.py): sync the unit's slot memory with
// the persistent library, answer the Library page's Floor actions and import dropped captures and IR WAVs.

import { dirname, join } from "node:path";

import type { ServerMessage } from "../../shared/protocol/messages";
import { putCaptureAction } from "../../domain/backend/live/liveBlockActions";
import { PREVIEW_SLOT } from "../../domain/backend/live/liveSlots";
import type { PermanentCaptureRequest, TransferOutcome } from "../../shared/types/floorCapture";
import type { LiveHost, LiveLibraryAction, LiveSlotsPort } from "../../domain/backend/live/liveTypes";
import type { CaptureKind } from "../../shared/types/floorFirmware";
import type { CatalogEntry } from "../../domain/backend/library";
import type { INamProcessor } from "../../domain/backend/nam";
import { prefsMessage } from "../../domain/backend/session/messages";
import type { NamConverterPort, SessionBlock } from "../../domain/backend/session/types";
import type { ListenPlayer } from "./LiveListenPlayer";
import type { LiveLevelsService } from "./LiveLevelsService";
import type { LiveLibraryService } from "./LiveLibraryService";
import { LiveOptimizeService } from "./LiveOptimizeService";
import { clearAction, libraryAction, levelsAction } from "./LiveSlotActions";
import { LiveSlotDevice, type SlotPayload } from "./LiveSlotDevice";
import {
  capabilitiesForEditor,
  FirmwareBlockService,
  type CaptureBlockApplication,
} from "./floor/FirmwareBlockService";
import { importCaptureAction, importIrAction } from "./LiveSlotImports";
import { CaptureStoreWorkerAdapter } from "./floor/CaptureStoreWorkerAdapter";
import { installPut as installSlotPut, installSlot as installSlotPayload } from "./LiveSlotInstall";
import { createSlotLevels } from "./LiveSlotLevels";
import { LiveSlotPayloads } from "./LiveSlotPayloads";
import { loadSlotPrefs, slotPrefsPath, updateSlotPrefs, type SlotPrefs } from "./LiveSlotPrefs";
import {
  liveSlotEndPreview,
  liveSlotFailure,
  liveSlotIsHardwareBusy,
  liveSlotLibraryMessages,
  liveSlotSessionStatus,
  liveSlotStateFields,
  liveSlotStateMessage,
  liveSlotStatus,
} from "./LiveSlotView";
import { firmwareWorkerHost } from "../workers/FirmwareWorkerHost";
import { installPermanentSlot, permanentCaptureAction } from "./LiveSlotPermanentRunner";
import type { PresetDependencyGuard } from "./floor/PresetDependencyGuard";

export type SlotPending =
  | { kind: "load"; identity: string }
  | { kind: "preview"; identity: string }
  | { kind: "version"; identity: string; key: string };

export interface SlotPreview {
  dsp: number;
  id: string;
  slot: number | null;
  name: string;
  identity: string;
  model?: string;
  store?: { number: number };
}

export interface LiveSlotServiceOptions {
  host: LiveHost;
  library: LiveLibraryService;
  converter?: NamConverterPort;
  cacheFolder?: string;
  processor?: INamProcessor;
  converterPath?: string;
  requirementsPath?: string;
  env?: Record<string, string | undefined>;
  homeDir?: string;
  platform?: NodeJS.Platform;
  now?: () => number;
  player?: ListenPlayer;
  dependencyGuard?: PresetDependencyGuard;
}

const AUDITION_MODELS: ReadonlySet<string> = new Set([
  "HD2_AmpNAMLite",
  "HD2_AmpNAMPedal",
  "HD2_AmpNAMLite16",
  "HD2_AmpNAMLite14",
]);

export class LiveSlotService implements LiveSlotsPort {
  readonly host: LiveHost;
  readonly library: LiveLibraryService;
  readonly device: LiveSlotDevice;
  readonly payloads: LiveSlotPayloads;
  readonly optimize: LiveOptimizeService;
  readonly levels: LiveLevelsService;
  pending: SlotPending | null = null;
  preview: SlotPreview | null = null;
  busy = false;
  error = "";
  page = "";
  prefs: SlotPrefs;
  readonly dependencyGuard: PresetDependencyGuard | undefined;

  /** Initializes the LiveSlotService instance and its dependencies. */
  constructor(options: LiveSlotServiceOptions) {
    this.host = options.host;
    this.library = options.library;
    this.dependencyGuard = options.dependencyGuard;
    this.payloads = new LiveSlotPayloads({
      repository: options.library.repository,
      ...(options.converter ? { converter: options.converter } : {}),
      ...(options.cacheFolder ? { cacheFolder: options.cacheFolder } : {}),
      ...(options.host.trace ? { trace: options.host.trace } : {}),
    });
    this.device = new LiveSlotDevice({
      editor: options.host.editor,
      repository: options.library.repository,
      ...(options.host.trace ? { trace: options.host.trace } : {}),
    });
    this.optimize = new LiveOptimizeService({
      library: options.library,
      ...(options.processor ? { processor: options.processor } : {}),
      ...(options.converterPath ? { converterPath: options.converterPath } : {}),
      ...(options.requirementsPath ? { requirementsPath: options.requirementsPath } : {}),
      ...(options.env ? { env: options.env } : {}),
      ...(options.homeDir ? { homeDir: options.homeDir } : {}),
      ...(options.platform ? { platform: options.platform } : {}),
      ...(options.now ? { now: options.now } : {}),
      ...(options.player ? { player: options.player } : {}),
      workspace: join(dirname(options.library.repository.folder), "workbench"),
      /** Implements the `status` helper in the live slot service module. */
      status: () => this.status(),
      /** Implements the `emit` helper in the live slot service module. */
      emit: (messages) => this.host.push(...messages),
    });
    this.levels = createSlotLevels(options, this);
    this.prefs = loadSlotPrefs(slotPrefsPath(this));
    firmwareWorkerHost.attachSlots(this);
  }

  /** Returns the synced value. */
  get synced(): boolean {
    return this.device.synced;
  }

  /** Implements the `sync` operation. */
  sync(): boolean {
    this.payloads.quickIndex();
    const ok = this.device.sync();
    this.error = this.device.error;
    return ok;
  }

  /** Implements the `stateFields` helper in the live slot service module. */
  stateFields(): Record<string, unknown> {
    return liveSlotStateFields(this);
  }

  /** Applies the state. */
  applyState(): void {
    Object.assign(this.host.state, this.stateFields());
  }

  /** Implements the `selectedBlock` helper in the live slot service module. */
  selectedBlock(): SessionBlock | null {
    const selected = this.host.state.selected;
    return selected ? this.host.findBlock(selected) : null;
  }

  /** Checks the `canPut` condition. */
  canPut(): boolean {
    const block = this.selectedBlock();
    if (!block || !String(block.id ?? "").startsWith("block")) return false;
    const key = this.host.catalog.models?.[String(block.model)]?.key;
    return key === "amp" || key === "preamp";
  }

  /** Checks the `canAudition` condition. */
  canAudition(): boolean {
    const block = this.selectedBlock();
    return block !== null && AUDITION_MODELS.has(String(block.model));
  }

  /** Returns the selected NAM block only when it can play a capture preview. */
  auditionBlock(): SessionBlock | null {
    const block = this.selectedBlock();
    return block !== null && AUDITION_MODELS.has(String(block.model)) ? block : null;
  }

  /** Implements the `freeSlots` helper in the live slot service module. */
  freeSlots(): number[] {
    const free: number[] = [];
    for (let slot = 1; slot < PREVIEW_SLOT; slot += 1) {
      if (!this.device.occupied(slot)) free.push(slot);
    }
    return free;
  }

  /** Implements the `entry` helper in the live slot service module. */
  entry(identity: unknown): CatalogEntry | null {
    if (typeof identity !== "string") return null;
    return this.library.repository.entries()[identity] ?? null;
  }

  /** Returns the capture name. */
  captureName(identity: string): string {
    return this.payloads.nameFor(identity);
  }

  /** Implements the `putCapture` helper in the live slot service module. */
  putCapture(block: SessionBlock, slot: number, symbol?: string): ServerMessage[] {
    return putCaptureAction(this.host, block, slot, symbol);
  }

  /** Resolves a capture version's live block and storage from the current identify reply. */
  captureBlock(kind: CaptureKind): CaptureBlockApplication {
    const state = capabilitiesForEditor(this.host.editor, this.host.syncEpoch ?? "live");
    return new FirmwareBlockService(() => state).application(kind);
  }

  /** Returns the librarian-backed capture-store adapter, or null when the channel is unavailable. */
  storeAdapter(): CaptureStoreWorkerAdapter | null {
    const channel = this.host.editor.librarian;
    return channel ? new CaptureStoreWorkerAdapter(channel) : null;
  }

  /** Installs the put. */
  installPut(slot: number, payload: SlotPayload, put: () => ServerMessage[]): ServerMessage[] {
    return installSlotPut(this, slot, payload, put);
  }

  /** Installs the slot. */
  installSlot(slot: number, payload: SlotPayload): void {
    installSlotPayload(this, slot, payload);
  }

  /** Implements the `failure` helper in the live slot service module. */
  failure(error: unknown): ServerMessage[] {
    return liveSlotFailure(this, error);
  }

  /** Implements the `notice` helper in the live slot service module. */
  notice(text: string): ServerMessage[] {
    return this.host.notice(text);
  }

  /** Returns the state message. */
  stateMessage(): ServerMessage[] {
    return liveSlotStateMessage(this);
  }

  /** Implements the `sessionStatus` helper in the live slot service module. */
  sessionStatus(): ServerMessage[] {
    return liveSlotSessionStatus(this);
  }

  /** Returns the library messages. */
  libraryMessages(): ServerMessage[] {
    return liveSlotLibraryMessages(this);
  }

  /** Checks whether the value is a hardware busy. */
  isHardwareBusy(): boolean {
    return liveSlotIsHardwareBusy(this);
  }

  /** Implements the `status` helper in the live slot service module. */
  status(): Record<string, unknown> {
    return liveSlotStatus(this);
  }

  /** Installs one already-validated capture into a User IR slot and confirms it with a fresh slot read. */
  installPermanent(args: {
    address: { storage: "store" | "ir-slot"; number: number };
    kind: CaptureKind;
    name: string;
    data: Uint8Array;
    expectedIdentity?: string;
    ampId?: string;
  }): { result: "confirmed" | "unchanged" | "refused" | "unknown"; number?: number; detail?: string } {
    return installPermanentSlot(this, args);
  }

  /** Runs one permanent intent through Main's single placement coordinator and returns its terminal outcome. */
  async permanentCapture(request: PermanentCaptureRequest): Promise<TransferOutcome> {
    return permanentCaptureAction(this, request);
  }

  /** Implements the `endPreview` helper in the live slot service module. */
  endPreview(keepBlock = false): ServerMessage[] {
    return liveSlotEndPreview(this, keepBlock);
  }

  /** Implements the `handle` operation. */
  handle(action: LiveLibraryAction, value: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    if (action === "levels") return levelsAction(this, value);
    if (action === "library") return libraryAction(this, value);
    if (action === "clear") return clearAction(this, value);
    if (action === "prefs") return updateSlotPrefs(this, value);
    return this.notice("That library action is not available.");
  }

  /** Imports the capture. */
  importCapture(data: Uint8Array, filename: string): Promise<ServerMessage[]> {
    return importCaptureAction(this, data, filename);
  }

  /** Imports the IR. */
  importIr(data: Uint8Array, filename: string): ServerMessage[] {
    return importIrAction(this, data, filename);
  }

  /** Returns the boot messages. */
  bootMessages(): ServerMessage[] {
    if (this.sync()) this.applyState();
    return [prefsMessage({ ...this.prefs })];
  }

  /** Implements the `close` operation. */
  async close(): Promise<void> {
    this.pending = null;
    this.preview = null;
    this.busy = false;
    this.optimize.close();
    await this.levels.close();
  }
}
