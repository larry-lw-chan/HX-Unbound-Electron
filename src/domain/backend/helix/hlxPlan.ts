// .hlx import plan: a symbolic document becomes the model, value and bypass steps the live
// session applies, with positions resolved against a template blob.

import { formatPythonFloat } from "./hlxJson";
import { Catalog, type SymbolInfo } from "./hlxModels";
import { HlxConvertError, errorText, numberOrNull, uint, type HlxPlan, type HlxPlanStep } from "./hlxShared";
import { HlxPreset, decodePreset } from "./hlxPreset";
import { isRecord } from "./wireMsgpack";

interface BuiltSlot {
  model: number;
  values: number[];
  paired: number | null;
  enabled: boolean;
}

/** Implements the `numbered` helper in the HLX plan module. */
function numbered(node: Record<string, unknown>, prefix: string): [number, string][] {
  const found: [number, string][] = [];
  for (const key of Object.keys(node)) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    if (/^\d+$/.test(rest)) found.push([Number(rest), key]);
  }
  return found.sort((left, right) => (left[0] !== right[0] ? left[0] - right[0] : left[1] < right[1] ? -1 : 1));
}

/** Implements the `explicitlyPlaced` helper in the HLX plan module. */
function explicitlyPlaced(node: unknown): boolean {
  return isRecord(node) && ("@slot" in node || "@position" in node);
}

/** Implements the `valuesFor` helper in the HLX plan module. */
function valuesFor(symbol: SymbolInfo, node: Record<string, unknown>, catalog: Catalog): number[] {
  const values: number[] = [];
  symbol.parameters.forEach((name, index) => {
    let value: number;
    if (Object.prototype.hasOwnProperty.call(node, name)) {
      const parsed = numberOrNull(node[name]);
      if (parsed === null) {
        throw new HlxConvertError(`${name} is not a numeric parameter value`);
      }
      if (!Number.isFinite(parsed)) throw new HlxConvertError(`${name} is not a finite number`);
      const param = catalog.param(symbol.number, index);
      if (param && !param.accepts(parsed)) {
        const slack = Math.max(1, Math.abs(param.maximum - param.minimum)) * 1e-4;
        if (parsed < param.minimum - slack || parsed > param.maximum + slack) {
          throw new HlxConvertError(
            `${param.name} value ${formatPythonFloat(parsed)} is outside ` +
              `${formatPythonFloat(param.minimum)}..${formatPythonFloat(param.maximum)}`,
          );
        }
        value = Math.min(param.maximum, Math.max(param.minimum, parsed));
      } else value = parsed;
    } else {
      value = catalog.defaultOf(symbol.number, name);
    }
    values.push(value);
  });
  if (!Object.prototype.hasOwnProperty.call(node, "@unnamed")) return values;
  const extra = node["@unnamed"];
  if (!Array.isArray(extra)) throw new HlxConvertError("@unnamed parameters are not an array");
  extra.forEach((raw, index) => {
    const value = numberOrNull(raw);
    if (value === null) throw new HlxConvertError(`unnamed parameter ${index} is not numeric`);
    if (!Number.isFinite(value)) {
      throw new HlxConvertError("an unnamed parameter is not a finite number");
    }
    values.push(value);
  });
  return values;
}

/** Builds the slot. */
function buildSlot(node: Record<string, unknown>, cab: Record<string, unknown> | null, catalog: Catalog): BuiltSlot {
  const name = node["@model"];
  if (typeof name !== "string") throw new HlxConvertError("no @model");
  if ("@stereo" in node && typeof node["@stereo"] !== "boolean") {
    throw new HlxConvertError("@stereo is not a boolean value");
  }
  const symbol = catalog.resolve(name, node);
  if (!symbol) throw new HlxConvertError(`the catalog does not know ${name}`);
  const values = valuesFor(symbol, node, catalog);
  let paired: [number, number[]] | null = null;
  if (cab !== null) {
    const cabName = typeof cab["@model"] === "string" ? cab["@model"] : "";
    const cabSymbol = catalog.resolve(cabName, cab);
    if (!cabSymbol) throw new HlxConvertError(`the catalog does not know the cab ${cabName}`);
    paired = [cabSymbol.number, valuesFor(cabSymbol, cab, catalog)];
  }
  let enabled = true;
  if ("@enabled" in node) {
    if (typeof node["@enabled"] !== "boolean") {
      throw new HlxConvertError("@enabled is not a boolean value");
    }
    enabled = node["@enabled"];
  }
  if (catalog.typeTag(symbol.number, paired !== null) === null) {
    throw new HlxConvertError(`no engine class for ${name}`);
  }
  if (catalog.valueCount2(symbol.number, values.length) === null) {
    throw new HlxConvertError(`no value count for ${name}`);
  }
  return { model: symbol.number, values, paired: paired ? paired[0] : null, enabled };
}

