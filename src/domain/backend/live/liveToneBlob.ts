// Pure .hlx tone → preset blob conversion for imported preset files: plan the tone against a template
// with the same importer the live .hlx path uses, then write the planned blocks into a decoded copy of
// the template and encode it again. No editor commands and no session state are touched.

import {
  decode,
  emptySlot,
  encode,
  grid,
  isBlock,
  K_BODY,
  K_BODY_CAB_VALUES,
  K_BODY_MODEL,
  K_COUNT,
  K_COUNT_SHORT,
  K_VALUES,
  K_MODEL_CAB,
  K_MODEL_LINKED,
  newBlock,
} from "../helix/helixBlob";
import {
  K_ATTACH,
  K_JUNCTION_MODEL,
  K_SETTINGS,
  K_TEMPO,
  K_SNAPSHOT_NAME,
  K_SNAPSHOT_NAMED,
  K_SNAPSHOT_SECTION,
  K_SNAPSHOT_SLOTS,
  K_SNAPSHOT_TEMPO,
  K_SNAPSHOT_VALID,
  K_SNAPSHOTS,
  type HlxPlanStep,
} from "../helix/hlxShared";
import { HlxPreset, type Slot } from "../helix/hlxPreset";
import type { Catalog } from "../helix/hlxModels";
import type { WireMap } from "../helix/wireMsgpack";
import { planTone, type ToneDocument } from "../floorfiles/tone";
import { kindOf, newModelValues, symbolOf, variantOf } from "./liveModels";
import type { LiveModelContext } from "./liveTypes";

/** One planned value as the wire holds it (booleans stay booleans, integers stay whole numbers). */
function wireValue(value: number, kind: "bool" | "int" | "float" | null): boolean | number {
  if (kind === "bool") return value !== 0;
  if (kind === "int") return Math.floor(value + 0.5);
  return value;
}

/** Replaces one planned block in the decoded preset with a new block for its model and values. */
function setPlannedBlock(
  sections: WireMap,
  step: HlxPlanStep,
  models: LiveModelContext,
  pairedValues?: readonly number[],
): void {
  const symbol = symbolOf(models, step.model);
  const kind = kindOf(models, symbol) ?? kindOf(models, variantOf(symbol).base);
  const values = symbol && kind !== null ? newModelValues(models, step.model, symbol) : null;
  if (values === null) throw new Error(`the converter cannot place model ${step.model} (${symbol || "unknown"})`);
  for (const param of step.params.slice(0, values.length)) values[param.index] = wireValue(param.value, param.kind);
  const block = newBlock(step.model, kind ?? 1, values, step.enabled);
  if (step.paired !== null) {
    const body = block.get(K_BODY) as WireMap;
    const model = body.get(K_BODY_MODEL) as WireMap;
    model.set(K_MODEL_LINKED, true);
    model.set(K_MODEL_CAB, step.paired);
    const cab = body.get(K_BODY_CAB_VALUES) as WireMap | undefined;
    const values = pairedValues ?? [];
    if (cab && values.length) {
      cab.set(K_VALUES, values);
      cab.set(K_COUNT, values.length);
      cab.set(K_COUNT_SHORT, values.length);
    }
  }
  grid(sections, Math.floor(step.block / 20))[step.block % 20] = block;
}

/**
 * Builds the preset blob a FilePreset's tone stands for, using `template` for the block layout.
 * Throws when the tone has content the shared importer cannot place.
 */
export function toneToPresetBlob(
  tone: ToneDocument,
  template: Uint8Array,
  catalog: Catalog,
  models: LiveModelContext,
): Uint8Array {
  const plan = planTone(tone, template, catalog, true);
  if (plan.skipped.length > 0)
    throw new Error(`the tone has content the converter cannot place: ${plan.skipped.join("; ")}`);
  const cabs = cabValuesBySlot(tone.tone, catalog);
  const decoded = decode(template);
  for (const dsp of [0, 1]) {
    grid(decoded.sections, dsp).forEach((entry, index) => {
      if (isBlock(entry)) grid(decoded.sections, dsp)[index] = emptySlot();
    });
  }
  for (const step of plan.steps) setPlannedBlock(decoded.sections, step, models, cabs.get(step.block));
  const preset = new HlxPreset(decoded.sections);
  applyTopology(preset, tone.tone, catalog);
  applySnapshots(preset, tone.tone);
  applyTempo(preset, tone.tone);
  return encode(decoded.magic, decoded.sections, template);
}

/** Copies the tone's global tempo into the rebuilt preset's settings section. */
function applyTempo(preset: HlxPreset, tone: Record<string, unknown>): void {
  const tempo = (tone.global as Record<string, unknown> | undefined)?.["@tempo"];
  if (typeof tempo !== "number") return;
  const settings = preset.sections.get(K_SETTINGS) as WireMap | undefined;
  settings?.set(K_TEMPO, tempo);
}

/** Copies the tone's snapshot names, flags, tempo and block states onto the template's snapshots. */
function applySnapshots(preset: HlxPreset, tone: Record<string, unknown>): void {
  const section = preset.sections.get(K_SNAPSHOT_SECTION) as WireMap | undefined;
  const entries = section?.get(K_SNAPSHOTS);
  if (!Array.isArray(entries)) return;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const snapshot = tone[`snapshot${index}`] as Record<string, unknown> | undefined;
    if (entry instanceof Map && snapshot) applySnapshot(preset, entry, snapshot, tone);
  }
}

