// Runtime-validated auxiliary worker requests: favourites, Command Center, Global EQ, preset fingerprints
// and capture-number operations. The payload carries intent only; the worker decides the device steps.

export const AUX_FAMILIES = ["favourite", "command-center", "geq", "preset-fingerprints", "amp-number"] as const;

export type AuxFamily = (typeof AUX_FAMILIES)[number];

const ACTIONS: Record<AuxFamily, readonly string[]> = {
  favourite: ["read", "use", "add", "delete", "delete-several", "rename", "move", "copy", "paste", "save", "sort"],
  "command-center": ["read", "set", "copy", "paste", "copy-all", "paste-all", "clear-all"],
  geq: ["read", "set"],
  "preset-fingerprints": ["list"],
  "amp-number": ["list", "send", "take-off", "change-number", "migrate", "send-missing"],
};

/** One validated auxiliary operation. Extra payload fields are interpreted by the worker's adapter. */
export type AuxWorkerParams = { family: AuxFamily; action: string } & Record<string, unknown>;

/** Checks whether a family is known. */
function isFamily(value: unknown): value is AuxFamily {
  return typeof value === "string" && (AUX_FAMILIES as readonly string[]).includes(value);
}

/** Parses one auxiliary request, returning null for an unknown family or action. */
export function parseAuxParams(value: unknown): AuxWorkerParams | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (!isFamily(candidate.family) || typeof candidate.action !== "string") return null;
  if (!ACTIONS[candidate.family].includes(candidate.action)) return null;
  return candidate as AuxWorkerParams;
}
