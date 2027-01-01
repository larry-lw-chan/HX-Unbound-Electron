import { describe, expect, it } from "vitest";

import { kindOf } from "../../src/domain/backend/live/liveModels";
import type { LiveModelContext } from "../../src/domain/backend/live/liveTypes";
import type { SessionCatalog, SessionCatalogModel } from "../../src/domain/backend/session/types";

const FAMILIES = [
  "amp",
  "preamp",
  "cab",
  "delay",
  "reverb",
  "distortion",
  "modulation",
  "dynamics",
  "eq",
  "wah",
  "pitch",
  "filter",
  "volume",
  "send/return",
  "looper",
  "ir",
];

function context(models: Record<string, SessionCatalogModel>): LiveModelContext {
  const catalog: SessionCatalog = { models };
  return { catalog, table: [], bySymbol: new Map(), defaults: {} };
}

describe("catalog-driven block families", () => {
  it("makes every catalog block family placeable, not only amp/preamp/delay/reverb", () => {
    const models = Object.fromEntries(FAMILIES.map((key) => [`HD2_${key}`, { key, name: key }]));
    const ctx = context(models);
    for (const key of FAMILIES) expect(kindOf(ctx, `HD2_${key}`), key).not.toBeNull();
  });

  it("gives the Floor's block kind for the special families and 1 for the rest", () => {
    const ctx = context({
      amp: { key: "amp" },
      preamp: { key: "preamp" },
      cab: { key: "cab" },
      delay: { key: "delay" },
      reverb: { key: "reverb" },
      "send/return": { key: "send/return" },
      looper: { key: "looper" },
      distortion: { key: "distortion" },
      modulation: { key: "modulation" },
    });
    expect(kindOf(ctx, "amp")).toBe(17);
    expect(kindOf(ctx, "preamp")).toBe(17);
    expect(kindOf(ctx, "cab")).toBe(15);
    expect(kindOf(ctx, "delay")).toBe(8);
    expect(kindOf(ctx, "reverb")).toBe(8);
    expect(kindOf(ctx, "send/return")).toBe(9);
    expect(kindOf(ctx, "looper")).toBe(22);
    expect(kindOf(ctx, "distortion")).toBe(1);
    expect(kindOf(ctx, "modulation")).toBe(1);
  });

  it("reads the family from category when the catalog has no key", () => {
    const ctx = context({ HD2_Drive: { category: "Distortion" }, HD2_Echo: { category: "Delay" } });
    expect(kindOf(ctx, "HD2_Drive")).toBe(1);
    expect(kindOf(ctx, "HD2_Echo")).toBe(8);
  });

  it("returns null for a model with no catalog family", () => {
    const ctx = context({ HD2_Mystery: { name: "?" } });
    expect(kindOf(ctx, "HD2_Mystery")).toBeNull();
    expect(kindOf(ctx, "nope")).toBeNull();
  });
});
