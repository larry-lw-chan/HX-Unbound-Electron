import { describe, expect, it } from "vitest";

import { FileProblem } from "../../src/domain/backend/floorfiles/fileProblem";
import {
  POD_GO_REFUSAL,
  bundlePayload,
  presetEntry,
  presetFileKind,
  readBundlePayload,
  readHlxDocument,
  readSetlistPayload,
  setlistPayload,
  type FilePreset,
  type FileSetlist,
} from "../../src/domain/backend/floorfiles/presetFiles";

function preset(name: string, tone: Record<string, unknown> = { global: { "@tempo": 120 } }): FilePreset {
  return { name, device: 0x210001, build: "", tone };
}

function setlist(name: string, presets: (FilePreset | null)[]): FileSetlist {
  return { name, presets };
}

describe("preset file entries", () => {
  it("reads a .hlx document's preset with its name, device and tone", () => {
    const document = { schema: "L6Preset", version: 6, data: presetEntry(preset("Solo")) };
    const read = readHlxDocument(JSON.stringify(document));
    expect(read.name).toBe("Solo");
    expect(read.device).toBe(0x210001);
    expect(read.tone).toEqual({ global: { "@tempo": 120 } });
    expect(presetEntry(read)).toMatchObject({ meta: { name: "Solo" }, device: 0x210001 });
  });

  it("refuses a file that is not a readable .hlx preset", () => {
    expect(() => readHlxDocument("not json")).toThrow(FileProblem);
    expect(() => readHlxDocument(JSON.stringify({ schema: "L6Setlist" }))).toThrow("not a preset");
    expect(() => readHlxDocument(JSON.stringify({ schema: "L6Preset", data: {} }))).toThrow("holds no preset");
  });
});

describe("setlists and bundles", () => {
  it("writes 128 places with empty ones as {} and reads back nulls and the setlist name", () => {
    const payload = setlistPayload(setlist("Set A", [preset("Lead"), preset("Echo")]));
    const places = payload.presets as unknown[];
    expect(places).toHaveLength(128);
    expect(places[0]).toMatchObject({ meta: { name: "Lead" } });
    expect(places[2]).toEqual({});
    const read = readSetlistPayload(payload);
    expect(read.name).toBe("Set A");
    expect(read.presets).toHaveLength(128);
    expect(read.presets[0]?.name).toBe("Lead");
    expect(read.presets[2]).toBeNull();
  });

  it("reads a bundle's setlists in order, with their names, up to eight", () => {
    const payload = bundlePayload([setlist("Set A", [preset("Lead")]), setlist("Set B", [])]);
    const read = readBundlePayload(payload);
    expect(read.map((item) => item.name)).toEqual(["Set A", "Set B"]);
    expect(read[1]?.presets.every((place) => place === null)).toBe(true);
    expect(() => readBundlePayload({ setlists: [] })).toThrow("holds no setlists");
    expect(() => readBundlePayload({ setlists: Array.from({ length: 9 }, () => ({ presets: [] })) })).toThrow(
      "holds no setlists",
    );
    expect(() => readSetlistPayload({ presets: Array.from({ length: 129 }, () => ({})) })).toThrow("holds no setlist");
  });

  it("names file kinds and says why a POD Go file is refused", () => {
    expect(presetFileKind("A.HLX")).toBe("hlx");
    expect(presetFileKind("set.hls")).toBe("hls");
    expect(presetFileKind("bundle.HLB")).toBe("hlb");
    expect(presetFileKind("pod.pgp")).toBe("pgp");
    expect(presetFileKind("notes.txt")).toBe("other");
    expect(POD_GO_REFUSAL).toContain("POD Go");
  });
});
