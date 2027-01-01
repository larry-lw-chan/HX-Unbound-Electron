// DemoSessionService: the offline Workbench host implementing ISessionService over the in-memory demo.

import type { ServerMessage } from "../../../shared/protocol/messages";
import { isRecord } from "../catalog/catalogRecord";
import { liveParityAction } from "../live/liveParityDispatch";
import { clone, isWholeNumber, stemOf, suffixOf } from "./bytes";
import {
  addAction,
  endpointAction,
  moveAction,
  moveSplitAction,
  removeAction,
  routeAction,
  splitTypeAction,
} from "./chainActions";
import { assignAction, captureAction, irAction, modelAction, setAction, snapValueAction } from "./blockActions";
import { importDocument as importDemoDocument, presetDocument, type DemoPresetDocument } from "./demoJson";
import {
  adoptToneCapture,
  attachSideSlots,
  exportNamData,
  importCaptureData,
  importDemoPicture,
  importIrData,
  importNamData,
  makeSnapshotValues,
  seedLibrary,
} from "./demoLibrary";
import { demoState } from "./demoState";
import { clearSlotsAction, demoToneAction, editLibraryAction, libraryFloorAction } from "./libraryActions";
import { floorMessage, navigateMessage, optionsMessage, pinsMessage, prefsMessage, toneMessage } from "./messages";
import { historyStep, renameAction, tempoAction } from "./presetActions";
import { SessionBase } from "./sessionBase";
import {
  PINS,
  PREFS,
  SCENE_PIN,
  LAYOUT,
  checkedLayout,
  checkedScenePin,
  layoutOf,
  pinsAfter,
  prefsAfter,
} from "./settings";
import type { DemoSessionOptions, SessionCatalog } from "./types";

const EDITABLE_ACTIONS = new Set([
  "select",
  "set",
  "model",
  "capture",
  "ir",
  "snapshot",
  "snapValue",
  "add",
  "remove",
  "move",
  "preset",
  "rename",
  "endpoint",
  "route",
  "assign",
  "undo",
  "redo",
  "look",
  "lookSave",
  "library",
  "levels",
  "clear",
  "demoTone",
  "tempo",
  "splitType",
  "moveSplit",
]);

const HARDWARE_ACTIONS = new Set(["floor", "tray", "levels", "library", "choose", "clear", "export"]);
const NATIVE_SUFFIXES = new Set([".hlx", ".hls", ".hlb"]);

export class DemoSessionService extends SessionBase {
  readonly kind = "demo" as const;

  /** Initializes the DemoSessionService instance and its dependencies. */
  constructor(catalog: SessionCatalog, options: DemoSessionOptions = {}) {
    super(catalog, options);
    this.state = demoState(catalog);
    seedLibrary(this);
    attachSideSlots(this);
    this.snapshotValues = makeSnapshotValues(catalog, this.state.blocks, this.state.snapshots.length);
    this.syncSelected();
  }

  /** Handles the request. */
  protected override handleRequest(request: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    if (!isRecord(request) || typeof request.name !== "string") return this.notice("Invalid demo request.");
    const { name, value } = request;
    const settingsAction = this.settingsAction(name, value);
    if (settingsAction) return settingsAction;
    if (name === "menu") {
      if (value === "focus") return [navigateMessage("/focus")];
      return this.notice("This action is not available in the offline demo.");
    }
    if (name === "exit") return [navigateMessage("/")];
    if (name === "floor") return this.floorAction(value);
    if (name === "tone") return this.toneAction(value);
    if (name === "poll") return this.pollMessages();
    const parity = liveParityAction(this, name, value);
    if (parity) return parity;
    if (!EDITABLE_ACTIONS.has(name)) return this.unavailableAction(name);
    return this.editableAction(name, value);
  }

  /** Implements the `settingsAction` helper in the demo session service module. */
  private settingsAction(name: string, value: unknown): ServerMessage[] | null {
    if (name === "layout") {
      const layout = checkedLayout(value);
      if (!layout) return this.notice("That layout is not available.");
      this.settings[LAYOUT] = layout;
      return [optionsMessage({ layout })];
    }
    if (name === "pin") {
      const pins = pinsAfter(this.settings, value);
      if (!pins) return this.notice("Invalid pin request.");
      this.settings[PINS] = pins;
      return [pinsMessage(pins)];
    }
    if (name === "prefs") {
      const prefs = prefsAfter(this.settings, value);
      if (!prefs) return this.notice("Invalid preferences.");
      this.settings[PREFS] = prefs;
      return [prefsMessage(prefs)];
    }
    if (name === "scenePin") {
      const pinned = checkedScenePin(value);
      if (pinned === null) return this.notice("Invalid scene pin state.");
      this.settings[SCENE_PIN] = pinned;
      return [optionsMessage({ layout: layoutOf(this.settings), scenePin: pinned })];
    }
    return null;
  }

