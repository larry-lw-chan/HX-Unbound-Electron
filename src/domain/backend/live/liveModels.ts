// The live session's view of the unit's model ids: Helix.sym, the model definitions and its parameters.

import { asMap } from "../helix/wireMsgpack";
import type { WireMap } from "../helix/wireTypes";
import { K_BODY, K_BODY_VALUES, K_VALUES } from "../helix/helixBlob";
import type { ParamValue, SessionCatalog, SessionModelParam } from "../session/types";
import type { LiveModelContext, ModelDefaults, SymbolEntry } from "./liveTypes";

const KIND_DELAY = 8;
const KIND_AMP = 17;

export const GRAMMAR_SWITCHES = ["@trails"] as const;

/** Block kinds the Floor uses for the catalog's families; every other effect family is a kind-1 block. */
const FAMILY_KINDS: Readonly<Record<string, number>> = {
  amp: KIND_AMP,
  preamp: KIND_AMP,
  cab: 15,
  delay: KIND_DELAY,
  reverb: KIND_DELAY,
  "send/return": 9,
  sendreturn: 9,
  looper: 22,
  split: 0,
  merge: 0,
};

export const SPLIT_SYMBOLS = [
  "HD2_AppDSPFlowSplitAB",
  "HD2_AppDSPFlowSplitXOver",
  "HD2_AppDSPFlowSplitY",
  "HD2_AppDSPFlowSplitDyn",
] as const;

export const INPUT_PARAMS = ["noiseGate", "threshold", "decay"] as const;
export const OUTPUT_PARAMS = ["pan", "gain"] as const;
export const JOIN_SYMBOL = "HD2_AppDSPFlowJoin";
export const OUTPUT_SYMBOL = "HD2_AppDSPFlowOutput";
export const INPUT_SYMBOLS: Readonly<Record<number, string>> = {
  0: "HD2_AppDSPFlow1Input",
  1: "HD2_AppDSPFlow2Input",
};

export const INPUT_ROUTE = 5;
export const OUTPUT_ROUTE = 6;
export const ENTRY_VALUES = 7;
export const SPLIT_INPUT = 14;
export const SPLIT_NODE = 15;
export const JOIN_OUTPUT = 16;
export const JOIN_NODE = 17;
export const ROUTE_BRANCH = 18;

/** Builds the model context. */
export function buildModelContext(
  catalog: SessionCatalog,
  table: readonly SymbolEntry[],
  defaults: ModelDefaults,
): LiveModelContext {
  const bySymbol = new Map<string, number>();
  table.forEach((entry, index) => {
    if (!bySymbol.has(entry.symbol)) bySymbol.set(entry.symbol, index);
  });
  return { catalog, table, bySymbol, defaults };
}

/** Implements the `symbolOf` helper in the live models module. */
export function symbolOf(ctx: LiveModelContext, modelId: unknown): string {
  if (typeof modelId !== "number" || !Number.isInteger(modelId)) return "";
  return ctx.table[modelId]?.symbol ?? "";
}

/** Implements the `variantOf` helper in the live models module. */
export function variantOf(symbol: string): { base: string; stereo: boolean | null } {
  if (symbol.length > 4 && symbol.endsWith("Mono")) {
    return { base: symbol.slice(0, -4), stereo: false };
  }
  if (symbol.length > 6 && symbol.endsWith("Stereo")) {
    return { base: symbol.slice(0, -6), stereo: true };
  }
  return { base: symbol, stereo: null };
}

/** Implements the `parametersOf` helper in the live models module. */
export function parametersOf(ctx: LiveModelContext, modelId: unknown): string[] {
  const entry = typeof modelId === "number" && Number.isInteger(modelId) ? ctx.table[modelId] : undefined;
  if (entry && entry.parameters.length > 0) return [...entry.parameters];
  const model = ctx.catalog.models?.[symbolOf(ctx, modelId)];
  return (model?.params ?? [])
    .map((param) => param.id)
    .filter((id): id is string => typeof id === "string" && id !== "" && !id.startsWith("@"));
}

/** Implements the `catalogSymbol` helper in the live models module. */
export function catalogSymbol(ctx: LiveModelContext, modelId: unknown): { symbol: string; stereo: boolean | null } {
  const symbol = symbolOf(ctx, modelId);
  if (!symbol) return { symbol: "", stereo: null };
  const models = ctx.catalog.models ?? {};
  if (symbol in models) return { symbol, stereo: variantOf(symbol).stereo };
  const variant = variantOf(symbol);
  return variant.base in models ? { symbol: variant.base, stereo: variant.stereo } : { symbol, stereo: null };
}

