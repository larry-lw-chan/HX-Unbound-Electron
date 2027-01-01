// The unit's preset blob ("l6-helix"): MessagePack sections read and written with the offset table.
// Sections are Maps with the wire's integer keys; unchanged sections are copied from the original bytes.

import { asMap, decodeMessagePackAt, encodeMessagePack, markFloatKeys, type WireMap } from "./wireMsgpack";

export type { WireMap } from "./wireMsgpack";

export const MAGIC = "l6-helix\0";
const TABLE_BYTES = 48;
const SECTION_ORDER = [0, 1, 3, 4, 2, 5, 6, 7, 10] as const;
export const SECTION_DSP = [0, 1] as const;

const K_GRID = 22;
export const K_TYPE = 19;
export const K_BODY = 20;
export const TYPE_SPLIT = 2;
export const TYPE_JOIN = 3;
export const TYPE_BLOCK = 6;
const TYPE_EMPTY = 8;
export const GRID_SIZE = 20;
const LANES = { 0: [1, 2, 3, 4, 5, 6, 7, 8], 1: [11, 12, 13, 14, 15, 16, 17, 18] } as const;
export const BLOCKS_PER_LANE = 8;

export const K_BODY_MODEL = 24;
const K_BODY_KIND = 9;
const K_BODY_ENABLED = 10;
export const K_BODY_VALUES = 11;
export const K_BODY_CAB_VALUES = 12;
export const K_MODEL_LINKED = 23;
export const K_MODEL_ID = 25;
export const K_MODEL_CAB = 26;
export const K_COUNT = 2;
export const K_COUNT_SHORT = 3;
export const K_VALUES = 4;
const SHORT_COUNT_KINDS: ReadonlySet<number> = new Set([8, 9, 15, 16]);

export const K_SNAPSHOTS = 10;
export const K_SNAPSHOT_CURRENT = 6;
export const SNAPSHOT_VALUES = 2;
export const SNAPSHOT_ENABLED = 3;
export const SNAPSHOT_NAME = 4;
export const SNAPSHOT_TEMPO = 5;
export const SNAPSHOT_ROW_EMPTY = 64;
export const SECTION_SNAPSHOT_PARAMS = 4;
export const K_SNAPSHOT_PARAM_DSP = 28;
export const K_SNAPSHOT_PARAM_INDEX = 29;
export const K_TEMPO = 16;

export class BlobError extends Error {
  /** Initializes the BlobError instance and its dependencies. */
  constructor(message: string) {
    super(message);
    this.name = "BlobError";
  }
}

export interface DecodedBlob {
  magic: string;
  sections: WireMap;
}

interface RawSection {
  value: unknown;
  bytes: Uint8Array;
}

/** Returns the error text. */
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Implements the `decode` operation. */
export function decode(blob: Uint8Array): DecodedBlob {
  let magic: unknown;
  let sections: unknown;
  let end = 0;
  try {
    const first = decodeMessagePackAt(blob, 0);
    magic = first.value;
    const second = decodeMessagePackAt(blob, first.end);
    const third = decodeMessagePackAt(blob, second.end);
    sections = third.value;
    end = third.end;
  } catch (error) {
    throw new BlobError("not a preset blob: " + errorText(error));
  }
  if (typeof magic !== "string" || !magic.startsWith("l6-helix") || !(sections instanceof Map)) {
    throw new BlobError("not a preset blob");
  }
  if (end !== blob.length) {
    throw new BlobError(`trailing bytes after the preset map (${end} of ${blob.length} used)`);
  }
  return { magic, sections: sections as WireMap };
}

