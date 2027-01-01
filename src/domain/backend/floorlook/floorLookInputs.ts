// Resolves the picture inputs of a look from the Floor's own reading, without the developer
// .live.json file: the scene backgrounds the Floor shows, the capture pictures it lists by store
// slot and the model pictures it names. A reading that did not say an input is missing is not
// guessed; the caller keeps the look to the inputs the Floor gave.

import { isRecord } from "../catalog/catalogRecord";

type PictureInputKind = "scene" | "capture" | "model";

export interface FloorPictureInput {
  kind: PictureInputKind;
  /** The id the Floor names it by: a scene id, a capture store number as text, or a model picture id. */
  id: string;
}

/** What the Floor said about its pictures, from its own look/status reading. */
export interface FloorLookReading {
  scenes?: readonly string[];
  captures?: readonly string[];
  models?: readonly string[];
  /** Pictures the Floor said it does not hold. */
  missing?: readonly string[];
}

export interface FloorLookInputs {
  inputs: FloorPictureInput[];
  /** The pictures the Floor said it lacks. */
  missing: string[];
  /** True when the inputs came from the Floor's reading: no .live.json is needed for these. */
  fromFloor: true;
  /** Why the inputs could not be resolved: the Floor's look has not been read yet. */
  reason?: string;
}

/** One text label of a list entry: a plain string, or a record with the named text field. */
function labelOf(item: unknown, field: string): string | null {
  if (typeof item === "string" && item) return item;
  if (isRecord(item) && typeof item[field] === "string" && item[field]) return item[field] as string;
  return null;
}

/** Text labels of one named list. */
function labelsOf(value: unknown, field: string): string[] {
  if (isRecord(value)) return Object.keys(value);
  if (!Array.isArray(value)) return [];
  return value.map((item) => labelOf(item, field)).filter((label): label is string => label !== null);
}

/** The reading of one Floor look state or status record; null when there is nothing to read. */
export function floorLookReading(source: unknown): FloorLookReading | null {
  if (!isRecord(source)) return null;
  const captures = Array.isArray(source["captures"])
    ? source["captures"].flatMap((item) => {
        if (typeof item === "number") return [String(item)];
        if (typeof item === "string" && item) return [item];
        if (isRecord(item) && typeof item["slot"] === "number") return [String(item["slot"])];
        return [];
      })
    : [];
  return {
    scenes: labelsOf(source["scenes"], "name"),
    captures,
    models: labelsOf(source["models"] ?? source["pictures"], "id"),
    missing: labelsOf(source["missing"] ?? source["missingPictures"], "id"),
  };
}

/** The picture inputs a reading resolves to, each id once, with what the Floor said it lacks. */
export function floorLookInputs(reading: FloorLookReading | null | undefined): FloorLookInputs {
  if (!reading) {
    return { inputs: [], missing: [], fromFloor: true, reason: "The Floor's look has not been read yet." };
  }
  const inputs: FloorPictureInput[] = [
    ...(reading.scenes ?? []).map((id) => ({ kind: "scene" as const, id })),
    ...(reading.captures ?? []).map((id) => ({ kind: "capture" as const, id })),
    ...(reading.models ?? []).map((id) => ({ kind: "model" as const, id })),
  ];
  return { inputs: uniqueInputs(inputs), missing: [...new Set(reading.missing ?? [])], fromFloor: true };
}

/** Keeps the first of each kind and id. */
function uniqueInputs(inputs: readonly FloorPictureInput[]): FloorPictureInput[] {
  const seen = new Set<string>();
  const out: FloorPictureInput[] = [];
  for (const input of inputs) {
    const key = `${input.kind}:${input.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(input);
  }
  return out;
}

/** Whether an input the look asks for is one the Floor's reading resolved. */
export function floorInputAvailable(input: FloorPictureInput, reading: FloorLookReading | null | undefined): boolean {
  if (!reading) return false;
  if (input.kind === "scene") return (reading.scenes ?? []).includes(input.id);
  if (input.kind === "capture") return (reading.captures ?? []).includes(input.id);
  return (reading.models ?? []).includes(input.id);
}
