// Types and injected ports for the live USB session, ported from floor_live.py.

import type { ServerMessage } from "../../../shared/protocol/messages";
import type { WireMap } from "../helix/wireTypes";
import type { UnknownRecord } from "../library/types";
import type {
  DemoLibraryView,
  DemoPresetState,
  DemoSessionOptions,
  ParamValue,
  SessionBlock,
  SessionCatalog,
  SnapshotValueRecord,
  TonePort,
} from "../session/types";
import type { CurrentPreset } from "../usb/editor";
import type { TransportMessage, UsbMap, UsbValue } from "../usb/types";
import type { LiveParityPort } from "./liveParityDispatch";
import type { LiveScheduler } from "./liveSyncTypes";
import type { LiveSyncTrace } from "./liveSyncTrace";

export interface SymbolEntry {
  symbol: string;
  parameters: string[];
}

export type ModelDefaults = Record<string, Record<string, ParamValue>>;

export interface LiveModelContext {
  readonly catalog: SessionCatalog;
  readonly table: readonly SymbolEntry[];
  readonly bySymbol: ReadonlyMap<string, number>;
  readonly defaults: ModelDefaults;
}

export interface LiveClock {
  nowSeconds(): number;
  sleepSeconds(seconds: number): void;
}

/** The unit's editor service; its USB Editor and a fake unit both satisfy this shape. */
export interface LiveEditorChannel {
  request(command: number, params?: UsbValue | null): unknown;
}

export interface LiveEditor {
  info(): UsbMap | null;
  current(): CurrentPreset;
  editBuffer(): Uint8Array;
  setEditBuffer(blob: Uint8Array, settle?: number): void;
  presetNames(setlist?: number): string[];
  setlistNames(): string[];
  loadPreset(preset: number, setlist?: number, settle?: number): CurrentPreset;
  savePreset(setlist?: number, preset?: number, name?: string, settle?: number): void;
  renamePreset(setlist: number, preset: number, name: string, settle?: number): void;
  renameSetlist(setlist: number, name: string, settle?: number): void;
  clearBlock(block: number): void;
  setBlockModel(block: number, model: number, paired?: number | null): void;
  setBlockParam(block: number, index: number, value: boolean | number, options?: { float?: boolean }): void;
  setBlockEnabled(block: number, enabled: boolean): void;
  pollNotifications?(): UsbValue[];
  irSlots(): [number, string][];
  irDescriptor(slot: number): [string, number | null] | null;
  irSamples(slot: number): number[] | null;
  readIr(slot: number): [string, number[]] | null;
  uploadIr(slot: number, name: string, samples: readonly number[], options?: { timeout?: number }): void;
  renameIr(slot: number, name: string): void;
  clearIr(slot: number): void;
  close(): void;
  /** The raw editor channel for the small footswitch assignment opcodes, when the unit exposes it. */
  editor?: LiveEditorChannel;
  /** The librarian service channel used by capture-store and other non-editor commands. */
  librarian?: LiveEditorChannel;
  /** Receives the transport messages addressed to the link-bridge tool hosts. */
  setBridgeSink?(sink: ((message: TransportMessage) => void) | null): void;
  /** Writes one transport frame from a linked tool to the shared link. */
  writeBridgeFrame?(data: Uint8Array): void;
  port?: {
    readonly link?: { readonly product?: number };
    startHeartbeat?(interval?: number): void;
    stopHeartbeat?(): void;
  };
}

export type LiveLibraryAction = "library" | "levels" | "clear" | "prefs";

/** Deferred persistent-library operations; the session never writes user data itself. */
export interface LiveLibraryPort {
  handle(action: LiveLibraryAction, value: unknown): ServerMessage[] | Promise<ServerMessage[]>;
  view?(): DemoLibraryView;
  bootMessages?(): ServerMessage[];
  importNam?(data: Uint8Array, filename: string): ServerMessage[] | Promise<ServerMessage[]>;
  importCapture?(data: Uint8Array, filename: string): ServerMessage[] | Promise<ServerMessage[]>;
  importIr?(data: Uint8Array, filename: string): ServerMessage[];
  importPicture?(value: unknown): ServerMessage[];
  exportNam?(identity: string): [string, Uint8Array] | null;
  /** The live slot/capture state the page's Library and user-IR views read. */
  stateFields?(): Record<string, unknown>;
}

/** The User-IR slots and capture install port attached to the library once the session has its editor. */
export interface LiveSlotsPort {
  handle(action: LiveLibraryAction, value: unknown): ServerMessage[] | Promise<ServerMessage[]>;
  sync(): boolean;
  applyState(): void;
  stateFields(): Record<string, unknown>;
  importCapture(data: Uint8Array, filename: string): ServerMessage[] | Promise<ServerMessage[]>;
  importIr(data: Uint8Array, filename: string): ServerMessage[];
  bootMessages?(): ServerMessage[];
  close?(): void | Promise<void>;
}

export interface LiveAssignmentsPort {
  handle(value: unknown): ServerMessage[] | Promise<ServerMessage[]>;
  applyToState?(): void;
  forget?(): void;
}

export interface LiveFloorPort {
  handle(value: unknown): ServerMessage[] | Promise<ServerMessage[]>;
  saveLook(value?: unknown): ServerMessage[] | Promise<ServerMessage[]>;
  messages?(fresh?: boolean): ServerMessage[];
}

/** The live TONE3000 tray: the chosen capture's preview and its temporary store occupancy. */
export interface LiveTrayPort {
  handle(value: unknown): ServerMessage[] | Promise<ServerMessage[]>;
}