/** Implements the `rawSections` helper in the helix blob module. */
function rawSections(blob: Uint8Array): Map<unknown, RawSection> {
  const magic = decodeMessagePackAt(blob, 0);
  const table = decodeMessagePackAt(blob, magic.end);
  let at = table.end;
  const head = blob[at];
  if (head === undefined || (head & 0xf0) !== 0x80) {
    throw new BlobError("the preset map is not a fixmap");
  }
  const count = head & 0x0f;
  at += 1;
  const out = new Map<unknown, RawSection>();
  for (let index = 0; index < count; index++) {
    const key = decodeMessagePackAt(blob, at);
    const start = key.end;
    const value = decodeMessagePackAt(blob, start);
    out.set(key.value, { value: value.value, bytes: blob.slice(start, value.end) });
    at = value.end;
  }
  return out;
}

/** Implements the `valuesEqual` helper in the helix blob module. */
function valuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left instanceof Uint8Array && right instanceof Uint8Array) {
    return left.length === right.length && left.every((byte, index) => byte === right[index]);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => valuesEqual(item, right[index]));
  }
  if (left instanceof Map && right instanceof Map) {
    return mapsEqual(left, right);
  }
  return false;
}

/** Implements the `mapsEqual` helper in the helix blob module. */
function mapsEqual(left: Map<unknown, unknown>, right: Map<unknown, unknown>): boolean {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (!right.has(key) || !valuesEqual(value, right.get(key))) return false;
  }
  return true;
}

/** Implements the `concatBytes` helper in the helix blob module. */
function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Implements the `tableBytes` helper in the helix blob module. */
function tableBytes(words: number[]): Uint8Array {
  const table = new Uint8Array(TABLE_BYTES);
  const view = new DataView(table.buffer);
  words.forEach((word, index) => view.setUint32(index * 4, word, true));
  return table;
}

/** Implements the `encode` operation. */
export function encode(magic: string, sections: WireMap, like?: Uint8Array | null): Uint8Array {
  const raw = like ? rawSections(like) : new Map<unknown, RawSection>();
  const head = encodeMessagePack(magic);
  const tableHeader = Uint8Array.of(0xda, 0x00, TABLE_BYTES);
  const mapOffset = head.length + tableHeader.length + TABLE_BYTES;
  if (sections.size > 15) throw new BlobError("too many sections for the table");
  const body: Uint8Array[] = [Uint8Array.of(0x80 | sections.size)];
  const offsets = new Map<unknown, number>();
  let bodyLength = 1;
  for (const [key, value] of sections) {
    offsets.set(key, mapOffset + bodyLength);
    const kept = raw.get(key);
    const valueBytes = kept && valuesEqual(kept.value, value) ? kept.bytes : encodeMessagePack(value);
    const keyBytes = encodeMessagePack(key);
    body.push(keyBytes, valueBytes);
    bodyLength += keyBytes.length + valueBytes.length;
  }
  const end = mapOffset + bodyLength;
  const words = [mapOffset];
  for (const key of SECTION_ORDER) words.push(offsets.get(key) ?? end);
  words.push(end, end);
  return concatBytes([head, tableHeader, tableBytes(words), ...body]);
}

/** Implements the `grid` helper in the helix blob module. */
export function grid(sections: WireMap, dsp: number): unknown[] {
  const section = asMap(sections.get(dsp));
  const entries = section?.get(K_GRID);
  if (!section || !Array.isArray(entries) || entries.length !== GRID_SIZE) {
    throw new BlobError(`section ${dsp} is not a DSP grid`);
  }
  return entries;
}

/** Implements the `whole` helper in the helix blob module. */
function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

/** Implements the `entryIndex` helper in the helix blob module. */
export function entryIndex(lane: number, position: number): number {
  if ((lane !== 0 && lane !== 1) || !whole(position) || position < 0 || position >= BLOCKS_PER_LANE) {
    throw new BlobError(`no block at lane ${lane} position ${position}`);
  }
  return LANES[lane][position]!;
}

/** Implements the `place` helper in the helix blob module. */