/** Implements the `variantId` helper in the live models module. */
export function variantId(ctx: LiveModelContext, symbol: string, stereo: boolean): number | null {
  const { base } = variantOf(symbol);
  const wanted = stereo ? "Stereo" : "Mono";
  const other = stereo ? "Mono" : "Stereo";
  for (const name of [symbol, base + wanted, base + other, base]) {
    const found = ctx.bySymbol.get(name);
    if (found !== undefined) return found;
  }
  for (const name of [symbol + wanted, symbol + other]) {
    const found = ctx.bySymbol.get(name);
    if (found !== undefined) return found;
  }
  return null;
}

/** The numeric block kind of a catalog model; every catalog family is placeable. */
export function kindOf(ctx: LiveModelContext, symbol: string): number | null {
  const model = ctx.catalog.models?.[symbol];
  const family = typeof model?.key === "string" ? model.key : typeof model?.category === "string" ? model.category : "";
  if (!family) return null;
  return FAMILY_KINDS[family.toLowerCase()] ?? 1;
}

type ParamDefinition = SessionModelParam;

/** Returns the fallback value. */
function fallbackValue(
  name: string,
  param: ParamDefinition | undefined,
  fallback: Record<string, ParamValue>,
): ParamValue {
  return param ? (param.default ?? null) : (fallback[name] ?? null);
}

/** Returns the typed value. */
function typedValue(name: string, value: ParamValue, param: ParamDefinition | undefined): ParamValue {
  if (param?.kind === "switch") return Boolean(value);
  if (typeof value === "boolean" || name.startsWith("TempoSync")) return Boolean(value);
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "number") return param?.whole ? Math.round(value) : value;
  return 0.0;
}

/** Implements the `newModelValues` helper in the live models module. */
export function newModelValues(ctx: LiveModelContext, modelId: number, symbol: string): unknown[] | null {
  const model = ctx.catalog.models?.[symbol] ?? {};
  const known = new Map<string, ParamDefinition>();
  for (const param of model.params ?? []) {
    if (param.id) known.set(param.id, param);
  }
  const names = parametersOf(ctx, modelId);
  if (names.length === 0) return null;
  const base = variantOf(symbol).base;
  const fallback = ctx.defaults[symbol] ?? ctx.defaults[base] ?? {};
  const values = names.map((name) => typedValue(name, fallbackValue(name, known.get(name), fallback), known.get(name)));
  const trails = known.get("@trails");
  if (trails) values.push(Boolean(trails.default));
  return values;
}

/** Checks the `hasBlockValues` condition. */
function hasBlockValues(entry: unknown): boolean {
  if (!(entry instanceof Map)) return false;
  const body = asMap(entry.get(K_BODY));
  const values = asMap(body?.get(K_BODY_VALUES));
  return Array.isArray(values?.get(K_VALUES));
}

/** Implements the `catalogParamIds` helper in the live models module. */
function catalogParamIds(ctx: LiveModelContext, symbol: string): Set<string> {
  const known = new Set<string>();
  for (const param of ctx.catalog.models?.[symbol]?.params ?? []) {
    if (param.id) known.add(param.id);
  }
  return known;
}

/** Implements the `blockValuesFor` helper in the live models module. */
export function blockValuesFor(ctx: LiveModelContext, modelId: number, entry: WireMap): Record<string, ParamValue> {
  const names = parametersOf(ctx, modelId);
  const values = hasBlockValues(entry) ? rawBlockValues(entry) : [];
  const known = catalogParamIds(ctx, catalogSymbol(ctx, modelId).symbol);
  const out: Record<string, ParamValue> = {};
  names.forEach((name, index) => {
    if (index < values.length && known.has(name)) out[name] = valueOf(values[index]);
  });
  const extras = values.slice(names.length);
  GRAMMAR_SWITCHES.forEach((name, offset) => {
    if (offset < extras.length && known.has(name)) out[name] = valueOf(extras[offset]);
  });
  return out;
}

/** Implements the `rawBlockValues` helper in the live models module. */
function rawBlockValues(entry: WireMap): unknown[] {
  const body = asMap(entry.get(K_BODY));
  const values = asMap(body?.get(K_BODY_VALUES))?.get(K_VALUES);
  return Array.isArray(values) ? values : [];
}

/** Implements the `flowValues` helper in the live models module. */
export function flowValues(ctx: LiveModelContext, entry: WireMap): Record<string, ParamValue> {
  const modelId = entry.get(8);
  const bundle = asMap(entry.get(ENTRY_VALUES));
  const values = bundle?.get(K_VALUES);
  const list = Array.isArray(values) ? values : [];
  const symbol = typeof modelId === "number" ? symbolOf(ctx, modelId) : "";
  const params = ctx.catalog.models?.[symbol]?.params ?? [];
  const out: Record<string, ParamValue> = {};
  params.forEach((param, index) => {
    if (param.id && index < list.length) out[param.id] = valueOf(list[index]);
  });
  return out;
}

/** Implements the `valueOf` operation. */
export function valueOf(value: unknown): ParamValue {
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean" || value === null) {
    return value;
  }
  return null;
}
