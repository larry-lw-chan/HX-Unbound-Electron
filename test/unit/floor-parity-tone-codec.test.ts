import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { exportHlx } from "../../src/domain/backend/helix/hlxConvert";
import { Catalog } from "../../src/domain/backend/helix/hlxModels";
import { planTone, toneFromPresetBlob } from "../../src/domain/backend/floorfiles/tone";

function catalogSources(): Record<string, string> {
  const directory = resolve("test/unit/fixtures/helix-res");
  return Object.fromEntries(
    readdirSync(directory).map((name) => [name, readFileSync(resolve(directory, name), "utf8")]),
  );
}

describe("tone codec over the existing .hlx conversion", () => {
  const catalog = new Catalog(catalogSources());
  const blob = new Uint8Array(readFileSync(resolve("test/fixtures/parity/helix-synthetic.bin")));

  it("reads the tone from stored bytes exactly as the .hlx exporter writes it", () => {
    const exported: unknown = JSON.parse(new TextDecoder().decode(exportHlx(blob, "Synthetic", catalog)));
    const expected = (exported as { data: { tone: Record<string, unknown> } }).data.tone;
    const document = toneFromPresetBlob(blob, "Synthetic", catalog);
    expect(document.name).toBe("Synthetic");
    expect(document.tone).toEqual(expected);
    expect(Object.keys(document.tone).length).toBeGreaterThan(0);
  });

  it("plans a tone for the existing live path", () => {
    const plan = planTone(toneFromPresetBlob(blob, "Synthetic", catalog), blob, catalog);
    expect(plan.name).toBe("Synthetic");
    expect(Array.isArray(plan.steps)).toBe(true);
  });
});