  /** Implements the `floorAction` helper in the demo session service module. */
  private floorAction(value: unknown): ServerMessage[] {
    if (isRecord(value) && value.do === "refresh") {
      return [floorMessage({ demo: true, packs: [], choice: null })];
    }
    return this.notice("Floor art packs are not applied to the hardware in demo mode.");
  }

  /** Implements the `toneAction` helper in the demo session service module. */
  private toneAction(value: unknown): ServerMessage[] | Promise<ServerMessage[]> {
    const doing = isRecord(value) ? value.do : undefined;
    if (doing === "choose" || doing === "cancel") {
      if (!this.tonePort) return this.notice("TONE3000 is not available in this demo session.");
      return doing === "choose" ? this.tonePort.choose() : this.tonePort.cancel();
    }
    return [toneMessage(this.tonePort?.status ?? {})];
  }

  /** Implements the `unavailableAction` helper in the demo session service module. */
  private unavailableAction(name: string): ServerMessage[] {
    if (name === "save") {
      return this.notice("Saving is disabled in the offline demo: nothing is written to the Floor.");
    }
    if (HARDWARE_ACTIONS.has(name)) {
      return this.notice("Use the import and export commands; this hardware action is disabled in the offline demo.");
    }
    return this.notice("This action is not available in the offline demo.");
  }

  /** Implements the `editableAction` helper in the demo session service module. */
  private editableAction(name: string, value: unknown): ServerMessage[] {
    if (name === "undo") return historyStep(this, true);
    if (name === "redo") return historyStep(this, false);
    if (name === "preset") return this.loadDemoPreset(value);
    if (name === "rename") return renameAction(this, value);
    if (name === "tempo") return tempoAction(this, value);
    if (name === "splitType") return splitTypeAction(this, value);
    if (name === "moveSplit") return moveSplitAction(this, value);
    if (name === "look") return this.changeLook(value);
    if (name === "lookSave") return this.notice("Floor look is kept in the demo session only.");
    if (name === "library") return editLibraryAction(this, value);
    if (name === "levels") return libraryFloorAction(this, value);
    if (name === "clear") return clearSlotsAction(this, value);
    if (name === "demoTone") return demoToneAction(this, value);
    if (name === "assign") return assignAction(this, value);
    if (name === "snapshot") return this.snapshotAction(value);
    if (name === "add") return addAction(this, value);
    if (name === "remove") return removeAction(this, value);
    if (name === "move") return moveAction(this, value);
    if (name === "snapValue") return snapValueAction(this, value);
    if (name === "endpoint") return endpointAction(this, value);
    if (name === "route") return routeAction(this, value);
    if (name === "capture") return captureAction(this, value);
    if (name === "ir") return irAction(this, value);
    if (name === "select") return this.selectAction(value);
    if (name === "model") return modelAction(this, value);
    if (name === "set") return setAction(this, value);
    return this.notice("This action is not available in the offline demo.");
  }

  /** Selects the action. */
  private selectAction(value: unknown): ServerMessage[] {
    const block = this.findBlock(value, false);
    if (!block) return this.notice("The block is not in the demo preset.");
    this.state.selected = { dsp: block.dsp, id: block.id };
    this.syncSelected();
    return this.messages();
  }

  /** Implements the `snapshotAction` helper in the demo session service module. */
  private snapshotAction(value: unknown): ServerMessage[] {
    if (!isWholeNumber(value) || value < 0 || value >= this.state.snapshots.length) {
      return this.notice("Invalid demo snapshot.");
    }
    if (value === this.state.snapshot) return this.messages();
    this.beginEdit();
    this.state.snapshot = value;
    this.applySnapshot();
    this.commitEdit();
    return this.messages();
  }

  /** Loads the demo preset. */
  private loadDemoPreset(value: unknown): ServerMessage[] {
    const now = this.state.preset.number;
    let number: number;
    if (value === "previous") number = (((now - 1) % 2) + 2) % 2;
    else if (value === "next") number = (now + 1) % 2;
    else if (isWholeNumber(value)) number = value;
    else return this.notice("Invalid demo preset.");
    if (number < 0 || number >= 2 || number === now) return this.messages();
    this.state = demoState(this.catalog, number);
    attachSideSlots(this);
    this.snapshotValues = makeSnapshotValues(this.catalog, this.state.blocks, this.state.snapshots.length);
    this.demoAssignments = {};
    this.undoStack = [];
    this.redoStack = [];
    this.syncSelected();
    return this.messages();
  }

