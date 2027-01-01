// Snapshot names, tempos, on/off rows, controller records and value recall on a decoded blob.

import {
  K_SNAPSHOT_CURRENT,
  K_SNAPSHOT_PARAM_DSP,
  K_SNAPSHOT_PARAM_INDEX,
  K_SNAPSHOTS,
  K_TEMPO,
  SNAPSHOT_ENABLED,
  SNAPSHOT_NAME,
  SNAPSHOT_ROW_EMPTY,
  SNAPSHOT_TEMPO,
  SNAPSHOT_VALUES,
  SECTION_DSP,
  SECTION_SNAPSHOT_PARAMS,
  BlobError,
  grid,
  isBlock,
  setBlockEnabled,
  setBlockValue,
} from "./helixBlob";
import { asMap, type WireMap } from "./wireMsgpack";
import { GRID_SIZE } from "./helixBlob";

/** The snapshot node's colour field (0 = automatic, 1..11 HX Edit's colours). */
const SNAPSHOT_COLOUR = 12;

export interface SnapshotRecord {
  slot: number;
  row: number;
  dsp: number;
  grid: number;
  param: number;
  inner: WireMap;
}

const textDecoder = new TextDecoder();

/** Implements the `whole` helper in the helix snapshots module. */
function whole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

/** Implements the `snapshotSection` helper in the helix snapshots module. */
function snapshotSection(sections: WireMap): WireMap {
  const section = asMap(sections.get(K_SNAPSHOTS));
  if (!section || !Array.isArray(section.get(K_SNAPSHOTS))) return new Map();
  return section;
}

/** Implements the `snapshotEntries` helper in the helix snapshots module. */
function snapshotEntries(sections: WireMap): unknown[] {
  const entries = snapshotSection(sections).get(K_SNAPSHOTS);
  return Array.isArray(entries) ? entries : [];
}

/** Implements the `snapshotEntry` helper in the helix snapshots module. */
export function snapshotEntry(sections: WireMap, index: number): WireMap | null {
  if (!whole(index)) return null;
  const entries = snapshotEntries(sections);
  if (index < 0 || index >= entries.length) return null;
  return asMap(entries[index]);
}

/** Returns the snapshot text. */
function snapshotText(value: unknown): string {
  if (value instanceof Uint8Array) return textDecoder.decode(value);
  if (typeof value === "string") return value;
  return value ? String(value) : "";
}

/** Implements the `snapshotNames` helper in the helix snapshots module. */
export function snapshotNames(sections: WireMap): string[] {
  const names: string[] = [];
  for (const raw of snapshotEntries(sections)) {
    const snapshot = asMap(raw);
    if (!snapshot) continue;
    const name = snapshotText(snapshot.get(SNAPSHOT_NAME) || "");
    names.push((name.split("\0")[0] ?? "").trim());
  }
  return names;
}

/** Implements the `tempo` helper in the helix snapshots module. */
export function tempo(sections: WireMap): number {
  const section = asMap(sections.get(5));
  const value = section?.get(K_TEMPO);
  return typeof value === "number" ? Number(value) : 0.0;
}

/** Implements the `snapshotTempos` helper in the helix snapshots module. */
export function snapshotTempos(sections: WireMap): (number | null)[] {
  const out: (number | null)[] = [];
  for (const raw of snapshotEntries(sections)) {
    const snapshot = asMap(raw);
    const value = snapshot?.get(SNAPSHOT_TEMPO);
    out.push(typeof value === "number" ? Number(value) : null);
  }
  return out;
}

/** Implements the `snapshotIndex` helper in the helix snapshots module. */
export function snapshotIndex(sections: WireMap): number {
  const section = asMap(sections.get(K_SNAPSHOTS));
  const value = section?.get(K_SNAPSHOT_CURRENT);
  const count = Math.max(snapshotEntries(sections).length, 1);
  if (whole(value) && value >= 0 && value < count) return value;
  return 0;
}

/** Sets the snapshot index. */
function setSnapshotIndex(sections: WireMap, index: number): void {
  const section = asMap(sections.get(K_SNAPSHOTS));
  if (!section) throw new BlobError("the preset has no snapshot section");
  const count = Math.max(snapshotEntries(sections).length, 1);
  if (!whole(index) || index < 0 || index >= count) throw new BlobError(`no snapshot ${index}`);
  section.set(K_SNAPSHOT_CURRENT, index);
}

/** Sets the snapshot name. */
export function setSnapshotName(sections: WireMap, index: number, name: string): void {
  const snapshot = snapshotEntry(sections, index);
  if (!snapshot) throw new BlobError(`no snapshot ${index}`);
  snapshot.set(SNAPSHOT_NAME, String(name) + "\0");
}

/** Implements the `snapshotRecords` helper in the helix snapshots module. */
export function snapshotRecords(sections: WireMap): SnapshotRecord[] {
  const records: SnapshotRecord[] = [];
  const slots = sections.get(SECTION_SNAPSHOT_PARAMS);
  if (!Array.isArray(slots)) return records;
  slots.forEach((raw, slot) => {
    const record = recordAt(raw, slot);
    if (record) records.push(record);
  });
  return records;
}

/** Implements the `recordAt` helper in the helix snapshots module. */
function recordAt(raw: unknown, slot: number): SnapshotRecord | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const outer = asMap(raw[0]);
  if (!outer) return null;
  const inner = asMap(outer.get(1));
  if (!inner) return null;
  const address = asMap(inner.get(6));
  const gridIndex = inner.get(5);
  const row = outer.get(0);
  if (!address || !whole(gridIndex) || !whole(row)) return null;
  const dsp = address.get(K_SNAPSHOT_PARAM_DSP) ?? 0;
  const param = address.get(K_SNAPSHOT_PARAM_INDEX);
  if (!whole(dsp) || (dsp !== 0 && dsp !== 1) || !whole(param)) return null;
  return { slot, row, dsp, grid: gridIndex, param, inner };
}

