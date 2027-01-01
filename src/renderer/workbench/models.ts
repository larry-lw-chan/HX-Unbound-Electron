// Typed view models the Workbench page renders. The facade's services build these shapes; components read them
// through WorkbenchContext.

export * from "./inspector-models";

export interface ConfirmModel {
  id: number;
  message: string;
  okLabel: string;
  withInput: boolean;
  initial: string;
}

export interface ViewFrame {
  layout?: string;
  full?: string;
  half?: string;
  drawer?: string;
  rail?: string;
  sidebar?: boolean;
}

interface SnapshotItemModel {
  index: number;
  name: string;
  on: boolean;
  /** The Floor's colour of the snapshot (0 automatic, 1..11), when read. */
  colour?: number | null;
}

export interface SnapshotsModel {
  hidden: boolean;
  group: number;
  items: SnapshotItemModel[];
  more: boolean;
  otherLabel: string;
  otherTitle: string;
}

export interface ViewHeaderModel {
  title: string;
  sub: string;
  canShrink: boolean;
  shrinkWords: string;
  shrinkIcon: string;
  backIcon: string;
}

export interface PresetBarModel {
  hasPreset: boolean;
  listed: boolean;
  number: string;
  name: string;
  nameTitle: string;
  setlist: string;
  edited: boolean;
  holding?: boolean;
  saveLabel?: string;
}

export interface TransportModel {
  undoDisabled: boolean;
  redoDisabled: boolean;
  undoBusy: boolean;
  redoBusy: boolean;
  tempo: string | null;
}

export interface AppMenuModel {
  layouts: Array<{
    name: string;
    label: string;
    words: string;
    tag: string;
    ready: boolean;
    on: boolean;
    thumb: string;
  }>;
  menuRow: boolean;
  menuBar: boolean;
  realNames: boolean;
  checkLabel: string;
}

export interface PresetRenameModel {
  preset?: string;
  value: string;
  limit: number;
}

export interface SnapshotRenameModel {
  index: number;
  value: string;
  limit: number;
}

export interface PresetListRow {
  index: number;
  pinned: boolean;
  current: boolean;
  number: string;
  name: string;
  title: string;
}

interface PresetListSetlist {
  index: number;
  name: string;
  shown: boolean;
  loaded: boolean;
  count: string | null;
}

export interface PresetListModel {
  left: number;
  two: boolean;
  pinnedRows: PresetListRow[];
  rows: PresetListRow[];
  setlists: PresetListSetlist[];
  shownName: string;
  shownIndex: number;
  readState: string;
  wait: { failed?: boolean } | null;
}

export interface LeaveModel {
  id: number;
  title: string;
  message: string;
  saveLabel: string;
  dropTitle: string;
  saveTitle: string;
}

export interface PicturePickerModel {
  id?: string;
  name?: string;
  icon?: string;
  iconChosen?: boolean;
}

interface ToolLook {
  stage: { background: string; pictureUrls: string[]; title: string; sub: string };
  [key: string]: unknown;
}

export interface ToolCardModel {
  half: string;
  title: string;
  line?: string;
  hint?: string;
  icon?: string;
  canExpand?: boolean;
  demo?: boolean;
  look?: ToolLook | null;
}

interface MiniBlockModel {
  block: import("../../shared/types/preset").Block;
  name: string;
  pictures: string[];
  tint: number[];
  enabled: boolean;
  on: boolean;
  tgt: boolean;
}

export interface MiniRowModel {
  dsp: number;
  blocks: MiniBlockModel[];
}

export interface StageModel {
  on: boolean;
  key: string;
  picture: string;
  focus: number[] | null;
}

export interface RailButtonModel {
  name?: string;
  words?: string;
  icon?: string;
  cls?: string;
  title?: string;
  on?: boolean;
  sep?: boolean;
}

export interface RailModel {
  ariaLabel?: string;
  hidden?: boolean;
  items?: RailButtonModel[];
  rail?: RailButtonModel[];
  tools?: RailButtonModel[] | null;
  toolboxImplicit?: boolean;
}

export interface DrawerRowModel {
  item: { slot: number; [key: string]: unknown };
  name: string;
  sub: string;
  on: boolean;
  slotText: string;
  title: string;
  pictureUrls: string[];
}

interface DrawerSectionModel {
  group: string;
  rows: DrawerRowModel[];
}

interface DrawerChipModel {
  group: string;
  label: string;
  count: number;
  on: boolean;
}

export interface DrawerModel {
  which: "captures" | "irs";
  title: string;
  countText: string;
  search: string;
  query: string;
  kinds: boolean;
  chips: DrawerChipModel[];
  rows: DrawerSectionModel[];
  trouble: string;
  empty: string;
  foot: string;
  dropHint: string;
  canManage: boolean;
  expandIcon: string;
  irIcon: string;
}

interface LibraryDragTargetModel {
  kind: "tile" | "slot";
  dsp: number;
  id?: string;
  lane?: number;
  place?: number;
}

export interface LibraryDragModel {
  which: string;
  dragClass?: string;
  tint?: number[];
  slot?: number;
  pictureUrls?: string[];
  irIcon?: string;
  allowed: number[];
  target?: LibraryDragTargetModel | null;
  x?: number;
  y?: number;
}

export interface PresetDrawerRowModel {
  index: number;
  number: string;
  name: string;
  current: boolean;
  blank: boolean;
  pinned: boolean;
  title: string;
}

interface PresetDrawerStripModel {
  lookedAtName: string;
  loadedName: string;
  loadedSetlistName: string;
  backLabel: string;
  backIndex: number;
}

export interface PresetDrawerModel {
  headerSide: string;
  canExpand: boolean;
  expandIcon: string;
  setlists: Array<{ index: number; label: string }>;
  shownSetlist: number | null;
  shownName: string;
  setlistExists: boolean;
  query: string;
  rows: PresetDrawerRowModel[];
  pinnedRows: PresetDrawerRowModel[];
  readState: string;
  wait: boolean;
  emptyText: string;
  strip: PresetDrawerStripModel | null;
  center: boolean;
}

export interface DrawerMenuItem {
  x: number;
  y: number;
  which: "captures" | "irs";
  item: DrawerRowModel["item"];
  name: string;
}
