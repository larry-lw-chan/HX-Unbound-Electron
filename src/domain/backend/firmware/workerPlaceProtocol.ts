// Runtime-validated staged-place requests between Main and the exclusive USB worker.
// These operations carry a fingerprint so a write can prove the place is still the one that was read.

import type { PresetFingerprint } from "../../../shared/types/floorPlaces";

export interface PlaceLocationParams {
  setlist: number;
  number: number;
}

export interface PlaceReadWorkerParams extends PlaceLocationParams {
  action: "read";
}

export interface PlaceListWorkerParams {
  action: "list";
  setlist: number;
}

export interface PlaceWriteWorkerParams extends PlaceLocationParams {
  action: "write";
  name: string;
  /** An app-managed file reference; bytes never travel in the worker request. */
  contentRef: string;
  expected: PresetFingerprint;
}

export interface PlaceRenameWorkerParams extends PlaceLocationParams {
  action: "rename";
  name: string;
  expected: PresetFingerprint;
}

export interface PlaceWriteManyWorkerParams {
  action: "write-many";
  writes: PlaceWriteWorkerParams[];
}

export type PlaceWorkerParams =
  | PlaceReadWorkerParams
  | PlaceListWorkerParams
  | PlaceWriteWorkerParams
  | PlaceRenameWorkerParams
  | PlaceWriteManyWorkerParams;

/** Checks a non-negative integer. */
function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Checks a Floor place index (the Floor numbers places from zero; the page shows them from 001). */
function isPlaceNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Checks a preset fingerprint. */
export function isPresetFingerprint(value: unknown): value is PresetFingerprint {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return isCount(candidate.length) && isCount(candidate.saveCount) && typeof candidate.contentSum === "string";
}

/** Checks one place location. */
function isPlaceLocation(value: Record<string, unknown>): boolean {
  return isPlaceNumber(value.setlist) && isPlaceNumber(value.number);
}

/** True when a write-shaped payload is missing its name, content reference or expected fingerprint. */
function hasInvalidWriteShape(value: Record<string, unknown>): boolean {
  return (
    !isPlaceLocation(value) ||
    typeof value.name !== "string" ||
    typeof value.contentRef !== "string" ||
    !isPresetFingerprint(value.expected)
  );
}

/** Parses one place operation, returning null for any partial or malformed payload. */
export function parsePlaceParams(value: unknown): PlaceWorkerParams | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.action === "list") {
    return isPlaceNumber(candidate.setlist) ? { action: "list", setlist: candidate.setlist } : null;
  }
  if (candidate.action === "write-many") {
    const writes = parseWriteMany(candidate.writes);
    return writes === null ? null : { action: "write-many", writes };
  }
  if (!isPlaceLocation(candidate)) return null;
  const location = { setlist: candidate.setlist as number, number: candidate.number as number };
  if (candidate.action === "read") return { action: "read", ...location };
  if (candidate.action !== "write" && candidate.action !== "rename") return null;
  if (hasInvalidWriteShape(candidate)) return null;
  const shared = { ...location, name: candidate.name as string, expected: candidate.expected as PresetFingerprint };
  if (candidate.action === "write") return { action: "write", ...shared, contentRef: candidate.contentRef as string };
  return { action: "rename", ...shared };
}

/** Parses the ordered writes of a multi-place operation. */
function parseWriteMany(value: unknown): PlaceWriteWorkerParams[] | null {
  if (!Array.isArray(value)) return null;
  const writes: PlaceWriteWorkerParams[] = [];
  for (const item of value) {
    const write = parseWriteItem(item);
    if (write === null) return null;
    writes.push(write);
  }
  return writes;
}

/** Parses one write-shaped entry of a multi-place operation. */
function parseWriteItem(value: unknown): PlaceWriteWorkerParams | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!isPlaceLocation(item) || hasInvalidWriteShape(item)) return null;
  return {
    action: "write",
    setlist: item.setlist as number,
    number: item.number as number,
    name: item.name as string,
    contentRef: item.contentRef as string,
    expected: item.expected as PresetFingerprint,
  };
}
