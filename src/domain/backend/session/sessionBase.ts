// Shared page-state plumbing from session_base.py: state records, DSP meter, selected block
// synchronization, look changes, library view and the poll queue.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import type { LiveParityPort } from "../live/liveParityDispatch";
import type { CatalogEntry, UnknownRecord } from "../library/types";
import { clone } from "./bytes";
import { defaultValues } from "./demoState";
import { buildLibraryView, type LibraryViewOptions } from "./libraryView";
import { lookChange, lookView } from "./look";
import { ensureNamModels } from "./namModels";
import {
  catalogMessage,
  dspMessage,
  libraryMessage,
  lookMessage,
  navigateMessage,
  notice,
  optionsMessage,
  stateMessage,
} from "./messages";
import { roundOne } from "./settings";
import { resetSnapshotsForBlock } from "./snapshots";
import {
  applySavedControls,
  assignmentSnapshots,
  defaultControls,
  footswitchFor,
  offeredModelsFromCatalog,
} from "./selection";
import type {
  DemoAssignment,
  DemoContext,
  DemoLibraryView,
  DemoPresetState,
  DemoSessionOptions,
  NamConverterPort,
  NativeContainerPort,
  SessionBlock,
  SessionCatalog,
  SnapshotBlockRecord,
  SnapshotValueRecord,
  TonePort,
} from "./types";

export abstract class SessionBase implements DemoContext {
  readonly catalog: SessionCatalog;
  readonly settings: UnknownRecord;
  readonly demoPictures: Record<string, string>;
  readonly namBytes: Record<string, Uint8Array> = {};
  readonly libraryEntries: Record<string, CatalogEntry> = {};
  state!: DemoPresetState;
  snapshotValues: SnapshotValueRecord[] = [];
  demoAssignments: Record<string, DemoAssignment> = {};
  look: Record<string, unknown>;
  tonePreview: string | null = null;
  gesture: { identity: string; key: string } | null = null;
  undoStack: [DemoPresetState, SnapshotValueRecord[], Record<string, DemoAssignment>][] = [];
  redoStack: [DemoPresetState, SnapshotValueRecord[], Record<string, DemoAssignment>][] = [];
  nativeOriginal: UnknownRecord | null = null;
  nativeWrapper: unknown = null;
  tonePort: TonePort | undefined;
  readonly parity: LiveParityPort | undefined;
  readonly namConverter: NamConverterPort | undefined;
  readonly nativeContainer: NativeContainerPort | undefined;
  private readonly viewOptions: LibraryViewOptions;
  private readonly events: ServerMessage[] = [];

  /** Initializes the SessionBase instance and its dependencies. */
  constructor(catalog: SessionCatalog, options: DemoSessionOptions = {}) {
    this.catalog = catalog;
    this.settings = options.settings ?? {};
    this.demoPictures = options.pictures ?? {};
    this.tonePort = options.tone;
    this.parity = options.parity;
    this.namConverter = options.namConverter;
    this.nativeContainer = options.nativeContainer;
    this.viewOptions = {
      iconRules: options.iconRules,
      icons: options.icons,
      pickerGroups: options.pickerGroups,
      uploadedIcons: options.uploadedIcons,
    };
    ensureNamModels(this.catalog);
    this.look = lookView(this.settings);
  }

  /** Implements the `handle` operation. */
  handle(request: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    return this.handleRequest(request);
  }

  /** Handles the request. */
  protected handleRequest(request: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    if (!isRecord(request) || typeof request.name !== "string") return notice("Invalid request.");
    const { name, value } = request;
    if (name === "select") return this.selectBlock(value);
    if (name === "menu") {
      return value === "focus" ? [navigateMessage("/focus")] : notice("This action is not available in this session.");
    }
    if (name === "exit") return [navigateMessage("/")];
    if (name === "look") return this.changeLook(value);
    if (name === "poll") return this.pollMessages();
    return notice("This action is not available in this session.");
  }

  /** Selects the block. */
  private selectBlock(value: unknown): ServerMessage[] {
    const block = this.findBlock(value, true);
    if (!block) return notice("The block is not in this session's preset.");
    this.state.selected = { dsp: block.dsp, id: block.id };
    this.syncSelected();
    return this.messages();
  }

  /** Implements the `push` helper in the session base module. */
  push(...messages: ServerMessage[]): void {
    for (const message of messages) {
      if (isRecord(message)) this.events.push(message as unknown as ServerMessage);
    }
  }