/** Implements the `planRuns` helper in the HLX plan module. */
function planRuns(preset: HlxPreset): number[][] {
  return preset.paths.map((path) => {
    const run: number[] = [];
    if (path.input !== null && path.output !== null) {
      for (let at = path.input + 1; at < path.output; at++) run.push(at);
    }
    if (path.split !== null && path.join !== null) {
      for (let at = path.split + 1; at < path.join; at++) run.push(at);
    }
    return run;
  });
}

/** Parses the document. */
function parseDocument(document: string | Uint8Array): Record<string, unknown> {
  let text: string;
  try {
    text = typeof document === "string" ? document : new TextDecoder("utf-8", { fatal: true }).decode(document);
  } catch (error) {
    throw new HlxConvertError(`parse .hlx: ${errorText(error)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    throw new HlxConvertError(`parse .hlx: ${errorText(error)}`);
  }
  if (!isRecord(parsed)) {
    throw new HlxConvertError("parse .hlx: the document is not a JSON object");
  }
  return parsed;
}

/** Implements the `planHlx` helper in the HLX plan module. */
export function planHlx(
  document: string | Uint8Array,
  templateBlob: Uint8Array,
  catalog: Catalog,
  allowJunctionChanges = false,
): HlxPlan {
  const parsed = parseDocument(document);
  const preset = decodePreset(templateBlob, true);
  const data = isRecord(parsed["data"]) ? parsed["data"] : null;
  const tone = data ? data["tone"] : null;
  const runs = planRuns(preset);
  const skipped: string[] = [];
  const placed = new Map<number, BuiltSlot>();
  runs.forEach((run, dspNumber) => {
    const dspValue = isRecord(tone) ? tone[`dsp${dspNumber}`] : null;
    if (!isRecord(dspValue)) return;
    planDsp(dspValue, dspNumber, run, preset, catalog, placed, skipped, allowJunctionChanges);
  });
  const steps: HlxPlanStep[] = [];
  const warnings: string[] = [];
  for (const position of [...placed.keys()].sort((left, right) => left - right)) {
    const built = placed.get(position)!;
    steps.push({
      block: position,
      model: built.model,
      paired: built.paired,
      enabled: built.enabled,
      params: built.values.map((value, index) => {
        const param = catalog.param(built.model, index);
        return { index, value, kind: param ? param.kind : null };
      }),
    });
    if (built.paired !== null) {
      warnings.push(`block ${position}: its paired cab is placed, but the cab's own settings are not applied`);
    }
  }
  const meta = data && isRecord(data["meta"]) ? data["meta"] : null;
  const rawName = meta ? meta["name"] : undefined;
  return {
    name: typeof rawName === "string" ? rawName : "(unnamed)",
    steps,
    skipped,
    warnings,
  };
}

/** Implements the `planDsp` helper in the HLX plan module. */
function planDsp(
  dsp: Record<string, unknown>,
  dspNumber: number,
  run: number[],
  preset: HlxPreset,
  catalog: Catalog,
  placed: Map<number, BuiltSlot>,
  skipped: string[],
  allowJunctionChanges: boolean,
): void {
  const named = numbered(dsp, "block");
  named.sort((left, right) => Number(!explicitlyPlaced(dsp[left[1]])) - Number(!explicitlyPlaced(dsp[right[1]])));
  const cabNodes = numbered(dsp, "cab");
  const used = new Set<number>();
  for (const [_number, key] of named) {
    const node = dsp[key];
    if (!isRecord(node)) continue;
    placeBlock(dsp, node, key, dspNumber, run, cabNodes, preset, catalog, placed, used, skipped);
  }
  checkJunctions(dsp, dspNumber, preset, catalog, skipped, allowJunctionChanges);
}

