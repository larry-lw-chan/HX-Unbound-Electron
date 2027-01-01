// Removal guard for captures and IR slots: known loaded-preset uses plus the whole-library scan report.
// An empty known-use list is never proof about unopened presets, so a requested removal also needs a
// complete scan; the report names both the users and the presets that prevented an answer.

import type { PresetUsageDecision, PresetUsageReport } from "../../../shared/types/floorPresetScan";

export interface KnownCaptureUse {
  presetName: string;
  loaded: boolean;
  storage: "store" | "ir-slot";
  numbers: readonly number[];
}

export type CaptureRemovalDecision = PresetUsageDecision;

/** Refuses a removal when a known preset or any scanned stored preset uses the entry. */
export function captureRemoval(
  entry: { number: number; storage: "store" | "ir-slot" },
  uses: readonly KnownCaptureUse[],
  wholeLibrary?: PresetUsageReport,
): CaptureRemovalDecision {
  const known = uses
    .filter((use) => use.storage === entry.storage && use.numbers.includes(entry.number))
    .map((use) => use.presetName);
  const users = [...new Set([...known, ...(wholeLibrary?.users ?? [])])];
  const blocked = [...(wholeLibrary?.blocked ?? [])];
  if (wholeLibrary && !wholeLibrary.complete) {
    const names = blocked.length > 0 ? blocked.join(", ") : "some presets could not be read";
    return {
      allowed: false,
      users,
      blocked,
      reason: `The presets that may use this could not all be read: ${names}.`,
    };
  }
  if (users.length === 0) return { allowed: true, users: [], blocked };
  return {
    allowed: false,
    users,
    blocked,
    reason: `Used by ${users.join(", ")}. Change those presets before removing it.`,
  };
}