  /** Implements the `presetDocument` helper in the demo session service module. */
  presetDocument(): DemoPresetDocument {
    return presetDocument(this);
  }

  /** Imports the document. */
  importDocument(document: unknown): ServerMessage[] {
    return importDemoDocument(this, document);
  }

  /** Imports the NAM data. */
  importNamData(data: Uint8Array, filename: string): Promise<ServerMessage[]> {
    return importNamData(this, data, filename);
  }

  /** Imports the capture data. */
  importCaptureData(data: Uint8Array, filename: string): Promise<ServerMessage[]> {
    return importCaptureData(this, data, filename);
  }

  /** Imports the IR data. */
  importIrData(data: Uint8Array, filename: string): ServerMessage[] {
    return importIrData(this, data, filename);
  }

  /** Imports the demo picture. */
  importDemoPicture(value: unknown): ServerMessage[] {
    return importDemoPicture(this, value);
  }

  /** Exports the NAM data. */
  exportNamData(identity: string): [string, Uint8Array] | null {
    return exportNamData(this, identity);
  }

  /** Implements the `adoptToneCapture` helper in the demo session service module. */
  adoptToneCapture(
    identity: string,
    data: Uint8Array,
    source: { name?: unknown; irName?: unknown; gear?: unknown; source?: unknown; added?: unknown },
  ): void {
    adoptToneCapture(this, identity, data, source);
  }

  /** Removes the tone capture. */
  removeToneCapture(identity: string): void {
    delete this.libraryEntries[identity];
    delete this.namBytes[identity];
    attachSideSlots(this);
    this.push(...this.libraryMessage());
  }

  /** Imports the native data. */
  async importNativeData(data: Uint8Array, filename: string): Promise<ServerMessage[]> {
    if (!NATIVE_SUFFIXES.has(suffixOf(filename))) {
      return this.notice("Choose a .hlx preset, a .hls setlist or a .hlb bundle.");
    }
    if (!this.nativeContainer) return this.notice("The native preset container is not available in this demo session.");
    let decoded;
    try {
      decoded = await this.nativeContainer.read(data, filename);
    } catch (error) {
      return this.notice(error instanceof Error ? error.message : String(error));
    }
    if (!decoded) return this.notice("The native file holds no usable preset.");
    const name = String(decoded.name || stemOf(filename));
    this.nativeOriginal = decoded.payload;
    this.nativeWrapper = decoded.wrapper;
    this.state.preset = { setlist: 0, number: 0, name: name.slice(0, 40) };
    this.state.presets = [name.slice(0, 40), "German Lead - Offline Demo"];
    this.syncSelected();
    return [
      ...this.messages(),
      ...this.notice(`${filename}: ${name} loaded from the native container in a conservative read.`),
    ];
  }

  /** Exports the native data. */
  async exportNativeData(suffix = ".hls"): Promise<[string, Uint8Array] | null> {
    const lower = suffix.toLowerCase();
    if (!NATIVE_SUFFIXES.has(lower) || this.nativeOriginal === null || !this.nativeContainer) return null;
    const payload = clone(this.nativeOriginal);
    const name = String(this.state.preset.name || "WorkBench Demo");
    setNativeName(payload, name.slice(0, 40));
    const data = await this.nativeContainer.write(payload, this.nativeWrapper, lower, name.slice(0, 40));
    return [`${name.slice(0, 40).replace(/\//g, "-")}${lower}`, data];
  }
}

/** Implements the `firstPresetOf` helper in the demo session service module. */
function firstPresetOf(container: unknown): unknown {
  if (!Array.isArray(container)) return undefined;
  return container.find((item) => isRecord(item) && Object.keys(item).length > 0);
}

/** Sets the native name. */
function setNativeName(payload: Record<string, unknown>, name: string): void {
  if ("presets" in payload) {
    const first = firstPresetOf(payload.presets);
    if (isRecord(first)) setPresetName(first, name);
    return;
  }
  if ("setlists" in payload) {
    const firstSetlist = firstPresetOf(payload.setlists);
    if (!isRecord(firstSetlist)) return;
    const first = firstPresetOf(firstSetlist.presets);
    if (isRecord(first)) setPresetName(first, name);
  }
}

/** Sets the preset name. */
function setPresetName(preset: Record<string, unknown>, name: string): void {
  if (!isRecord(preset.meta)) preset.meta = {};
  (preset.meta as Record<string, unknown>).name = name;
}
