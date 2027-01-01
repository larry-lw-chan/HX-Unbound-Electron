// LiveSessionService: the Floor's own preset read, edited and written back, in the page's shape.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { decode, encode } from "../helix/helixBlob";
import { snapshotColour, snapshotIndex, snapshotNames, snapshotTempos, tempo } from "../helix/helixSnapshots";
import type { WireMap } from "../helix/wireTypes";
import { clone } from "../session/bytes";
import { dspMessage, stateMessage } from "../session/messages";
import { SessionBase } from "../session/sessionBase";
import type { DemoLibraryView, SessionBlock, SessionCatalog, SnapshotValueRecord } from "../session/types";
import { sleepSeconds as waitSeconds } from "../usb/binary";
import { PRODUCTS } from "../usb/constants";
import type { CurrentPreset } from "../usb/editor";
import { liveAction } from "./liveActionDispatch";
import { withAssignments } from "./liveAssignments";
import { deviceBlocks as readDeviceBlocks, deviceSnapshots as readDeviceSnapshots, topologyWord } from "./liveBlobRead";
import { importDocument, presetDocument, type LivePresetDocument } from "./liveDocuments";
import { attachSlotState } from "./livePortActions";
import { deviceStatus as readDeviceStatus } from "./liveDeviceStatus";
import { liveNativeHost } from "./liveNativeWiring";
import { buildModelContext } from "./liveModels";
import { controlSyncStateOf, expireControlWrites, forgetControlSync } from "./liveControlSync";
import { symbolTable, textKeys } from "./liveResources";
import type { ControlSyncState, LiveScheduler } from "./liveSyncTypes";
import type { LiveSyncTrace } from "./liveSyncTrace";
import { consumeUnitNotifications, reconcileUnitWithDevice } from "./liveUnitNotifications";
import type {
  LiveClock,
  LiveDeferredPorts,
  LiveDeviceStatus,
  LiveEditor,
  LiveHost,
  LiveLooking,
  LiveModelContext,
  LiveNativeHost,
  LivePresetRename,
  LivePresetState,
  LiveSessionOptions,
} from "./liveTypes";

let nextEpoch = 0;

const DEFAULT_CLOCK: LiveClock = {
  /** Implements the `nowSeconds` helper in the live session service module. */
  nowSeconds: () => Date.now() / 1000,
  /** Implements the `sleepSeconds` helper in the live session service module. */
  sleepSeconds: (seconds) => waitSeconds(seconds),
};

/** Returns the error text. */
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Implements the `bytesEqual` helper in the live session service module. */
function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  return left.every((byte, index) => byte === right[index]);
}

export class LiveSessionService extends SessionBase implements LiveHost {
  readonly kind = "live" as const;
  declare state: LivePresetState;
  editor: LiveEditor;
  models: LiveModelContext;
  readonly ports: LiveDeferredPorts;
  readonly clock: LiveClock;
  magic = "";
  sections: WireMap = new Map();
  blob: Uint8Array = new Uint8Array(0);
  currentPreset: CurrentPreset = { setlist: 0, preset: 0, name: "", modified: false };
  metronomeDirty = false;
  presetRename: LivePresetRename | null = null;
  setlistNames: string[] | null = null;
  looking: LiveLooking | null = null;
  undoBlobs: Uint8Array[] = [];
  redoBlobs: Uint8Array[] = [];
  nativeExportError: string | null = null;
  notificationsActive = false;
  readonly syncEpoch = `live-${++nextEpoch}-${Date.now()}`;
  syncRevision = 0;
  unitReconcilePending = false;
  readonly trace: (message: string) => void;
  readonly scheduler: LiveScheduler | undefined;
  readonly syncTrace: LiveSyncTrace | undefined;
  private readonly modelName: string;

  /** Initializes the LiveSessionService instance and its dependencies. */
  constructor(catalog: SessionCatalog, options: LiveSessionOptions) {
    super(catalog, options);
    this.editor = options.editor;
    this.clock = options.clock ?? DEFAULT_CLOCK;
    this.scheduler = options.scheduler;
    this.syncTrace = options.syncTrace;
    this.trace = options.trace ?? (() => undefined);
    this.ports = withAssignments(this, options.ports);
    this.editor.port?.startHeartbeat?.();
    this.modelName = PRODUCTS[this.editor.port?.link?.product ?? -1] ?? "";
    this.models = buildModelContext(catalog, this.resolveTable(options), options.defaults ?? {});
    this.reload();
  }

  /** Resolves the table. */
  private resolveTable(options: LiveSessionOptions): ReturnType<typeof symbolTable> {
    let identity: unknown = null;
    try {
      identity = textKeys(this.editor.info());
    } catch (error) {
      this.trace(`floor live: no identify reply (${errorText(error)})`);
    }
    return symbolTable(options.symbolEntries, identity);
  }

