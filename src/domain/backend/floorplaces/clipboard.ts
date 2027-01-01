// The stored-preset copy clipboard. Copying reads each source once and holds those bytes and the
// fingerprint they were read under; pasting never re-reads the source. Any later copy replaces the
// clipboard, and a source written since the copy makes the paste refuse with "no".

import type { PlaceRef, PresetFingerprint } from "../../../shared/types/floorPlaces";
import { samePresetFingerprint } from "./place";

/** One preset held from a copy: its name, content file and the fingerprint it had when copied. */
export interface HeldPreset {
  from: PlaceRef;
  name: string;
  fingerprint: PresetFingerprint | null;
  /** The app-managed content file holding the bytes read at copy time. */
  contentRef: string;
}

/** What the clipboard holds for one connection; the next copy replaces it. */
export class PlaceClipboard {
  private held: HeldPreset[] | null = null;

  /** Replaces the clipboard with the presets just copied. */
  hold(items: readonly HeldPreset[]): void {
    this.held = items.map((item) => ({ ...item, from: { ...item.from } }));
  }

  /** Returns the held presets, or null when nothing was copied. */
  peek(): readonly HeldPreset[] | null {
    return this.held;
  }

  /** Clears the clipboard, as cancelling a copy does. */
  clear(): void {
    this.held = null;
  }
}

/** Returns the first held source whose current fingerprint no longer matches the copy, if any. */
export function staleSource(
  held: readonly HeldPreset[],
  current: (place: PlaceRef) => PresetFingerprint | null,
): HeldPreset | null {
  for (const item of held) {
    if (!samePresetFingerprint(current(item.from), item.fingerprint)) return item;
  }
  return null;
}
