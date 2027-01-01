// Runtime validators for the new renderer actions. They reject partial values before anything reaches the
// Floor; the action dispatcher uses these instead of trusting a TypeScript cast.

import type { BackupRequest, PresetFileRequest } from "../../../shared/types/floorFiles";
import type { PlacesRequest } from "../../../shared/types/floorPlaces";

/** True for a non-null record. */
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

/** True for a zero-based Floor index. */
function index(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** True for a place reference. */
function place(value: unknown): boolean {
  return record(value) && index(value.setlist) && index(value.number);
}

/** True for an array of place references. */
function places(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(place);
}

/** True for a preset identity as shown when a dialog or copy was opened. */
function identity(value: unknown): boolean {
  return place(value) && typeof (value as Record<string, unknown>).name === "string";
}

/** Validates one stored-place action value. */
export function isPlacesRequest(value: unknown): value is PlacesRequest {
  if (!record(value) || typeof value.what !== "string") return false;
  const what = value.what;
  if (what === "read") return index(value.setlist);
  if (what === "copy") return places(value.from);
  if (what === "paste") return places(value.from) && place(value.to);
  if (what === "insert" || what === "move")
    return places(value.from) && place(value.at) && typeof value.after === "boolean";
  if (what === "saveAs" || what === "rename")
    return index(value.setlist) && index(value.number) && typeof value.name === "string" && identity(value.seen);
  if (what === "renameSetlist") return index(value.setlist) && typeof value.name === "string";
  if (what === "go") return typeof value.ticket === "string" && value.ticket.length > 0;
  return what === "cancel";
}

/** Validates one whole-Floor backup action value. */
export function isBackupRequest(value: unknown): value is BackupRequest {
  if (!record(value) || typeof value.what !== "string") return false;
  if (!["create", "extract", "preview", "restore", "restoreContinue", "filesStop"].includes(value.what)) return false;
  if (value.path !== undefined && typeof value.path !== "string") return false;
  if (value.folder !== undefined && typeof value.folder !== "string") return false;
  if (
    value.parts !== undefined &&
    !(Array.isArray(value.parts) && value.parts.every((part) => typeof part === "string"))
  )
    return false;
  return true;
}

/** Validates one setlist/bundle/preset file action value. */
export function isPresetFileRequest(value: unknown): value is PresetFileRequest {
  if (!record(value) || typeof value.what !== "string") return false;
  if (value.what === "importSetlist" || value.what === "importBundle" || value.what === "importPresets") {
    const paths = value.paths;
    if (!Array.isArray(paths) || paths.length === 0 || !paths.every((path) => typeof path === "string")) return false;
    if (value.scope !== undefined && value.scope !== "loaded" && value.scope !== "all") return false;
    if (value.names !== undefined && typeof value.names !== "boolean") return false;
    return value.to === undefined || place(value.to);
  }
  if (value.what === "exportSetlist" || value.what === "exportBundle" || value.what === "exportPreset") {
    const paths = value.paths;
    if (paths !== undefined && (!Array.isArray(paths) || paths.length > 1 || typeof paths[0] !== "string"))
      return false;
    return value.seen === undefined || place(value.seen);
  }
  return false;
}