  /** Implements the `reload` helper in the live session service module. */
  reload(): ServerMessage[] {
    forgetControlSync(this);
    this.looking = null;
    this.currentPreset = this.editor.current();
    this.adopt(this.editor.editBuffer());
    return this.messages();
  }

  /** Implements the `adopt` helper in the live session service module. */
  adopt(blob: Uint8Array): void {
    forgetControlSync(this);
    this.ports.assignments?.forget?.();
    const previous = this.state;
    const decoded = decode(blob);
    this.magic = decoded.magic;
    this.sections = decoded.sections;
    this.blob = blob;
    this.state = this.deviceState();
    this.snapshotValues = this.deviceSnapshots(this.state.blocks);
    const selected = this.keptSelection(previous) ?? this.findBlock(this.state.selected);
    const first = selected ?? this.state.blocks.find((block) => String(block.id).startsWith("block")) ?? null;
    this.state.selected = first ? { dsp: first.dsp, id: first.id } : null;
    this.syncSelected();
  }

  /** Returns the previous selection when the adopted buffer is for the same preset. */
  private keptSelection(previous: LivePresetState | undefined): SessionBlock | null {
    if (!previous || previous.preset.setlist !== this.state.preset.setlist) return null;
    if (previous.preset.number !== this.state.preset.number) return null;
    return this.findBlock(previous.selected, false);
  }

  /** Synchronizes the selected. */
  override syncSelected(): void {
    super.syncSelected();
    this.ports.assignments?.applyToState?.();
  }

  /** Implements the `deviceSnapshots` helper in the live session service module. */
  deviceSnapshots(blocks: SessionBlock[]): SnapshotValueRecord[] {
    return readDeviceSnapshots(this.models, this.sections, this.state.snapshots, blocks);
  }

  /** Implements the `deviceBlocks` helper in the live session service module. */
  deviceBlocks(): SessionBlock[] {
    return readDeviceBlocks(this.models, this.sections);
  }

  /** Commits the blob. */
  commitBlob(previous?: Uint8Array): void {
    forgetControlSync(this);
    const blob = encode(this.magic, this.sections, this.blob);
    this.editor.setEditBuffer(blob, 0.4);
    if (previous !== undefined && !bytesEqual(previous, blob)) {
      this.undoBlobs.push(previous);
      if (this.undoBlobs.length > 40) this.undoBlobs.splice(0, this.undoBlobs.length - 40);
      this.redoBlobs.length = 0;
    }
    this.blob = blob;
    this.currentPreset.modified = true;
    this.state.undoAt = this.undoBlobs.length;
    this.state.redo = this.redoBlobs.length > 0;
  }

  /** Implements the `refresh` helper in the live session service module. */
  refresh(): void {
    this.snapshotValues = this.deviceSnapshots(this.state.blocks);
    this.syncSelected();
  }

  /** Applies the blob. */
  applyBlob(blob: Uint8Array): ServerMessage[] {
    forgetControlSync(this);
    this.editor.setEditBuffer(blob, 0.4);
    this.undoBlobs.length = 0;
    this.redoBlobs.length = 0;
    this.adopt(blob);
    this.currentPreset.modified = true;
    return this.messages();
  }

  /** Marks a confirmed metronome change as pending without adding an undo entry or writing the preset. */
  markMetronomeChanged(): void {
    this.currentPreset.modified = true;
    this.metronomeDirty = true;
  }

  /** Returns the device state. */
  private deviceState(): LivePresetState {
    const setlist = this.currentPreset.setlist;
    const names = this.editor.presetNames(setlist).filter((name) => name);
    const number = this.currentPreset.preset;
    const name = this.currentPreset.name || (number < names.length ? (names[number] ?? "") : "");
    if (name && number < names.length) names[number] = name;
    const named = snapshotNames(this.sections);
    const snapshots = named.length > 0 ? named : ["SNAPSHOT 1"];
    const snapshot = Math.min(snapshotIndex(this.sections), snapshots.length - 1);
    const state: LivePresetState = {
      blocks: this.deviceBlocks(),
      selected: null,
      values: {},
      preset: { setlist, number, name },
      presets: names,
      snapshots,
      snapshotColours: snapshots.map((_, index) => snapshotColour(this.sections, index)),
      snapshot,
      tempo: tempo(this.sections) || (snapshotTempos(this.sections)[0] ?? 0) || 120.0,
      topology: [topologyWord(this.sections, 0), topologyWord(this.sections, 1)],
      captures: [],
      irs: [],
      versionCaptures: [],
      undoAt: this.undoBlobs.length,
      redo: this.redoBlobs.length > 0,
      presetRenameReady: true,
      presetRename: this.presetRename ? { ...this.presetRename } : null,
      looking: this.looking ? clone(this.looking) : null,
    };
    attachSlotState(this, state);
    this.attachSetlists(state);
    return state;
  }

