// Whole-library dependency scan: find the capture numbers and IR slots a stored `.hlx` preset uses.
// A capture is a NAM block's `Model` knob (1..128); an IR is an IR block's `Index` knob. Each can also
// move through a controller range or take its own value in a snapshot, so all three places are read.
// A range covers every whole number between its ends: a controller may sweep through any of them.

/** The numbers and hashes one stored preset references. */
export interface PresetRefs {
  captureNumbers: number[];
  irSlotNumbers: number[];
  irHashes: string[];
}

type Kind = "capture" | "ir";

interface BlockRef {
  dsp: string;
  block: string;
  kind: Kind;
}

const CAPTURE_MODEL_PREFIX = "HD2_AmpNAM";
const IR_MODEL_PREFIX = "HD2_ImpulseResponse";
const SLOT_MIN = 1;
const SLOT_MAX = 128;

/** A plain JSON object, or null for anything else. */
function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The tone object of a preset document, or null when the document has none. */
function toneOf(document: unknown): Record<string, unknown> | null {
  const data = recordOf(document);
  if (!data) return null;
  const inner = recordOf(data.data);
  const tone = inner ? recordOf(inner.tone) : null;
  if (tone) return tone;
  return recordOf(data.tone) ?? null;
}

/** The kind of slot a block's model refers to, if any. */
function kindOfModel(model: unknown): Kind | null {
  if (typeof model !== "string") return null;
  if (model.startsWith(CAPTURE_MODEL_PREFIX)) return "capture";
  if (model.startsWith(IR_MODEL_PREFIX)) return "ir";
  return null;
}

/** The parameter name that carries a slot number for this kind of block. */
function parameterOf(kind: Kind): string {
  return kind === "capture" ? "Model" : "Index";
}

/** A whole number in the valid slot range, or null. */
function slotOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= SLOT_MIN && value <= SLOT_MAX ? value : null;
}

/** Collects one value into the right set. */
function addSlot(kind: Kind, value: unknown, capture: Set<number>, ir: Set<number>): void {
  const slot = slotOf(value);
  if (slot === null) return;
  (kind === "capture" ? capture : ir).add(slot);
}

/** Adds every whole number a controller range can reach. */
function addRange(kind: Kind, controller: unknown, capture: Set<number>, ir: Set<number>): void {
  const bounds = recordOf(controller);
  if (!bounds) return;
  const low = bounds["@min"];
  const high = bounds["@max"];
  if (typeof low !== "number" || typeof high !== "number") return;
  for (let slot = Math.ceil(low); slot <= Math.floor(high); slot += 1) addSlot(kind, slot, capture, ir);
}

/** The `dspN` maps of a tone object. */
function dspMaps(tone: Record<string, unknown>): [string, Record<string, unknown>][] {
  const out: [string, Record<string, unknown>][] = [];
  for (const key of Object.keys(tone)) {
    if (!/^dsp\d+$/.test(key)) continue;
    const map = recordOf(tone[key]);
    if (map) out.push([key, map]);
  }
  return out;
}

/** The capture and IR blocks placed in one DSP. */
function refsInDsp(dsp: string, map: Record<string, unknown>): BlockRef[] {
  const out: BlockRef[] = [];
  for (const [block, raw] of Object.entries(map)) {
    if (!/^(block|cab)\d+$/.test(block)) continue;
    const kind = kindOfModel(recordOf(raw)?.["@model"]);
    if (kind) out.push({ dsp, block, kind });
  }
  return out;
}

/** Every block placed in either DSP that references a capture or an IR. */
function blockRefs(tone: Record<string, unknown>): BlockRef[] {
  return dspMaps(tone).flatMap(([dsp, map]) => refsInDsp(dsp, map));
}

/** Adds the slot each block's own parameter holds. */
function readBlockValues(tone: Record<string, unknown>, refs: BlockRef[], capture: Set<number>, ir: Set<number>) {
  for (const ref of refs) {
    const block = recordOf(recordOf(tone[ref.dsp])?.[ref.block]);
    addSlot(ref.kind, block?.[parameterOf(ref.kind)], capture, ir);
  }
}

/** Adds every slot reachable through a controller range on a slot-carrying parameter. */
function readControllers(tone: Record<string, unknown>, refs: BlockRef[], capture: Set<number>, ir: Set<number>) {
  const controllers = recordOf(tone.controller);
  if (!controllers) return;
  for (const ref of refs) {
    const dsp = recordOf(controllers[ref.dsp]);
    const block = recordOf(dsp?.[ref.block]);
    const param = block?.[parameterOf(ref.kind)];
    if (param !== undefined) addRange(ref.kind, param, capture, ir);
  }
}

/** Adds every per-snapshot value a slot-carrying parameter is given. */
function readSnapshots(tone: Record<string, unknown>, refs: BlockRef[], capture: Set<number>, ir: Set<number>) {
  for (const key of Object.keys(tone)) {
    if (!/^snapshot\d+$/.test(key)) continue;
    const controllers = recordOf(recordOf(tone[key])?.controllers);
    if (!controllers) continue;
    for (const ref of refs) {
      const dsp = recordOf(controllers[ref.dsp]);
      const block = recordOf(dsp?.[ref.block]);
      const param = block?.[parameterOf(ref.kind)];
      addSlot(ref.kind, param, capture, ir);
    }
  }
}

/** The table entry for a slot: arrays hold slot 1 first, objects are keyed by slot number. */
function tableEntry(table: unknown[] | Record<string, unknown>, slot: number): unknown {
  if (Array.isArray(table)) return table[slot - 1];
  return table[String(slot)];
}

/** Adds the IR hashes the preset names for the IR slots it uses. */
function readIrHashes(tone: Record<string, unknown>, slots: ReadonlySet<number>, hashes: Set<string>): void {
  const raw = tone.irUuidTable;
  if (raw === undefined) return;
  const table = Array.isArray(raw) ? raw : recordOf(raw);
  if (!table) return;
  for (const slot of slots) {
    const entry = tableEntry(table, slot);
    const hash = typeof entry === "string" ? entry : recordOf(entry)?.["@uuid"];
    if (typeof hash === "string" && hash.length > 0) hashes.add(hash);
  }
}

/** Reads the capture numbers, IR slots and IR hashes of one `.hlx` tone document. */
export function extractPresetRefs(content: string | Uint8Array): PresetRefs | null {
  let document: unknown;
  try {
    const text = typeof content === "string" ? content : new TextDecoder("utf-8", { fatal: true }).decode(content);
    document = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  const tone = toneOf(document);
  if (!tone) return null;
  const capture = new Set<number>();
  const ir = new Set<number>();
  const hashes = new Set<string>();
  const refs = blockRefs(tone);
  readBlockValues(tone, refs, capture, ir);
  readControllers(tone, refs, capture, ir);
  readSnapshots(tone, refs, capture, ir);
  readIrHashes(tone, ir, hashes);
  return {
    captureNumbers: [...capture].sort((a, b) => a - b),
    irSlotNumbers: [...ir].sort((a, b) => a - b),
    irHashes: [...hashes].sort(),
  };
}
