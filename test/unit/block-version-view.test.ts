import { describe, expect, it } from "vitest";

import { blockVersionView } from "../../src/renderer/workbench/services/BlockVersionView";
import type { InspectorState } from "../../src/renderer/workbench/models";

const identity = "a".repeat(64);

function state(overrides: Partial<InspectorState>): InspectorState {
  return { blocks: [], ...overrides };
}

describe("the per-block NAM version selector", () => {
  it("marks the current and available store versions for the selected block", () => {
    const view = blockVersionView(
      { model: "HD2_AmpNAMLite", slot: 1 },
      state({
        captures: [
          { slot: 1, id: identity, variant: "original" },
          { slot: 3, id: identity, variant: "light16" },
        ],
      }),
    );
    expect(view?.identity).toBe(identity);
    expect(view?.choices.find((choice) => choice.current)?.key).toBe("original");
    expect(view?.choices.filter((choice) => choice.available).map((choice) => choice.key)).toEqual([
      "original",
      "light16",
    ]);
  });

  it("recognises a legacy version capture row by its suffixed id", () => {
    const view = blockVersionView(
      { model: "HD2_AmpNAMPedal", slot: 4 },
      state({ versionCaptures: [{ slot: 4, id: `${identity}:pedal` }] }),
    );
    expect(view?.identity).toBe(identity);
    expect(view?.choices.find((choice) => choice.current)?.key).toBe("pedal");
  });

  it("offers the row only for a captured NAM block", () => {
    expect(blockVersionView({ model: "HD2_AmpUSDeluxeVib", slot: 1 }, state({}))).toBeNull();
    expect(blockVersionView({ model: "HD2_AmpNAMLite", slot: 4 }, state({ captures: [] }))).toBeNull();
  });
});
