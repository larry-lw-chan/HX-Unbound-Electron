// Facts about a chain block: its model, capture, pictures, title, DSP cost and endpoint name. One cohesive source
// for every view (chain, inspector, tower of pickers, stage, library) that asks the same questions.

import { workbenchName } from "../../../domain/workbench";
import { gearDisplayName, realGearNamesChosen } from "../../../domain/backend/catalog/realGearNames";
import type { Block } from "../../../shared/types/preset";
import type { ServerSnapshot } from "./ServerSnapshotStore";

export const NEUTRAL = [152, 152, 152];
export const NAM_TINT = [176, 112, 224];

export interface ModelFacts {
  name?: string;
  category?: string;
  key?: string;
  tint?: number[];
  pictures?: string[];
  params?: unknown[];
  bypass?: boolean;
  stereo?: boolean;
  [key: string]: unknown;
}

export interface CaptureFacts {
  slot?: number;
  name?: string;
  icon?: string;
  gear?: string;
  [key: string]: unknown;
}

export interface IrFacts {
  slot?: number;
  name?: string;
  [key: string]: unknown;
}

interface NamKind {
  name: string;
  gears: string[];
}

interface CapturesCatalog {
  pictures?: string[];
  nam_kinds?: NamKind[];
}

export class BlockFactsService {
  /** Initializes the BlockFactsService instance and its dependencies. */
  constructor(private readonly server: ServerSnapshot) {}

  /** Implements the `model` helper in the block facts service module. */
  model(block: Block): ModelFacts {
    const models = this.server.catalog?.models;
    const found = models && block.model ? models[block.model] : undefined;
    const choice = realGearNamesChosen(this.server.options) ? "real" : "helix";
    if (!found) {
      return {
        name: gearDisplayName(block.model, block.model ?? "", choice),
        category: "",
        key: "",
        tint: NEUTRAL,
        pictures: [],
        params: [],
      };
    }
    const facts = found as ModelFacts;
    const name = gearDisplayName(block.model, String(facts.name || block.model), choice);
    return name === facts.name ? facts : { ...facts, name };
  }

  /** Checks whether the value is a NAM block. */
  isNam(block: Block): boolean {
    const nam = this.server.catalog?.nam;
    return Array.isArray(nam) && !!block.model && nam.includes(block.model);
  }

  /** Checks whether the value is a chain. */
  isChain(block: Block): boolean {
    return /^block\d{1,2}$/.test(block.id);
  }

  /** Checks whether the value is a end. */
  isEnd(block: Block): boolean {
    return /^(input|output)[AB]$/.test(block.id);
  }

  /** Checks whether the value is an IR block. */
  isIr(block: Block): boolean {
    return /^HD2_ImpulseResponse\d{3,4}[A-Za-z]*$/.test(block.model || "");
  }

  /** Implements the `namKinds` helper in the block facts service module. */
  namKinds(): NamKind[] {
    const catalog = this.server.catalog as { nam_kinds?: NamKind[] } | null;
    return catalog?.nam_kinds && catalog.nam_kinds.length ? catalog.nam_kinds : [{ name: "NAM", gears: [] }];
  }

  /** Implements the `namKind` helper in the block facts service module. */
  namKind(taken: CaptureFacts | null): string {
    const kinds = this.namKinds();
    const last = kinds[kinds.length - 1];
    const found = kinds.find((kind) => kind.gears.includes(taken?.gear || "")) || last;
    return found?.name || "NAM";
  }

  /** Implements the `capture` helper in the block facts service module. */
  capture(block: Block): CaptureFacts | null {
    if (!this.isNam(block) || !Number.isInteger(block.slot)) return null;
    const state = this.server.state as {
      captures?: CaptureFacts[];
      versionCaptures?: CaptureFacts[];
    } | null;
    const captures = Array.isArray(state?.captures) ? state.captures : [];
    const versions = Array.isArray(state?.versionCaptures) ? state.versionCaptures : [];
    return (
      captures.find((entry) => entry.slot === block.slot) ||
      versions.find((entry) => entry.slot === block.slot) || {
        slot: block.slot,
        name: "IR slot " + block.slot,
        icon: "",
      }
    );
  }

  /** Implements the `captureUrls` helper in the block facts service module. */
  captureUrls(capture: CaptureFacts | null | undefined): string[] {
    if (!capture || !capture.icon) return [];
    return this.capturePictures().map((url) => url.replace("{icon}", encodeURIComponent(capture.icon as string)));
  }

  /** Implements the `pictures` helper in the block facts service module. */
  pictures(block: Block): string[] {
    const taken = this.capture(block);
    const own = this.model(block).pictures || [];
    return taken && taken.icon ? this.captureUrls(taken).concat(own) : own;
  }

  /** Implements the `tint` helper in the block facts service module. */
  tint(block: Block): number[] {
    return this.isNam(block) ? NAM_TINT : this.model(block).tint || NEUTRAL;
  }

  /** Implements the `title` helper in the block facts service module. */
  title(block: Block): string {
    const taken = this.capture(block);
    if (taken) return taken.name || "";
    const ir = this.irOn(block);
    if (ir) return ir.name || "";
    if (this.isEnd(block)) return this.endName(block) || this.model(block).name || "";
    return this.model(block).name || "";
  }