  /** Returns the poll messages. */
  pollMessages(): ServerMessage[] {
    return this.events.splice(0, this.events.length);
  }

  /** Returns the boot messages. */
  bootMessages(): ServerMessage[] {
    return [
      catalogMessage(this.catalog),
      { type: "dspCosts", costs: {} },
      stateMessage(clone(this.state)),
      dspMessage(this.dspState()),
      lookMessage(clone(this.look)),
      ...this.libraryMessage(),
      optionsMessage({ layout: "workbench" }),
      { type: "shown", shown: true },
    ] as ServerMessage[];
  }

  /** Implements the `dispose` helper in the session base module. */
  dispose(): void {
    this.events.length = 0;
  }

  /** Finds the block. */
  findBlock(value: unknown, chainOnly = true): SessionBlock | null {
    if (!isRecord(value)) return null;
    const dsp = value.dsp;
    const ident = value.id;
    return (
      this.state.blocks.find(
        (block) => block.dsp === dsp && block.id === ident && (!chainOnly || String(block.id).startsWith("block")),
      ) ?? null
    );
  }

  /** Implements the `identity` helper in the session base module. */
  identity(block: SessionBlock): string {
    return `${block.dsp}:${block.id}`;
  }

  /** Implements the `stereoFigure` helper in the session base module. */
  stereoFigure(symbol: unknown, stereo: unknown): number {
    if (typeof symbol !== "string") return 0;
    const stereoFigure = stereo === true ? this.catalog.loadsStereo?.[symbol] : undefined;
    const figure = stereoFigure !== undefined ? stereoFigure : (this.catalog.loads?.[symbol] ?? 0);
    return Number(figure);
  }

  /** Implements the `record` helper in the session base module. */
  record(block: SessionBlock, snapshot?: number): SnapshotBlockRecord {
    const index = snapshot ?? this.state.snapshot ?? 0;
    const records = this.snapshotValues[index] ?? (this.snapshotValues[index] = {});
    const identity = this.identity(block);
    const existing = records[identity];
    if (existing) return existing;
    const created: SnapshotBlockRecord = {
      enabled: block.enabled ?? true,
      values: defaultValues(this.catalog.models?.[block.model]),
    };
    records[identity] = created;
    return created;
  }

  /** Synchronizes the selected. */
  syncSelected(): void {
    const selected = this.state.selected;
    const block = isRecord(selected) ? this.findBlock(selected, false) : null;
    if (!block) {
      this.state.selected = null;
      this.state.values = {};
      this.state.assign = null;
      return;
    }
    const record = this.record(block);
    block.enabled = record.enabled;
    this.state.values = clone(record.values);
    const model = this.catalog.models?.[block.model] ?? {};
    const saved = this.demoAssignments[this.identity(block)] ?? {
      dsp: block.dsp,
      id: block.id,
      controls: {},
      footswitch: { index: null, color: 0, label: "", momentary: false, enabled: true, cc: 0 },
    };
    const controls = defaultControls(model.params ?? []);
    applySavedControls(controls, saved);
    const snapshots = assignmentSnapshots(this, block);
    const footswitch = footswitchFor(saved);
    const assignment: DemoAssignment = {
      dsp: block.dsp,
      id: block.id,
      controls,
      footswitch,
      snapshots,
    };
    this.state.assign = assignment;
    this.demoAssignments[this.identity(block)] = clone(assignment);
  }

  /** Implements the `dspCost` helper in the session base module. */
  dspCost(dsp: number, extra?: SessionBlock, moving?: SessionBlock, exclude?: SessionBlock): number {
    let total = 0;
    for (const block of this.state.blocks) {
      if (!String(block.id).startsWith("block") || block === moving || block === exclude || block.dsp !== dsp) continue;
      total += this.stereoFigure(block.model, block.stereo);
    }
    if (extra) total += this.stereoFigure(extra.model, extra.stereo);
    if (moving) total += this.stereoFigure(moving.model, moving.stereo);
    return total;
  }

  /** Returns the DSP state. */
  dspState(): { used: number; budget: number; level: string }[] {
    return [0, 1].map((dsp) => {
      const cost = this.dspCost(dsp);
      return { used: roundOne(cost), budget: 75, level: cost > 75 ? "over" : "" };
    });
  }

  /** Implements the `messages` helper in the session base module. */
  messages(): ServerMessage[] {
    this.state.topology = [this.topologyWord(0), this.topologyWord(1)];
    return [stateMessage(clone(this.state)), dspMessage(this.dspState())];
  }