/** Implements the `snapshotRecord` helper in the helix snapshots module. */
export function snapshotRecord(
  sections: WireMap,
  dsp: number,
  gridIndex: number,
  param: number,
): SnapshotRecord | null {
  return (
    snapshotRecords(sections).find(
      (record) => record.dsp === dsp && record.grid === gridIndex && record.param === param,
    ) ?? null
  );
}

/** Implements the `snapshotValues` helper in the helix snapshots module. */
export function snapshotValues(sections: WireMap, index: number): Map<number, unknown> {
  const snapshot = snapshotEntry(sections, index);
  const rows = snapshot?.get(SNAPSHOT_VALUES);
  const out = new Map<number, unknown>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2) continue;
    if (!whole(row[1]) || row[1] === SNAPSHOT_ROW_EMPTY) continue;
    out.set(row[1], row.length > 2 ? row[2] : null);
  }
  return out;
}

/** Sets the snapshot value. */
export function setSnapshotValue(sections: WireMap, index: number, rowIndex: number, value: unknown): boolean {
  const snapshot = snapshotEntry(sections, index);
  const rows = snapshot?.get(SNAPSHOT_VALUES);
  if (!Array.isArray(rows)) return false;
  const row = rows.find((item) => Array.isArray(item) && item.length >= 3 && whole(item[1]) && item[1] === rowIndex);
  if (!Array.isArray(row)) return false;
  row[2] = value;
  return true;
}

/** Implements the `enabledRow` helper in the helix snapshots module. */
function enabledRow(sections: WireMap, index: number, dsp: number, gridIndex: number): unknown[] | null {
  const snapshot = snapshotEntry(sections, index);
  const rows = snapshot?.get(SNAPSHOT_ENABLED);
  if ((dsp !== 0 && dsp !== 1) || !whole(gridIndex) || gridIndex < 0 || gridIndex >= GRID_SIZE) {
    return null;
  }
  const at = dsp * GRID_SIZE + gridIndex;
  if (!Array.isArray(rows) || at < 0 || at >= rows.length) return null;
  const row = rows[at];
  return Array.isArray(row) && row.length >= 2 ? row : null;
}

/** Implements the `snapshotEnabled` helper in the helix snapshots module. */
export function snapshotEnabled(sections: WireMap, index: number, dsp: number, gridIndex: number): boolean | null {
  const row = enabledRow(sections, index, dsp, gridIndex);
  return row ? Boolean(row[1]) : null;
}

/** Sets the snapshot enabled. */
export function setSnapshotEnabled(
  sections: WireMap,
  index: number,
  dsp: number,
  gridIndex: number,
  enabled: boolean,
): boolean {
  const row = enabledRow(sections, index, dsp, gridIndex);
  if (!row) return false;
  row[1] = Boolean(enabled);
  return true;
}

/** Applies the snapshot. */
export function applySnapshot(sections: WireMap, index: number): void {
  setSnapshotIndex(sections, index);
  const values = snapshotValues(sections, index);
  for (const dsp of SECTION_DSP) {
    const entries = snapshotGrid(sections, dsp);
    if (!entries) continue;
    applyEnabledRows(sections, index, dsp, entries);
  }
  applyRecords(sections, values);
}

/** Implements the `snapshotGrid` helper in the helix snapshots module. */
function snapshotGrid(sections: WireMap, dsp: number): unknown[] | null {
  try {
    return grid(sections, dsp);
  } catch (error) {
    if (error instanceof BlobError) return null;
    throw error;
  }
}

/** Applies the enabled rows. */
function applyEnabledRows(sections: WireMap, index: number, dsp: number, entries: unknown[]): void {
  for (const [position, entry] of entries.entries()) {
    if (!isBlock(entry)) continue;
    const enabled = snapshotEnabled(sections, index, dsp, position);
    if (enabled !== null) setBlockEnabled(entry, enabled);
  }
}

/** Applies the records. */
function applyRecords(sections: WireMap, values: Map<number, unknown>): void {
  for (const record of snapshotRecords(sections)) {
    applyRecord(sections, record, values);
  }
}

/** Applies the record. */
function applyRecord(sections: WireMap, record: SnapshotRecord, values: Map<number, unknown>): void {
  if (!values.has(record.row)) return;
  const entry = gridEntry(sections, record.dsp, record.grid);
  if (!isBlock(entry)) return;
  setRecordValue(entry, record.param, values.get(record.row));
}

/** Implements the `gridEntry` helper in the helix snapshots module. */
function gridEntry(sections: WireMap, dsp: number, index: number): unknown {
  try {
    return grid(sections, dsp)[index];
  } catch (error) {
    if (error instanceof BlobError) return undefined;
    throw error;
  }
}

/** Sets the record value. */
function setRecordValue(entry: WireMap, param: number, value: unknown): void {
  try {
    setBlockValue(entry, param, value);
  } catch (error) {
    if (!(error instanceof BlobError)) throw error;
  }
}

/** The colour of a snapshot (0..11), or null when the blob holds none. */
export function snapshotColour(sections: WireMap, index: number): number | null {
  const value = snapshotEntry(sections, index)?.get(SNAPSHOT_COLOUR);
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 11 ? value : null;
}

/** Sets a snapshot's colour in the blob; false for an unknown snapshot or a colour outside 0..11. */
export function setSnapshotColour(sections: WireMap, index: number, colour: number): boolean {
  const entry = snapshotEntry(sections, index);
  if (!entry || !Number.isInteger(colour) || colour < 0 || colour > 11) return false;
  entry.set(SNAPSHOT_COLOUR, colour);
  return true;
}
