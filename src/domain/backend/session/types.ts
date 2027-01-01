// Session state, catalog and injected-port types for the offline Workbench demo.

import type { LiveParityPort } from "../live/liveParityDispatch";
import type { ServerMessage } from "../../../shared/protocol/messages";
import type { Catalog } from "../../../shared/types/catalog";
import type { IconResolver, LibraryRow } from "../library";
import type { IconRules } from "../library/icons";
import type { CatalogEntry, UnknownRecord } from "../library/types";

export type ParamValue = number | boolean | string | null;

export interface SessionModelParam {
  id?: string;
  name?: string;
  default?: ParamValue;
  min?: number;
  max?: number;
  kind?: string;
  whole?: boolean;
  [key: string]: unknown;
}

export interface SessionCatalogModel {
  name?: string;
  category?: string;
  key?: string;
  tint?: number[];
  bypass?: boolean;
  stereo?: boolean;
  params?: SessionModelParam[];
  [key: string]: unknown;
}

export interface SessionCatalog extends Catalog {
  models?: Record<string, SessionCatalogModel>;
  nam?: string[];
  loads?: Record<string, number>;
  loadsStereo?: Record<string, number>;
  scenes?: Record<string, unknown>;
  pictures?: Record<string, unknown>;
  lists?: { name?: string; folders?: { models?: string[] }[] }[];
  inputs?: string[];
  outputs?: string[];
  ledColors?: string[];
}

export interface SessionBlock {
  dsp: number;
  id: string;
  model: string;
  position: number;
  path: number;
  enabled: boolean;
  stereo?: boolean;
  slot?: number;
  input?: number;
  output?: number;
  values?: Record<string, ParamValue>;
  [key: string]: unknown;
}

export interface CaptureRow {
  slot: number;
  id?: string;
  name?: string;
  gear?: string;
  icon?: string;
  [key: string]: unknown;
}

interface IrRow {
  slot: number;
  name?: string;
  [key: string]: unknown;
}

interface SessionPresetRef {
  setlist: number;
  number: number;
  name: string;
}

export interface DemoPresetState {
  blocks: SessionBlock[];
  selected: { dsp: number; id: string } | null;
  values: Record<string, ParamValue>;
  preset: SessionPresetRef;
  presets: string[];
  snapshots: string[];
  snapshot: number;
  tempo: number;
  topology: string[];
  captures: CaptureRow[];
  irCaptures?: CaptureRow[];
  irs: IrRow[];
  versionCaptures: unknown[];
  undoAt: number;
  redo: boolean;
  otherCaptures?: unknown[];
  assign?: DemoAssignment | null;
  [key: string]: unknown;
}

export interface SnapshotBlockRecord {
  enabled: boolean;
  values: Record<string, ParamValue>;
}

export type SnapshotValueRecord = Record<string, SnapshotBlockRecord>;

export interface ControlAssignment {
  controller: number;
  min?: number;
  max?: number;
  cc?: number;
  [key: string]: unknown;
}

export interface FootswitchAssignment {
  index: number | null;
  color: number;
  label: string;
  momentary: boolean;
  enabled: boolean;
  cc: number;
  [key: string]: unknown;
}

export interface DemoAssignment {
  dsp: number;
  id: string;
  controls: Record<string, ControlAssignment>;
  footswitch: FootswitchAssignment;
  snapshots?: { on: boolean; values: Record<string, ParamValue> }[];
  [key: string]: unknown;
}

export interface DemoLibraryView {
  rows: LibraryRow[];
  problem: null;
  pictures: Record<string, string>;
  groups: { label: string; ids: string[]; uploaded?: boolean }[];
  gears: Record<string, string>;
  instruments: Record<string, string>;
  [key: string]: unknown;
}

export interface TonePort {
  choose(): ServerMessage[] | Promise<ServerMessage[]>;
  cancel(): ServerMessage[] | Promise<ServerMessage[]>;
  /** Loads a tone picked in the embedded TONE3000 view through the same tone flow. */
  pick?(toneId: number): ServerMessage[];
  status: Record<string, unknown>;
  subscribe?(listener: (status: Record<string, unknown>) => void): () => void;
}

export interface NamConverterPort {
  available(): boolean;
  convert(data: Uint8Array, filename: string): Uint8Array | Promise<Uint8Array>;
}

export interface NativeContainerPort {
  read(data: Uint8Array, filename: string): NativeContainer | null | Promise<NativeContainer | null>;
  write(payload: UnknownRecord, wrapper: unknown, suffix: string, name: string): Uint8Array | Promise<Uint8Array>;
}

export interface NativeContainer {
  payload: UnknownRecord;
  wrapper: unknown;
  name: string;
}

export interface DemoSessionOptions {
  settings?: UnknownRecord;
  pictures?: Record<string, string>;
  iconRules?: IconRules;
  uploadedIcons?: ReadonlySet<string>;
  icons?: IconResolver;
  pickerGroups?: { label: string; ids: string[] }[];
  tone?: TonePort;
  namConverter?: NamConverterPort;
  nativeContainer?: NativeContainerPort;
  parity?: LiveParityPort;
}

export interface DemoContext {
  readonly catalog: SessionCatalog;
  readonly settings: UnknownRecord;
  readonly libraryEntries: Record<string, CatalogEntry>;
  readonly demoPictures: Record<string, string>;
  readonly namBytes: Record<string, Uint8Array>;
  state: DemoPresetState;
  snapshotValues: SnapshotValueRecord[];
  demoAssignments: Record<string, DemoAssignment>;
  undoStack: [DemoPresetState, SnapshotValueRecord[], Record<string, DemoAssignment>][];
  redoStack: [DemoPresetState, SnapshotValueRecord[], Record<string, DemoAssignment>][];
  look: Record<string, unknown>;
  tonePreview: string | null;
  beginEdit(): void;
  commitEdit(): void;
  editStart(block: SessionBlock, key: string, phase: string): void;
  record(block: SessionBlock, snapshot?: number): SnapshotBlockRecord;
  identity(block: SessionBlock): string;
  findBlock(value: unknown, chainOnly?: boolean): SessionBlock | null;
  stereoFigure(symbol: unknown, stereo: unknown): number;
  stereoVersion(symbol: string, value: unknown): boolean | null;
  offeredModels(): Set<string>;
  dspCost(dsp: number, extra?: SessionBlock, moving?: SessionBlock, exclude?: SessionBlock): number;
  syncSelected(): void;
  resetBlockSnapshots(block: SessionBlock): void;
  applySnapshot(): void;
  libraryView(): DemoLibraryView;
  libraryMessage(): ServerMessage[];
  messages(): ServerMessage[];
  push(...messages: ServerMessage[]): void;
  notice(text: string): ServerMessage[];
  hasSplit(dsp: number): boolean;
  hasJoin(dsp: number): boolean;
  refreshTopology(): void;
}