  /** Implements the `notice` helper in the session base module. */
  notice(text: string): ServerMessage[] {
    return notice(text);
  }

  /** Returns the library view. */
  libraryView(): DemoLibraryView {
    const view = buildLibraryView(this.libraryEntries, this.viewOptions);
    view.pictures = { ...view.pictures, ...this.demoPictures };
    if (Object.keys(this.demoPictures).length > 0) {
      view.groups.unshift({
        label: "Demo pictures",
        ids: Object.keys(this.demoPictures).reverse(),
        uploaded: true,
      });
    }
    return view;
  }

  /** Returns the library message. */
  libraryMessage(): ServerMessage[] {
    return [libraryMessage(this.libraryView())];
  }

  /** Implements the `changeLook` helper in the session base module. */
  changeLook(value: unknown): ServerMessage[] {
    const changed = lookChange(
      this.settings,
      value,
      this.state.preset,
      this.catalog.scenes ?? {},
      this.catalog.pictures ?? {},
      this.catalog.models ?? {},
    );
    if (Object.keys(changed).length === 0) return notice("That scene change is not available for this preset.");
    Object.assign(this.settings, changed);
    this.look = lookView(this.settings);
    return [lookMessage(clone(this.look))];
  }

  /** Checks the `hasSplit` condition. */
  hasSplit(dsp: number): boolean {
    return this.state.blocks.some((block) => block.id === "split" && block.dsp === dsp);
  }

  /** Checks the `hasJoin` condition. */
  hasJoin(dsp: number): boolean {
    return this.state.blocks.some((block) => block.id === "join" && block.dsp === dsp);
  }

  /** Implements the `topologyWord` helper in the session base module. */
  topologyWord(dsp: number): string {
    const hasB = this.state.blocks.some(
      (block) => block.path === 1 && String(block.id).startsWith("block") && block.dsp === dsp,
    );
    const split = this.hasSplit(dsp);
    const join = this.hasJoin(dsp);
    if (!hasB && !split && !join) return "A";
    return `${split ? "S" : ""}AB${join ? "J" : ""}`;
  }

  /** Implements the `refreshTopology` helper in the session base module. */
  refreshTopology(): void {
    for (const dsp of [0, 1]) {
      const laneB = this.state.blocks.some(
        (block) => block.dsp === dsp && block.path === 1 && String(block.id).startsWith("block"),
      );
      const split = this.hasSplit(dsp);
      const join = this.hasJoin(dsp);
      const word = laneB || split || join ? `${split ? "S" : ""}AB${join ? "J" : ""}` : "A";
      if (this.state.topology.length === 2) this.state.topology[dsp] = word;
    }
  }

  /** Applies the snapshot. */
  applySnapshot(): void {
    for (const block of this.state.blocks) {
      block.enabled = this.record(block).enabled;
    }
    this.syncSelected();
  }

  /** Resets the block snapshots. */
  resetBlockSnapshots(block: SessionBlock): void {
    resetSnapshotsForBlock(this, block);
  }

  /** Implements the `beginEdit` helper in the session base module. */
  beginEdit(): void {
    if (this.gesture !== null) return;
    this.undoStack.push([clone(this.state), clone(this.snapshotValues), clone(this.demoAssignments)]);
    this.undoStack = this.undoStack.slice(-40);
    this.redoStack = [];
  }

  /** Commits the edit. */
  commitEdit(): void {
    this.state.undoAt = Math.trunc(Number(this.state.undoAt ?? 0)) + 1;
    this.state.redo = false;
    this.gesture = null;
    this.syncSelected();
  }

  /** Implements the `editStart` helper in the session base module. */
  editStart(block: SessionBlock, key: string, phase: string): void {
    const gesture = { identity: this.identity(block), key };
    if (phase === "begin" || phase === "move" || phase === "end") {
      if (this.gesture?.identity !== gesture.identity || this.gesture?.key !== gesture.key) {
        this.gesture = null;
        this.beginEdit();
        this.gesture = gesture;
      }
      return;
    }
    this.gesture = null;
    this.beginEdit();
  }

  /** Implements the `stereoVersion` helper in the session base module. */
  stereoVersion(symbol: string, value: unknown): boolean | null {
    if (!isRecord(value) || typeof value.stereo !== "boolean") return null;
    const model = this.catalog.models?.[symbol] ?? {};
    return model.stereo ? value.stereo : null;
  }

  /** Implements the `offeredModels` helper in the session base module. */
  offeredModels(): Set<string> {
    return offeredModelsFromCatalog(this.catalog);
  }
}