  /** Attaches the setlists. */
  private attachSetlists(state: LivePresetState): void {
    if (this.setlistNames === null) {
      try {
        this.setlistNames = this.editor.setlistNames();
      } catch {
        this.setlistNames = [];
      }
    }
    if (this.setlistNames.length === 0) return;
    state.setlists = {
      names: [...this.setlistNames],
      shown: this.looking ? this.looking.setlist : this.currentPreset.setlist,
    };
  }

  /** Returns the boot messages. */
  override bootMessages(): ServerMessage[] {
    this.markRevision();
    // Read the slot and capture-store inventory before the state clone below is taken.
    const extra = [...(this.ports.library?.bootMessages?.() ?? []), ...(this.ports.bootMessages?.() ?? [])];
    const messages = super
      .bootMessages()
      .map((message) =>
        message.type === "options" ? { ...message, options: { ...message.options, level: true } } : message,
      );
    return [...messages, ...extra];
  }

  /** Implements the `messages` helper in the live session service module. */
  override messages(): ServerMessage[] {
    this.markRevision();
    this.state.topology = [topologyWord(this.sections, 0), topologyWord(this.sections, 1)];
    return [stateMessage(clone(this.state)), dspMessage(this.dspState())];
  }

  /** Marks this state snapshot with the session epoch and the next revision. */
  private markRevision(): void {
    this.syncRevision += 1;
    this.state.epoch = this.syncEpoch;
    this.state.revision = this.syncRevision;
    if (this.syncTrace?.enabled) this.state.liveTrace = true;
  }

  /** Returns the library view. */
  override libraryView(): DemoLibraryView {
    return this.ports.library?.view?.() ?? super.libraryView();
  }

  /** Implements the `changeLook` helper in the live session service module. */
  override changeLook(value: unknown): ServerMessage[] {
    const answer = super.changeLook(value);
    if (answer[0]?.type !== "look") return answer;
    try {
      this.ports.settings?.save(this.settings);
    } catch (error) {
      this.trace(`floor look: could not keep the look settings (${errorText(error)})`);
    }
    try {
      return [...answer, ...(this.ports.floor?.messages?.(true) ?? [])];
    } catch (error) {
      this.trace(`floor look: could not read the Floor look state (${errorText(error)})`);
      return answer;
    }
  }

  /** Handles the request. */
  protected override handleRequest(request: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    if (!isRecord(request) || typeof request.name !== "string") return this.notice("Invalid request.");
    const answer = liveAction(this, request.name, request.value);
    return answer === undefined ? super.handleRequest(request) : answer;
  }

  /** Implements the `presetDocument` helper in the live session service module. */
  presetDocument(): LivePresetDocument {
    return presetDocument(this);
  }

  /** Imports the document. */
  importDocument(document: unknown): ServerMessage[] {
    return importDocument(this, document);
  }

  /** Implements the `nativeHost` helper in the live session service module. */
  private nativeHost(): LiveNativeHost {
    return liveNativeHost(this);
  }

  /** Imports the native data. */
  importNativeData(data: Uint8Array, filename: string): ServerMessage[] | Promise<ServerMessage[]> {
    if (!filename.toLowerCase().endsWith(".hlx")) {
      return this.notice("The live session imports .hlx presets; .hls and .hlb containers remain in the demo.");
    }
    if (!this.ports.native) return this.notice("The .hlx importer is not available in this live session yet.");
    return this.ports.native.importNative(data, filename, this.nativeHost());
  }

  /** Exports the native data. */
  async exportNativeData(suffix = ".hls"): Promise<[string, Uint8Array] | null> {
    if (!this.ports.native) return null;
    return this.ports.native.exportNative(suffix, this.nativeHost());
  }

  /** Reads unit truth and reconciles pending control state, for a visibility catch-up. */
  reconcileFromUnit(): ServerMessage[] {
    return reconcileUnitWithDevice(this);
  }

  /** Returns the current queue, gesture and notification health diagnostics. */
  controlSyncState(): ControlSyncState {
    return controlSyncStateOf(this);
  }

  /** Adopts the unit's state after a notification has arrived. */
  pollUnitNotifications(): ServerMessage[] {
    const expired = expireControlWrites(this);
    const notices = this.editor.pollNotifications?.() ?? [];
    if (notices.length > 0) this.syncTrace?.mark("notification", `count=${notices.length}`);
    if (notices.length > 0) return consumeUnitNotifications(this, notices);
    if (expired || this.unitReconcilePending) return reconcileUnitWithDevice(this);
    return [];
  }

  /** Implements the `deviceStatus` helper in the live session service module. */
  deviceStatus(): LiveDeviceStatus {
    return readDeviceStatus(this, this.modelName);
  }

  /** Implements the `close` operation. */
  close(): void {
    forgetControlSync(this);
    this.editor.port?.stopHeartbeat?.();
    try {
      this.editor.close();
    } catch {
      // The USB link may already be gone; closing is best effort.
    }
  }

  /** Implements the `dispose` helper in the live session service module. */
  override dispose(): void {
    this.close();
    super.dispose();
  }
}
