// Synthetic preset/tone/snapshot/favourite builders for the parity tests. The shapes follow HX Edit JSON
// closely enough for codec and scan tests without using licensed preset files.

import type { Favourite } from "../../../src/shared/types/floorAux";

export interface PresetDocumentOptions {
  name?: string;
  tone?: Record<string, unknown>;
}

/** Builds an HX Edit-style preset document. */
export function presetDocument(options: PresetDocumentOptions = {}): Record<string, unknown> {
  return {
    data: {
      device: 2162689,
      device_version: 0,
      meta: { name: options.name ?? "Synthetic Preset" },
      tone: options.tone ?? {},
    },
  };
}

/** Builds the JSON text a simulated stored place holds. */
export function presetText(name = "Synthetic Preset", tone: Record<string, unknown> = {}): string {
  return JSON.stringify(presetDocument({ name, tone }));
}

/** Builds one synthetic snapshot value list. */
export function snapshotValues(count = 2): Record<string, number>[] {
  return Array.from({ length: count }, (_, index) => ({ amp: index + 1 }));
}

/** Builds a synthetic favourite. */
export function favourite(number: number, name: string, block: Record<string, unknown> = {}): Favourite {
  return { number, name, category: "amp", symbol: "HD2_AmpNAMLite", form: "mono", block, origin: "floor" };
}

/** Builds a synthetic `.hxb` backup object for codec tests. */
export function syntheticBackup(name = "Synthetic Preset") {
  return {
    format: "hxb" as const,
    version: 1,
    setlists: [
      {
        index: 1,
        name: "Setlist 1",
        presets: [{ setlist: 1, number: 1, name, contentRef: "preset-1.hlx" }],
      },
    ],
    irs: [],
    settings: [],
    favourites: [],
    userDefaults: [],
    damaged: [],
    identity: "synthetic-backup",
  };
}