  /** Implements the `irOn` helper in the block facts service module. */
  irOn(block: Block): IrFacts | null {
    if (!/^HD2_ImpulseResponse/.test(block.model || "") || !Number.isInteger(block.slot)) return null;
    const state = this.server.state as { irs?: IrFacts[] } | null;
    return (Array.isArray(state?.irs) ? state.irs : []).find((entry) => entry.slot === block.slot) || null;
  }

  /** Implements the `slotLabel` helper in the block facts service module. */
  slotLabel(value: number): string {
    const block = this.current();
    const ir = block && this.irOn({ ...block, slot: Math.round(value) });
    return ir ? Math.round(value) + ": " + (ir.name || "") : "";
  }

  /** Implements the `kindOf` helper in the block facts service module. */
  kindOf(block: Block): string {
    if (this.irOn(block)) return this.model(block).name || "";
    const taken = this.capture(block);
    if (taken) return "gear" in taken ? this.namKind(taken) : this.model(block).name || "";
    if (block.id === "split") return "Split";
    if (block.id === "join") return "Mixer";
    if (this.isEnd(block)) return block.id.startsWith("input") ? "Input" : "Output";
    return this.model(block).category || "";
  }

  /** Returns the end name. */
  endName(block: Block): string {
    const catalog = this.server.catalog;
    return block.id.startsWith("input")
      ? workbenchName(catalog?.inputs, block.input)
      : workbenchName(catalog?.outputs, block.output);
  }

  /** Implements the `current` helper in the block facts service module. */
  current(): Block | null {
    const state = this.server.state;
    if (!state || !state.selected) return null;
    return state.blocks.find((block) => block.dsp === state.selected?.dsp && block.id === state.selected?.id) || null;
  }

  /** Implements the `stereoBlock` helper in the block facts service module. */
  stereoBlock(block: Block): boolean {
    return block.stereo === true;
  }

  /** Implements the `stereoSwitch` helper in the block facts service module. */
  stereoSwitch(symbol: string | undefined): boolean {
    if (!symbol) return false;
    const models = this.server.catalog?.models;
    return !!((models && models[symbol]) as ModelFacts | undefined)?.stereo;
  }

  /** Implements the `stereoWord` helper in the block facts service module. */
  stereoWord(block: Block): string {
    if (!this.isChain(block)) return "";
    const symbol = block.model || "";
    if (this.stereoSwitch(symbol)) return this.stereoBlock(block) ? "stereo" : "mono";
    const loadsStereo = this.server.catalog?.loadsStereo || {};
    return Number.isFinite(Number(loadsStereo[symbol])) ? "stereo" : "mono";
  }

  /** Implements the `blockStatus` helper in the block facts service module. */
  blockStatus(block: Block): string {
    const model = this.model(block);
    const taken = this.capture(block);
    return [
      taken ? model.name : this.kindOf(block),
      model.bypass ? (block.enabled ? "on" : "bypassed") : "",
      this.stereoWord(block),
    ]
      .filter(Boolean)
      .join(" · ");
  }

  /** Implements the `unitShare` helper in the block facts service module. */
  unitShare(units: number): number {
    return Math.round((units / 75) * 100);
  }

  /** Implements the `costOf` helper in the block facts service module. */
  costOf(key: string, stereo?: boolean): number {
    const symbol = String(key).split("#")[0] as string;
    const loads = this.server.catalog?.loads || {};
    const declared = Number(loads[symbol]);
    const wide = stereo ? Number((this.server.catalog?.loadsStereo || {})[symbol]) : NaN;
    const nam = this.server.catalog?.nam;
    if (Array.isArray(nam) && nam.includes(symbol)) return declared;
    if (Number.isFinite(wide)) return wide;
    const own = Number(this.server.dspCosts[symbol]);
    return Number.isFinite(own) && own > 0 ? own : declared;
  }

  /** Implements the `declaredCost` helper in the block facts service module. */
  declaredCost(block: Block): boolean {
    const nam = this.server.catalog?.nam;
    return Array.isArray(nam) && !!block.model && nam.includes(block.model);
  }

  /** Implements the `admitOf` helper in the block facts service module. */
  admitOf(symbol: string, stereo?: boolean): number {
    const wide = stereo ? Number((this.server.catalog?.loadsStereo || {})[symbol]) : NaN;
    if (Number.isFinite(wide)) return wide;
    const declared = Number((this.server.catalog?.loads || {})[symbol]);
    return Number.isFinite(declared) ? declared : this.costOf(symbol, stereo);
  }

  /** Returns the capture key. */
  captureKey(capture: CaptureFacts | null | undefined): string {
    const nam = this.server.catalog?.nam || [];
    const engine = nam[0] || "";
    return capture && /^[0-9a-f]{64}$/.test(String(capture.id || "")) ? engine + "#" + String(capture.id) : engine;
  }

  /** Returns the cost key. */
  costKey(block: Block): string {
    const state = this.server.state as { captures?: CaptureFacts[] } | null;
    const captures = Array.isArray(state?.captures) ? state.captures : [];
    const capture =
      this.isNam(block) && Number.isInteger(block.slot) ? captures.find((entry) => entry.slot === block.slot) : null;
    return capture && /^[0-9a-f]{64}$/.test(String(capture.id || ""))
      ? String(block.model) + "#" + String(capture.id)
      : String(block.model);
  }

  /** Implements the `capturePictures` helper in the block facts service module. */
  private capturePictures(): string[] {
    const catalog = this.server.catalog as (typeof this.server.catalog & { captures?: CapturesCatalog }) | null;
    return catalog?.captures?.pictures || [];
  }
}
