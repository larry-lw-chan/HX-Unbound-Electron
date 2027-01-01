import { describe, expect, it } from "vitest";

import {
  floorInputAvailable,
  floorLookInputs,
  floorLookReading,
} from "../../src/domain/backend/floorlook/floorLookInputs";
import { FloorLookService } from "../../src/renderer/workbench/services/FloorLookService";
import type { FloorLookDeps } from "../../src/renderer/workbench/services/FloorLookContext";

describe("picture inputs resolved from the Floor (no .live.json)", () => {
  it("reads scenes, capture slots and model pictures from the Floor's look state", () => {
    const reading = floorLookReading({
      scenes: [{ name: "studio" }, { name: "dusk" }],
      captures: [3, { slot: 5 }, "9"],
      pictures: ["model:plexi"],
    });
    expect(reading).toEqual({
      scenes: ["studio", "dusk"],
      captures: ["3", "5", "9"],
      models: ["model:plexi"],
      missing: [],
    });
    const inputs = floorLookInputs(reading);
    expect(inputs.fromFloor).toBe(true);
    expect(inputs.reason).toBeUndefined();
    expect(inputs.inputs).toEqual([
      { kind: "scene", id: "studio" },
      { kind: "scene", id: "dusk" },
      { kind: "capture", id: "3" },
      { kind: "capture", id: "5" },
      { kind: "capture", id: "9" },
      { kind: "model", id: "model:plexi" },
    ]);
  });

  it("keeps the Floor's missing pictures aside and never invents an input", () => {
    const reading = floorLookReading({ scenes: ["studio"], missingPictures: ["capture:9"] });
    const inputs = floorLookInputs(reading);
    expect(inputs.missing).toEqual(["capture:9"]);
    expect(floorInputAvailable({ kind: "scene", id: "studio" }, reading)).toBe(true);
    expect(floorInputAvailable({ kind: "capture", id: "9" }, reading)).toBe(false);
    expect(floorInputAvailable({ kind: "scene", id: "studio" }, null)).toBe(false);
  });

  it("deduplicates repeated ids and reports an unread Floor as unresolved", () => {
    const once = floorLookInputs({ scenes: ["studio", "studio"], captures: ["3", "3"] });
    expect(once.inputs).toEqual([
      { kind: "scene", id: "studio" },
      { kind: "capture", id: "3" },
    ]);
    expect(floorLookReading(null)).toBeNull();
    expect(floorLookInputs(null)).toMatchObject({ inputs: [], missing: [], fromFloor: true });
    expect(floorLookInputs(null).reason).toContain("has not been read yet");
  });

  it("uses the Floor's reading in the look service without a developer file", () => {
    const deps = {
      server: { floor: { scenes: [{ name: "studio" }], captures: [3], missing: ["model:x"] } },
    } as unknown as FloorLookDeps;
    const inputs = new FloorLookService(deps).pictureInputs();
    expect(inputs).toMatchObject({
      fromFloor: true,
      missing: ["model:x"],
      inputs: [
        { kind: "scene", id: "studio" },
        { kind: "capture", id: "3" },
      ],
    });
  });
});
