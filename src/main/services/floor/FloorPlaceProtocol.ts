// Stored-place protocol adapter: read a place, compare the fingerprint the caller saw, write, then read
// it back. The device port is the USB worker's Editor/librarian channel; tests use an in-memory port.

import { createHash } from "node:crypto";

import type { PlaceRef, PresetFingerprint, PresetPlace, PlaceState } from "../../../shared/types/floorPlaces";
import type {
  PlaceReadWorkerParams,
  PlaceWriteWorkerParams,
  PlaceWriteManyWorkerParams,
  PlaceRenameWorkerParams,
  PlaceListWorkerParams,
  PlaceWorkerParams,
} from "../../../domain/backend/firmware/workerPlaceProtocol";

/** The device work the protocol adapter needs; the USB worker implements it with the editor channels. */
export interface PlaceDevicePort {
  presetNames(setlist: number): string[];
  readPreset(place: PlaceRef): Uint8Array | null;
  writePreset(place: PlaceRef, name: string, blob: Uint8Array): void;
  renamePreset(place: PlaceRef, name: string): void;
}

export interface FloorPlaceOutcome {
  result: "confirmed" | "refused" | "unknown" | "unchanged";
  value?: unknown;
  detail?: string;
}

/** True when two fingerprints describe the same stored content. */
function sameFingerprint(a: PresetFingerprint, b: PresetFingerprint): boolean {
  return a.length === b.length && a.saveCount === b.saveCount && a.contentSum === b.contentSum;
}

/** The fingerprint this editor can compute from bytes (the Floor may report more on a list). */
function fingerprintOf(blob: Uint8Array): PresetFingerprint {
  return {
    length: blob.length,
    saveCount: 0,
    contentSum: createHash("sha1").update(blob).digest("hex"),
  };
}

export class FloorPlaceProtocol {
  constructor(private readonly port: PlaceDevicePort) {}

  /** Reads one place with its name, state and fingerprint. */
  read(place: PlaceRef, names: string[] = this.port.presetNames(place.setlist)): PresetPlace {
    const blob = this.port.readPreset(place);
    const name = names[place.number] ?? "";
    if (blob === null) return { ...place, state: "empty", name: "", fingerprint: null };
    const state: PlaceState = blob.length < 3000 ? "damaged" : "valid";
    return { ...place, state, name, fingerprint: fingerprintOf(blob) };
  }

  /** Lists every place of one setlist. */
  list(setlist: number): PresetPlace[] {
    const names = this.port.presetNames(setlist);
    return names.map((_, number) => this.read({ setlist, number }, names));
  }

  /** Handles one validated place operation and returns the worker's result. */
  handle(params: PlaceWorkerParams, contentFor: (ref: string) => Uint8Array | undefined): FloorPlaceOutcome {
    if (params.action === "read") return this.handleRead(params);
    if (params.action === "list") return this.handleList(params);
    if (params.action === "write") return this.handleWrite(params, contentFor(params.contentRef));
    if (params.action === "rename") return this.handleRename(params);
    return this.handleWriteMany(params, contentFor);
  }

  /** Reads one place from the list. */
  private handleRead(params: PlaceReadWorkerParams): FloorPlaceOutcome {
    return { result: "confirmed", value: this.read({ setlist: params.setlist, number: params.number }) };
  }

  /** Lists one setlist's places. */
  private handleList(params: PlaceListWorkerParams): FloorPlaceOutcome {
    return { result: "confirmed", value: this.list(params.setlist) };
  }

  /** Refuses a changed or damaged place, writes, then confirms the read-back. */
  private handleWrite(params: PlaceWriteWorkerParams, content?: Uint8Array): FloorPlaceOutcome {
    const place = { setlist: params.setlist, number: params.number };
    const before = this.read(place);
    if (before.state === "damaged" || before.state === "unreadable")
      return { result: "refused", detail: "A damaged or unreadable place is not written." };
    if (!before.fingerprint || !sameFingerprint(before.fingerprint, params.expected))
      return { result: "refused", detail: "The stored place changed before the write." };
    if (!content || content.length === 0) return { result: "refused", detail: "The preset content could not be read." };
    this.port.writePreset(place, params.name, content);
    const after = this.read(place);
    if (after.state !== "valid" || after.name !== params.name)
      return { result: "unknown", detail: "The write could not be confirmed by reading the place back." };
    return { result: "confirmed", value: after };
  }

  /** Writes a sequence of places, stopping at the first refusal or unknown result. */
  private handleWriteMany(
    params: PlaceWriteManyWorkerParams,
    contentFor: (ref: string) => Uint8Array | undefined,
  ): FloorPlaceOutcome {
    const results: FloorPlaceOutcome[] = [];
    for (const write of params.writes) {
      const result = this.handleWrite(write, contentFor(write.contentRef));
      results.push(result);
      if (result.result !== "confirmed") break;
    }
    return { result: results.some((item) => item.result === "confirmed") ? "confirmed" : "refused", value: results };
  }

  /** Renames a place after its fingerprint matches, then confirms the name. */
  private handleRename(params: PlaceRenameWorkerParams): FloorPlaceOutcome {
    const place = { setlist: params.setlist, number: params.number };
    const before = this.read(place);
    if (before.state === "damaged" || before.state === "unreadable")
      return { result: "refused", detail: "A damaged or unreadable place is not renamed." };
    if (!before.fingerprint || !sameFingerprint(before.fingerprint, params.expected))
      return { result: "refused", detail: "The stored place changed before the rename." };
    this.port.renamePreset(place, params.name);
    const after = this.read(place);
    if (after.name !== params.name) return { result: "unknown", detail: "The rename could not be confirmed." };
    return { result: "confirmed", value: after };
  }
}
