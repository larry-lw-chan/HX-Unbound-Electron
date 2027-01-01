// JSON comparison helpers for the live backup floor port: a key-sorted rendering of a tone and a
// walk that drops the .hlx exporter's `@unnamed` placeholder arrays.

/** A JSON text whose object keys are sorted, so equal tones compare equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** A tone with the exporter's `@unnamed` placeholder arrays left out. */
export function withoutUnnamed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUnnamed);
  if (value && typeof value === "object") return withoutUnnamedRecord(value as Record<string, unknown>);
  return value;
}

/** One object's fields, leaving out the `@unnamed` placeholder. */
function withoutUnnamedRecord(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== "@unnamed") out[key] = withoutUnnamed(item);
  }
  return out;
}