/** Copies one snapshot's metadata and its per-slot enabled states onto one snapshot entry. */
function applySnapshot(
  preset: HlxPreset,
  entry: Map<unknown, unknown>,
  snapshot: Record<string, unknown>,
  tone: Record<string, unknown>,
): void {
  if (typeof snapshot["@name"] === "string") entry.set(K_SNAPSHOT_NAME, snapshot["@name"]);
  if (typeof snapshot["@valid"] === "boolean") entry.set(K_SNAPSHOT_VALID, snapshot["@valid"]);
  if (typeof snapshot["@custom_name"] === "boolean") entry.set(K_SNAPSHOT_NAMED, snapshot["@custom_name"]);
  if (typeof snapshot["@tempo"] === "number") entry.set(K_SNAPSHOT_TEMPO, snapshot["@tempo"]);
  const pairs = entry.get(K_SNAPSHOT_SLOTS);
  const states = snapshotStates(preset, snapshot, tone);
  if (!Array.isArray(pairs)) return;
  pairs.forEach((pair, index) => {
    if (Array.isArray(pair) && pair.length > 1) pair[1] = states.get(index) ?? null;
  });
}

/** The tone snapshot's block states keyed by the absolute preset slot they belong to. */
function snapshotStates(
  preset: HlxPreset,
  snapshot: Record<string, unknown>,
  tone: Record<string, unknown>,
): Map<number, boolean> {
  const out = new Map<number, boolean>();
  const blocks = snapshot["blocks"] as Record<string, unknown> | undefined;
  for (const dsp of [0, 1]) {
    const states = blocks?.[`dsp${dsp}`] as Record<string, unknown> | undefined;
    const nodes = tone[`dsp${dsp}`] as Record<string, unknown> | undefined;
    addSnapshotStates(out, preset, dsp, states, nodes);
  }
  return out;
}

/** Adds one DSP's snapshot block states to the slot-indexed map. */
function addSnapshotStates(
  out: Map<number, boolean>,
  preset: HlxPreset,
  dsp: number,
  states: Record<string, unknown> | undefined,
  nodes: Record<string, unknown> | undefined,
): void {
  for (const [key, state] of Object.entries(states ?? {})) {
    const index = snapshotSlotIndex(preset, dsp, key, nodes);
    if (typeof index === "number" && typeof state === "boolean") out.set(index, state);
  }
}

/** The absolute preset slot index a tone snapshot block key names. */
function snapshotSlotIndex(
  preset: HlxPreset,
  dsp: number,
  key: string,
  nodes: Record<string, unknown> | undefined,
): number | undefined {
  if (key === "split") return preset.slots.find((slot) => slot.dsp === dsp && slot.kind === 2)?.index;
  const node = nodes?.[key] as Record<string, unknown> | undefined;
  const slot = node?.["@slot"];
  return typeof slot === "number" ? slot : undefined;
}

/** Copies the tone's split and join attach positions and models onto the template's topology. */
function applyTopology(preset: HlxPreset, tone: Record<string, unknown>, catalog: Catalog): void {
  for (const slot of preset.slots) {
    if (slot.kind === 2 || slot.kind === 3) applyJunction(slot, tone, catalog);
  }
}

/** Copies one split or join junction's attach and model from the tone into the decoded preset. */
function applyJunction(slot: Slot, tone: Record<string, unknown>, catalog: Catalog): void {
  const dsp = tone[`dsp${slot.dsp}`] as Record<string, unknown> | undefined;
  const node = dsp?.[slot.kind === 2 ? "split" : "join"] as Record<string, unknown> | undefined;
  const body = slot.junctionBody();
  if (!node || !body) return;
  if (typeof node["@attach"] === "number") body.set(K_ATTACH, node["@attach"]);
  if (typeof node["@model"] === "string") {
    const symbol = catalog.resolve(node["@model"], node);
    if (symbol) body.set(K_JUNCTION_MODEL, symbol.number);
  }
}

/** The paired cab's own parameter values from the tone, keyed by the owning block's recorded slot. */
function cabValuesBySlot(tone: Record<string, unknown>, catalog: Catalog): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const name of ["dsp0", "dsp1"]) {
    const dsp = tone[name];
    if (!dsp || typeof dsp !== "object") continue;
    for (const node of Object.values(dsp as Record<string, unknown>))
      recordCabValues(out, node, dsp as Record<string, unknown>, catalog);
  }
  return out;
}

/** Records one block's paired cab values when the block names a cab node in the same DSP. */
function recordCabValues(
  out: Map<number, number[]>,
  node: unknown,
  dsp: Record<string, unknown>,
  catalog: Catalog,
): void {
  const block = node as Record<string, unknown>;
  const cabNode = dsp[String(block?.["@cab"])] as Record<string, unknown> | undefined;
  const slot = block?.["@slot"];
  const model = cabNode?.["@model"];
  if (!cabNode || typeof slot !== "number" || typeof model !== "string") return;
  const symbol = catalog.resolve(model, cabNode);
  if (!symbol) return;
  out.set(
    slot,
    symbol.parameters.map((parameter) => {
      const raw = cabNode?.[parameter];
      return typeof raw === "number" ? raw : catalog.defaultOf(symbol.number, parameter);
    }),
  );
}
