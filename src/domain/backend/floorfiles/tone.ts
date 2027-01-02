// Tone-level view over the existing HX Edit .hlx conversion. A stored preset's bytes become the JSON
// "tone" the file formats carry, and a tone becomes an edit plan for the live .hlx path.

import type { HlxPlan } from "../helix/hlxConvert";
import { exportHlx, planHlx } from "../helix/hlxConvert";
import type { Catalog } from "../helix/hlxModels";

export interface ToneDocument {
  name: string;
  tone: Record<string, unknown>;
}

/** Converts stored preset bytes to HX Edit's JSON tone, reusing the existing .hlx exporter. */
export function toneFromPresetBlob(blob: Uint8Array, name: string, catalog: Catalog): ToneDocument {
  const document: unknown = JSON.parse(new TextDecoder().decode(exportHlx(blob, name, catalog)));
  const data = document && typeof document === "object" ? (document as { data?: Record<string, unknown> }).data : null;
  const meta = data && typeof data.meta === "object" ? (data.meta as { name?: unknown }) : null;
  const tone =
    data && typeof data.tone === "object" && data.tone !== null ? (data.tone as Record<string, unknown>) : {};
  return { name: typeof meta?.name === "string" ? meta.name : name, tone };
}

/** Plans in the existing .hlx live path without a second converter; the caller applies the plan. */
export function planTone(
  tone: ToneDocument,
  templateBlob: Uint8Array,
  catalog: Catalog,
  allowJunctionChanges = false,
): HlxPlan {
  return planHlx(
    JSON.stringify({ data: { meta: { name: tone.name }, tone: tone.tone } }),
    templateBlob,
    catalog,
    allowJunctionChanges,
  );
}
