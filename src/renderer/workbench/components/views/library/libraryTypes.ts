// View-model shapes the Workbench's library view renders (built by LibraryService from the server snapshot).

import type { SlotRow } from "../../../../../domain/workbench";
import type { Block, PresetRef } from "../../../../../shared/types/preset";
import type { AmpNumber } from "../../../../../shared/types/floorCapture";

export type LibraryAsk = (name: string, value?: unknown) => void;
export type LibraryConfirm = (message: string, okLabel?: string, withInput?: boolean | string) => Promise<unknown>;

export interface LibraryVersionInfo {
  name: string;
  detail: string;
}

export interface LibraryVersion {
  key: string;
  label?: string;
  block?: string;
  quality?: string;
  error?: number | null;
  [key: string]: unknown;
}

export interface LibraryCaptureRow {
  id: string;
  name: string;
  gear: string;
  gearLabel: string;
  aliases?: string[];
  added: string;
  source: string;
  irSlots: number[];
  versionSlots: Record<string, number[]>;
  slotState: string;
  rememberedSlots: number[];
  canTrain: boolean;
  pendingSlots: number[];
  icon: string;
  iconChosen?: boolean;
  iconAuto?: string;
  instrument: string;
  instrumentChosen: boolean;
  versions: LibraryVersion[];
  defaultVersion: string;
  [key: string]: unknown;
}

interface LibraryCatalogModel {
  pictures?: string[];
  [key: string]: unknown;
}

interface LibraryCatalogScene {
  small?: { picture?: string } | null;
  [key: string]: unknown;
}

export interface LibraryCatalog {
  models?: Record<string, LibraryCatalogModel>;
  scenes?: { studio?: LibraryCatalogScene | null; [key: string]: unknown } | null;
  captures?: { pictures?: string[]; [key: string]: unknown } | null;
  [key: string]: unknown;
}

interface LibraryProblem {
  text?: string;
  folder?: string;
  [key: string]: unknown;
}

export interface LibraryLibrary {
  rows: LibraryCaptureRow[];
  problem?: LibraryProblem | null;
  pictures: Record<string, string>;
  gears: Record<string, string>;
  instruments: Record<string, string>;
  groups?: unknown[];
  [key: string]: unknown;
}

export interface LibraryVersionCapture {
  slot?: number;
  id?: string;
  version?: number | string;
  [key: string]: unknown;
}

export interface LibraryStateView {
  captures?: unknown;
  irs?: unknown;
  otherCaptures?: unknown;
  versionCaptures?: LibraryVersionCapture[];
  /** The one-number amp view on a version-store Floor: every amp by number with its versions. */
  amps?: AmpNumber[];
  blocks?: Block[];
  preset?: PresetRef | null;
  clearing?: number[];
  slot128?: { name?: string } | null;
  [key: string]: unknown;
}

interface LibraryFilter {
  where: string;
  gear: string | null;
  instrument: string;
  query: string;
  sort: string;
  layout: string;
}

export interface LibrarySlotFilter {
  filter: string;
  query: string;
  selected: number | null;
  checked: number[];
}

export interface LibraryPreview {
  name?: string;
  when?: string;
  onBlock?: boolean;
  [key: string]: unknown;
}

interface LibraryToolsStatus {
  ready?: boolean;
  running?: boolean;
  removable?: boolean;
  text?: string;
  error?: string;
  cancelled?: boolean;
  ask?: { n: number; do?: string } | null;
  [key: string]: unknown;
}

interface LibraryOptimizeStatus {
  id?: string;
  key?: string;
  running?: boolean;
  done?: boolean;
  step?: number;
  steps?: number;
  error?: string;
  [key: string]: unknown;
}

export interface LibraryLightStatus {
  id?: string;
  key?: string;
  running?: boolean;
  done?: boolean;
  step?: number;
  steps?: number;
  best?: number;
  before?: number | null;
  after?: number;
  layers?: number;
  name?: string;
  error?: string;
  cancelled?: boolean;
  [key: string]: unknown;
}

export interface LibraryListenStatus {
  id?: string;
  key?: string;
  running?: boolean;
  which?: string;
  playing?: string;
  source?: string;
  label?: string;
  error?: string;
  [key: string]: unknown;
}

export type LibraryReplaceEntry = [number, string, string[]?];

export interface LibraryFloorStatus {
  navigation?: boolean;
  can_install?: boolean;
  can_audition?: boolean;
  busy?: boolean;
  trial?: unknown;
  replace?: LibraryReplaceEntry[];
  can_train?: boolean;
  can_optimize?: boolean;
  levelPage?: boolean;
  text?: string;
  light?: LibraryLightStatus | null;
  optimize?: LibraryOptimizeStatus | null;
  listen?: LibraryListenStatus | null;
  listen_source?: string;
  tools?: LibraryToolsStatus | null;
  nam_load?: number;
  pedal_load?: number;
  lite16_load?: number;
  lite14_load?: number;
  pedal_block?: boolean;
  lite16_block?: boolean;
  lite14_block?: boolean;
  block_model?: string;
  block_slot?: number | null;
  [key: string]: unknown;
}

interface LibraryWords {
  trouble: string;
  empty: string;
  none: string;
}

interface LibraryTab {
  key: string;
  label: string;
  [key: string]: unknown;
}

export interface LibraryViewModel {
  tab: string;
  tabs: LibraryTab[];
  library: LibraryLibrary;
  state: LibraryStateView | null;
  catalog: LibraryCatalog | null;
  rows: LibraryCaptureRow[];
  all: LibraryCaptureRow[];
  selected: string;
  captureChecked: string[];
  filter: LibraryFilter;
  slot: LibrarySlotFilter;
  floorStatus?: LibraryFloorStatus;
  session?: string;
  usage: unknown;
  previews: LibraryPreview[];
  demo: boolean;
  words?: LibraryWords;
}

export interface LibraryExpandedModel extends LibraryViewModel {
  ask: LibraryAsk;
  confirm: LibraryConfirm;
}

export interface LibraryResolvedModel extends LibraryExpandedModel {
  state: LibraryStateView;
  catalog: LibraryCatalog;
}

export interface LibraryVersionsData extends LibraryExpandedModel {
  busy?: boolean;
  toolsRunning?: boolean;
  toolsText?: string | null;
  toolsError?: string | null;
  toolsCancelled?: boolean | null;
  toolsBusy?: boolean;
  optimize?: LibraryOptimizeStatus | null;
  optimizeRunning?: boolean;
  lightRunning?: boolean;
  lightText?: string;
}

export interface LibrarySlotUser {
  setlist: string | number | null | undefined;
  preset: string | number;
  name: string;
}

export interface LibrarySlotView extends SlotRow {
  users: LibrarySlotUser[];
  here: boolean;
  libRow: LibraryCaptureRow | null;
  version: string | null;
  pictureUrls: string[];
}

export interface LibraryDialogRow {
  slot: number;
  name: string;
  kind?: string;
  users?: LibrarySlotUser[];
  here?: boolean;
  libRow?: LibraryCaptureRow | null;
  version?: string | null;
  inLibrary?: boolean;
}

export interface LibraryVersionPlace {
  slots: number[];
  presets: number;
  removable: boolean;
  text: string;
}

export type LibraryDialogState =
  | { kind: "clear"; rows: LibraryDialogRow[] }
  | { kind: "clearUnused"; rows: LibraryDialogRow[] }
  | { kind: "replace128"; name: string }
  | { kind: "lighter"; row: LibraryCaptureRow }
  | { kind: "layers"; row: LibraryCaptureRow }
  | { kind: "tools"; what?: string };