/** Implements the `placeBlock` helper in the HLX plan module. */
function placeBlock(
  dsp: Record<string, unknown>,
  node: Record<string, unknown>,
  key: string,
  dspNumber: number,
  run: number[],
  cabNodes: [number, string][],
  preset: HlxPreset,
  catalog: Catalog,
  placed: Map<number, BuiltSlot>,
  used: Set<number>,
  skipped: string[],
): void {
  const explicit = explicitlyPlaced(node);
  let branch = 0;
  if ("@path" in node) {
    const parsed = uint(node["@path"]);
    if (parsed === null) {
      skipped.push(`${key}: @path is not a non-negative integer`);
      return;
    }
    branch = parsed;
  }
  let recorded = recordedSlot(node, dspNumber, branch, preset);
  if (recorded !== null && !run.includes(recorded)) recorded = null;
  if (explicit && recorded === null) {
    skipped.push(`${key}: its recorded position is outside this chain`);
    return;
  }
  const position = recorded ?? run.find((slot) => !used.has(slot)) ?? null;
  if (position === null) {
    skipped.push(`${key}: the chain has no room left`);
    return;
  }
  if (used.has(position)) {
    skipped.push(`${key}: another block already uses slot ${position}`);
    return;
  }
  const cab = findCab(dsp, node, recorded, cabNodes);
  let built: BuiltSlot;
  try {
    built = buildSlot(node, cab, catalog);
  } catch (error) {
    if (!(error instanceof HlxConvertError)) throw error;
    skipped.push(`${key}: ${error.message}`);
    return;
  }
  const slot = preset.slots[position];
  if (!slot || (slot.kind !== 6 && slot.kind !== 8)) {
    skipped.push(`${key}: slot ${position} would not take it`);
    return;
  }
  placed.set(position, built);
  used.add(position);
}

/** Implements the `recordedSlot` helper in the HLX plan module. */
function recordedSlot(
  node: Record<string, unknown>,
  dspNumber: number,
  branch: number,
  preset: HlxPreset,
): number | null {
  if ("@slot" in node) return uint(node["@slot"]);
  if (!("@position" in node)) return null;
  const position = uint(node["@position"]);
  return position !== null ? preset.slotOf(dspNumber, branch, position) : null;
}

/** Finds the cab. */
function findCab(
  dsp: Record<string, unknown>,
  node: Record<string, unknown>,
  recorded: number | null,
  cabNodes: [number, string][],
): Record<string, unknown> | null {
  const cabName = node["@cab"];
  let cabValue: unknown = typeof cabName === "string" ? (dsp[cabName] ?? null) : null;
  if (cabValue === null && recorded !== null) {
    cabValue = cabAt(dsp, cabNodes, recorded);
  }
  return isRecord(cabValue) ? cabValue : null;
}

/** Implements the `cabAt` helper in the HLX plan module. */
function cabAt(
  dsp: Record<string, unknown>,
  cabNodes: [number, string][],
  recorded: number,
): Record<string, unknown> | null {
  for (const [_cabNumber, cabKey] of cabNodes) {
    const candidate = dsp[cabKey];
    if (isRecord(candidate) && uint(candidate["@slot"]) === recorded) return candidate;
  }
  return null;
}

/** Checks the junctions. */
function checkJunctions(
  dsp: Record<string, unknown>,
  dspNumber: number,
  preset: HlxPreset,
  catalog: Catalog,
  skipped: string[],
  allowJunctionChanges: boolean,
): void {
  if (dspNumber >= preset.paths.length) return;
  const path = preset.paths[dspNumber]!;
  const junctions: [string, number | null][] = [
    ["split", path.split],
    ["join", path.join],
  ];
  for (const [nodeKey, junction] of junctions) {
    const wantedNode = dsp[nodeKey];
    const wanted = isRecord(wantedNode) ? wantedNode["@model"] : null;
    if (typeof wanted !== "string") continue;
    const junctionNumber = junction !== null ? preset.junctionModel(junction) : null;
    const holdingSymbol = junctionNumber !== null ? catalog.symbol(junctionNumber) : null;
    const holding = holdingSymbol ? holdingSymbol.symbol : null;
    if (holding === wanted) continue;
    if (holding === null) {
      skipped.push(`dsp${dspNumber}/${nodeKey}: the file wants ${wanted}, the chain has no ${nodeKey}`);
      continue;
    }
    if (!allowJunctionChanges)
      skipped.push(`dsp${dspNumber}/${nodeKey}: the file wants ${wanted}, the chain has ${holding}`);
  }
}