interface LiveSettingsPort {
  save(settings: UnknownRecord): void;
}

export interface LiveNativeHost {
  readonly catalog: SessionCatalog;
  readonly symbols: readonly SymbolEntry[];
  readonly defaults: ModelDefaults;
  readonly blob: Uint8Array;
  readonly presetName: string;
  applyBlob(blob: Uint8Array): ServerMessage[];
  readonly editor: LiveEditor;
  readonly clock: LiveClock;
  adoptNativeResult(blob: Uint8Array): ServerMessage[];
  restorePresetAfterNativeImport(): void;
  reportExportError?(message: string | null): void;
}

export interface LiveNativePort {
  importNative(data: Uint8Array, filename: string, host: LiveNativeHost): ServerMessage[] | Promise<ServerMessage[]>;
  exportNative(
    suffix: string,
    host: LiveNativeHost,
  ): [string, Uint8Array] | null | Promise<[string, Uint8Array] | null>;
}

/** The model identity the player's per-model defaults are keyed by. */
export interface LiveDefaultsKey {
  primaryModel: string;
  composite?: boolean;
  fxType?: number;
}

/** The PC's per-model parameter defaults the live session can read and write. */
export interface LiveDefaultsPort {
  get(key: LiveDefaultsKey): Record<string, number | string | boolean> | null;
  save(key: LiveDefaultsKey, values: Record<string, number | string | boolean>): void | Promise<void>;
  forget(key: LiveDefaultsKey): void | Promise<void>;
  list(): { key: LiveDefaultsKey; values: Record<string, number | string | boolean> }[];
}

export interface LiveDeferredPorts {
  library?: LiveLibraryPort;
  assignments?: LiveAssignmentsPort;
  floor?: LiveFloorPort;
  settings?: LiveSettingsPort;
  native?: LiveNativePort;
  tone?: TonePort;
  tray?: LiveTrayPort;
  parity?: LiveParityPort;
  defaults?: LiveDefaultsPort;
  bootMessages?(): ServerMessage[];
}

export interface LivePresetRename {
  setlist: number;
  number: number;
  name: string;
  state: "asked" | "ok" | "failed";
  error?: string;
}

export interface LiveLooking {
  setlist: number;
  state: "ok" | "failed";
  names: string[];
}

interface LiveSetlistState {
  names: string[];
  shown: number;
}

export interface LivePresetState extends DemoPresetState {
  /** Tempo Select (setting 14): per snapshot, per preset, or one global tempo; null when unknown. */
  tempoDestination?: "snapshot" | "preset" | "global" | null;
  presetRenameReady: boolean;
  presetRename: LivePresetRename | null;
  setlists?: LiveSetlistState;
  looking: LiveLooking | null;
}

export interface LiveSessionOptions extends DemoSessionOptions {
  editor: LiveEditor;
  symbolEntries: readonly SymbolEntry[];
  defaults?: ModelDefaults;
  ports?: LiveDeferredPorts;
  clock?: LiveClock;
  scheduler?: LiveScheduler;
  syncTrace?: LiveSyncTrace;
  trace?: (message: string) => void;
}

export interface LiveDeviceStatus {
  live: boolean;
  error?: string;
  model?: string;
  name?: string;
  preset?: number;
  setlist?: number;
  modified?: boolean;
  changed?: boolean;
}

export class LiveError extends Error {
  /** Initializes the LiveError instance and its dependencies. */
  constructor(message: string) {
    super(message);
    this.name = "LiveError";
  }
}

/** What the floor_live action handlers need from the session that owns the blob and state. */
export interface LiveHost {
  readonly catalog: SessionCatalog;
  readonly models: LiveModelContext;
  readonly editor: LiveEditor;
  readonly clock: LiveClock;
  readonly scheduler?: LiveScheduler;
  readonly syncTrace?: LiveSyncTrace;
  readonly syncEpoch?: string;
  readonly syncRevision?: number;
  readonly ports: LiveDeferredPorts;
  readonly tonePort?: TonePort;
  readonly settings: UnknownRecord;
  notificationsActive?: boolean;
  controlEchoUntil?: number;
  unitReconcilePending?: boolean;
  magic: string;
  sections: WireMap;
  blob: Uint8Array;
  state: LivePresetState;
  snapshotValues: SnapshotValueRecord[];
  currentPreset: CurrentPreset;
  /** Whether a confirmed metronome change keeps this preset unsaved after the edit buffer's own flag is cleared. */
  metronomeDirty?: boolean;
  presetRename: LivePresetRename | null;
  setlistNames: string[] | null;
  looking: LiveLooking | null;
  undoBlobs: Uint8Array[];
  redoBlobs: Uint8Array[];
  nativeExportError?: string | null;
  notice(text: string): ServerMessage[];
  messages(): ServerMessage[];
  /** Queue messages for the page's next poll (background job progress). */
  push(...messages: ServerMessage[]): void;
  findBlock(value: unknown, chainOnly?: boolean): SessionBlock | null;
  commitBlob(previous?: Uint8Array): void;
  refresh(): void;
  adopt(blob: Uint8Array): void;
  applyBlob(blob: Uint8Array): ServerMessage[];
  deviceBlocks(): SessionBlock[];
  deviceSnapshots(blocks: SessionBlock[]): SnapshotValueRecord[];
  syncSelected(): void;
  identity(block: SessionBlock): string;
  trace?(message: string): void;
}
