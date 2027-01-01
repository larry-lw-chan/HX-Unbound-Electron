// Shared DTOs for the whole-library scan that finds every stored preset using a capture number or IR slot.

import type { PlaceRef, PresetFingerprint } from "./floorPlaces";

export interface PresetIndexRecord extends PlaceRef {
  fingerprint: PresetFingerprint;
  readAt: number;
  captureNumbers: number[];
  irSlotNumbers: number[];
  irHashes: string[];
  damage: "none" | "damaged" | "unreadable";
}

/** Users of one capture number or IR, plus anything that prevented a complete answer. */
export interface PresetUsageReport {
  captureNumber?: number;
  irSlot?: number;
  irHash?: string;
  users: string[];
  blocked: string[];
  complete: boolean;
}

/** A removal or clear check against every stored preset: allowed, or refused with affected names. */
export interface PresetUsageDecision {
  allowed: boolean;
  /** The stored presets (and any known loaded preset) that use the entry. */
  users: string[];
  /** The presets that could not be read; any one blocks the change. */
  blocked: string[];
  /** What the player is told when the decision is refused. */
  reason?: string;
}
