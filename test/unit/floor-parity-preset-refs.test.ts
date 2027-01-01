import { describe, expect, it } from "vitest";

import { extractPresetRefs } from "../../src/domain/backend/floorpresets/presetRefs";

function toneDoc(tone: Record<string, unknown>): string {
  return JSON.stringify({ schema: "L6Preset", version: 6, data: { meta: { name: "Fixture" }, tone } });
}

describe("preset reference extraction", () => {
  it("finds capture numbers in block values, snapshot values and controller ranges", () => {
    const text = toneDoc({
      dsp0: {
        block0: { "@model": "HD2_AmpNAMLite", Model: 5, Gain: 0.5 },
        block1: { "@model": "HD2_AmpTest", Gain: 0.5 },
        block2: { "@model": "HD2_AmpNAMPedal", Model: 2 },
        inputA: { "@model": "HD2_AppDSPFlow1Input" },
      },
      controller: {
        dsp0: { block0: { Model: { "@controller": 11, "@min": 8, "@max": 10 } } },
      },
      snapshot0: { controllers: { dsp0: { block0: { Model: 7 } } } },
      snapshot1: { controllers: { dsp0: { block2: { Model: 4 } } } },
    });
    expect(extractPresetRefs(text)).toEqual({
      captureNumbers: [2, 4, 5, 7, 8, 9, 10],
      irSlotNumbers: [],
      irHashes: [],
    });
  });

  it("finds IR slot numbers and hashes from IR blocks, their ranges and the UUID table", () => {
    const text = toneDoc({
      dsp1: { block0: { "@model": "HD2_ImpulseResponse1024", Index: 12 } },
      controller: {
        dsp1: { block0: { Index: { "@controller": 9, "@min": 30, "@max": 32 } } },
      },
      snapshot0: { controllers: { dsp1: { block0: { Index: 13 } } } },
      irUuidTable: {
        "12": "hash12",
        "13": "hash13",
        "30": "hash30",
        "31": "hash31",
        "32": "hash32",
      },
    });
    expect(extractPresetRefs(text)).toEqual({
      captureNumbers: [],
      irSlotNumbers: [12, 13, 30, 31, 32],
      irHashes: ["hash12", "hash13", "hash30", "hash31", "hash32"],
    });
  });

  it("reads an array UUID table and ignores out-of-range and unrelated numbers", () => {
    const table = Array.from({ length: 128 }, (_, index) => `slot-${index + 1}`);
    const text = toneDoc({
      dsp0: {
        block0: { "@model": "HD2_AmpNAMLite", Model: 129, Gain: 5 },
        block1: { "@model": "HD2_ImpulseResponse2048", Index: 0 },
        block2: { "@model": "HD2_ImpulseResponse1024", Index: 3 },
      },
      irUuidTable: table,
    });
    expect(extractPresetRefs(text)).toEqual({
      captureNumbers: [],
      irSlotNumbers: [3],
      irHashes: ["slot-3"],
    });
  });

  it("returns null for content that is not a readable tone document", () => {
    expect(extractPresetRefs("not json")).toBeNull();
    expect(extractPresetRefs(JSON.stringify({ data: {} }))).toBeNull();
    expect(extractPresetRefs(new TextEncoder().encode("\u0000\u0001"))).toBeNull();
    expect(extractPresetRefs(JSON.stringify({ data: { tone: { dsp0: {} } } }))).toEqual({
      captureNumbers: [],
      irSlotNumbers: [],
      irHashes: [],
    });
  });
});