/** Implements the `emptySlot` helper in the helix blob module. */
export function emptySlot(): WireMap {
  return new Map<unknown, unknown>([
    [K_TYPE, TYPE_EMPTY],
    [K_BODY, null],
  ]);
}

/** Checks whether the value is a block. */
export function isBlock(entry: unknown): entry is WireMap {
  return entry instanceof Map && entry.get(K_TYPE) === TYPE_BLOCK && entry.get(K_BODY) instanceof Map;
}

/** Returns the block model. */
export function blockModel(entry: WireMap): number {
  const body = asMap(entry.get(K_BODY));
  const model = asMap(body?.get(K_BODY_MODEL));
  const id = model?.get(K_MODEL_ID);
  if (!whole(id)) throw new BlobError("the block has no model");
  return id;
}

/** Implements the `blockKind` helper in the helix blob module. */
export function blockKind(entry: WireMap): number {
  const body = asMap(entry.get(K_BODY));
  const value = body?.get(K_BODY_KIND);
  return Math.trunc(Number(value || 0));
}

/** Implements the `blockEnabled` helper in the helix blob module. */
export function blockEnabled(entry: WireMap): boolean {
  const body = asMap(entry.get(K_BODY));
  if (!body) return true;
  return body.has(K_BODY_ENABLED) ? Boolean(body.get(K_BODY_ENABLED)) : true;
}

/** Sets the block enabled. */
export function setBlockEnabled(entry: WireMap, enabled: boolean): void {
  const body = asMap(entry.get(K_BODY));
  if (!body) throw new BlobError("that entry is not a block");
  body.set(K_BODY_ENABLED, Boolean(enabled));
}

/** Implements the `blockValues` helper in the helix blob module. */
export function blockValues(entry: WireMap): unknown[] {
  const body = asMap(entry.get(K_BODY));
  const values = asMap(body?.get(K_BODY_VALUES))?.get(K_VALUES);
  if (!Array.isArray(values)) throw new BlobError("the block has no parameter values");
  return values;
}

/** Sets the block value. */
export function setBlockValue(entry: WireMap, index: number, value: unknown): void {
  const values = blockValues(entry);
  if (!whole(index) || index < 0 || index >= values.length) {
    throw new BlobError(`no parameter ${index} on this block (${values.length} values)`);
  }
  values[index] = value;
}

/** Implements the `markedValues` helper in the helix blob module. */
function markedValues(values: unknown[]): unknown[] {
  const copy = values.slice();
  markFloatKeys(
    copy,
    copy.flatMap((value, index) => (typeof value === "number" ? [index] : [])),
  );
  return copy;
}

/** Implements the `newBlock` helper in the helix blob module. */
export function newBlock(modelId: number, kind: number, values: unknown[], enabled = true): WireMap {
  const count = values.length;
  const short = SHORT_COUNT_KINDS.has(kind) ? 1 : 0;
  const model = new Map<unknown, unknown>([
    [K_MODEL_LINKED, false],
    [K_MODEL_ID, Math.trunc(Number(modelId))],
    [K_MODEL_CAB, -1],
  ]);
  const valueMap = new Map<unknown, unknown>([
    [K_COUNT, count],
    [K_COUNT_SHORT, count - short],
    [K_VALUES, markedValues(values)],
  ]);
  const cabValues = new Map<unknown, unknown>([
    [K_COUNT, 0],
    [K_COUNT_SHORT, 0],
    [K_VALUES, []],
  ]);
  const body = new Map<unknown, unknown>([
    [K_BODY_MODEL, model],
    [K_BODY_KIND, Math.trunc(Number(kind))],
    [K_BODY_ENABLED, Boolean(enabled)],
    [K_BODY_VALUES, valueMap],
    [K_BODY_CAB_VALUES, cabValues],
  ]);
  return new Map<unknown, unknown>([
    [K_TYPE, TYPE_BLOCK],
    [K_BODY, body],
  ]);
}

/** Implements the `dspUsed` helper in the helix blob module. */
