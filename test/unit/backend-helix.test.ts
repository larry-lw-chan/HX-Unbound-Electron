import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  Catalog,
  assignBypass,
  applySnapshot,
  blockEnabled,
  blockModel,
  blockValues,
  controlsFor,
  decode,
  encode,
  exportHlx,
  forBlock,
  grid,
  isBlock,
  newBlock,
  parse,
  planHlx,
  setBlockEnabled,
  setBlockValue,
  setBypassFootswitch,
  setController,
  setSnapshotEnabled,
  setSnapshotName,
  setSnapshotValue,
  snapshotEnabled,
  snapshotIndex,
  snapshotNames,
  snapshotRecord,
  snapshotRecords,
  snapshotTempos,
  snapshotValues,
  tempo,
} from "../../src/domain/backend/helix";
import type { WireMap } from "../../src/domain/backend/helix";

// helix-synthetic.{bin,hlx} and helix-synthetic-plan.json were generated once with the Python
// reference from the synthetic catalog in fixtures/helix-res; the test itself needs no Python.

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function fixture(name: string): Buffer {
  return readFileSync(resolve("test/unit/fixtures", name));
}

function catalogSources(): Record<string, string> {
  const directory = resolve("test/unit/fixtures/helix-res");
  const sources: Record<string, string> = {};
  for (const name of readdirSync(directory)) {
    sources[name] = readFileSync(resolve(directory, name), "utf8");
  }
  return sources;
}

function bytesEqual(actual: Uint8Array, expected: Uint8Array): boolean {
  return Buffer.from(actual).equals(Buffer.from(expected));
}

function map(entries: [unknown, unknown][]): WireMap {
  return new Map(entries);
}

function emptyGrid(): WireMap[] {
  return Array.from({ length: 20 }, () =>
    map([
      [19, 8],
      [20, null],
    ]),
  );
}

function param(
  place: number,
  source: number,
  block: number,
  target: number,
  options: { min?: number; max?: number; setting?: boolean; cc?: number } = {},
): WireMap {
  const inner = map([
    [0, source],
    [1, options.cc ?? 4],
    [2, options.min ?? 0],
    [3, options.max ?? 1],
    [4, 0],
    [5, block],
    [
      6,
      map([
        [28, Math.floor(block / 20)],
        [29, target],
        [41, options.setting ?? false],
      ]),
    ],
    [7, options.cc ?? 0],
    [13, false],
  ]);
  return map([
    [0, place],
    [1, inner],
  ]);
}

function bypass(place: number, source: number, block: number, ccNumber?: number): WireMap {
  const inner = map([
    [0, source],
    [1, ccNumber ?? 0],
    [2, null],
    [3, null],
    [4, 2],
    [5, block],
    [9, 5],
    [13, false],
  ]);
  return map([
    [0, place],
    [1, inner],
  ]);
}

function assignmentSections(...sources: [number, WireMap[]][]): WireMap {
  const table: (WireMap[] | null)[] = Array.from({ length: 20 }, () => null);
  for (const [source, entries] of sources) table[source] = entries;
  return map([
    [4, table],
    [3, map([[8, Array.from({ length: 20 }, () => null)]])],
  ]);
}

describe("helix catalog metadata", () => {
  const catalog = new Catalog(catalogSources());

  it("reads model parameters, categories and symbols", () => {
    expect(catalog.symbol(0)?.symbol).toBe("HD2_AmpTest");
    expect(catalog.modelForNumber(0)?.name).toBe("Test Amp");
    expect(catalog.param(0, 1)?.kind).toBe("bool");
    expect(catalog.param(0, 2)?.kind).toBe("int");
    expect(catalog.param(0, 0)?.accepts(0.25)).toBe(true);
    expect(catalog.param(0, 0)?.accepts(2)).toBe(false);
    expect(catalog.categoryOf("HD2_AmpTest")).toBe("Amp");
    expect(catalog.categoryOf("HD2_AmpTestStereo")).toBe("Amp");
  });

  it("resolves stereo symbols and engine tags from categories", () => {
    expect(catalog.resolve("HD2_AmpTest", { "@stereo": true })?.number).toBe(1);
    expect(catalog.resolve("HD2_AmpTest", { "@stereo": false })?.number).toBe(0);
    expect(catalog.typeTag(0, false)).toBe(17);
    expect(catalog.typeTag(0, true)).toBe(18);
    expect(catalog.typeTag(3, true)).toBe(16);
    expect(catalog.typeTag(3, false)).toBe(15);
    expect(catalog.typeTag(5, false)).toBe(23);
    expect(catalog.typeTag(2, false)).toBe(8);
    expect(catalog.valueCount2(2, 4)).toBe(3);
    expect(catalog.valueCount2(4, 1)).toBe(1);
  });
});

describe("helix blob codec and snapshots", () => {
  const synthetic = new Uint8Array(fixture("helix-synthetic.bin"));
  const real = new Uint8Array(readFileSync(resolve("test/fixtures/hx_proto_preset.bin")));

  it("decodes and re-encodes the synthetic blob byte for byte", () => {
    const decoded = decode(synthetic);
    expect(decoded.magic).toBe("l6-helix\0");
    expect(decoded.sections).toBeInstanceOf(Map);
    expect(bytesEqual(encode(decoded.magic, decoded.sections), synthetic)).toBe(true);
    expect(bytesEqual(encode(decoded.magic, decoded.sections, synthetic), synthetic)).toBe(true);
  });

  it("decodes a unit-made fixture and keeps untouched bytes on re-encode", () => {
    const decoded = decode(real);
    expect(decoded.magic).toBe("l6-helix\0");
    expect(bytesEqual(encode(decoded.magic, decoded.sections, real), real)).toBe(true);
    const entries = grid(decoded.sections, 0);
    const blocks = entries.filter(isBlock).map((entry) => blockModel(entry));
    expect(blocks).toEqual([101, 323, 18, 323, 129, 120]);
  });

  it("refuses a document that is not a preset blob", () => {
    expect(() => decode(new TextEncoder().encode('{"schema":"L6Preset"}'))).toThrow();
    expect(() => decode(new Uint8Array())).toThrow();
  });

  it("reads and edits snapshots with the section 10 shapes", () => {
    const decoded = decode(synthetic);
    expect(snapshotNames(decoded.sections)).toEqual(["MAIN", "LEAD"]);
    expect(tempo(decoded.sections)).toBe(110.5);
    expect(snapshotIndex(decoded.sections)).toBe(1);
    expect(snapshotTempos(decoded.sections)).toEqual([120, 130.5]);
    expect(snapshotValues(decoded.sections, 0)).toEqual(
      new Map([
        [0, Math.fround(0.35)],
        [1, Math.fround(0.8)],
      ]),
    );
    expect(snapshotValues(decoded.sections, 1)).toEqual(new Map([[0, Math.fround(0.2)]]));
    expect(snapshotEnabled(decoded.sections, 0, 0, 1)).toBe(true);
    expect(snapshotEnabled(decoded.sections, 1, 0, 1)).toBe(false);
    expect(setSnapshotEnabled(decoded.sections, 1, 0, 1, true)).toBe(true);
    expect(snapshotEnabled(decoded.sections, 1, 0, 1)).toBe(true);
    expect(setSnapshotValue(decoded.sections, 1, 0, 0.25)).toBe(true);
    expect(snapshotValues(decoded.sections, 1).get(0)).toBe(0.25);
    expect(setSnapshotValue(decoded.sections, 1, 3, 0.25)).toBe(false);
    setSnapshotName(decoded.sections, 1, "Lead");
    expect(snapshotNames(decoded.sections)).toEqual(["MAIN", "Lead"]);
    expect(snapshotRecords(decoded.sections)).toEqual([]);
    expect(snapshotRecord(decoded.sections, 0, 1, 0)).toBeNull();
  });

  it("recalls snapshot on/off states into the grid", () => {
    const decoded = decode(synthetic);
    const grid0 = grid(decoded.sections, 0);
    expect(blockEnabled(grid0[1] as WireMap)).toBe(true);
    expect(blockEnabled(grid0[2] as WireMap)).toBe(false);
    applySnapshot(decoded.sections, 1);
    expect(snapshotIndex(decoded.sections)).toBe(1);
    expect(blockEnabled(grid0[1] as WireMap)).toBe(false);
    expect(blockEnabled(grid0[2] as WireMap)).toBe(true);
    applySnapshot(decoded.sections, 0);
    expect(blockEnabled(grid0[1] as WireMap)).toBe(true);
    expect(blockEnabled(grid0[2] as WireMap)).toBe(false);
  });

  it("creates the unit block shape and edits values", () => {
    const entry = newBlock(274, 8, [0.5, 0.25]);
    expect(isBlock(entry)).toBe(true);
    expect(blockModel(entry)).toBe(274);
    expect(entry.get(19)).toBe(6);
    const body = entry.get(20) as WireMap;
    expect(body.get(9)).toBe(8);
    const values = body.get(11) as WireMap;
    expect(values.get(2)).toBe(2);
    expect(values.get(3)).toBe(1);
    expect(blockValues(entry)).toEqual([0.5, 0.25]);
    setBlockValue(entry, 1, 0.75);
    expect(blockValues(entry)).toEqual([0.5, 0.75]);
    setBlockEnabled(entry, false);
    expect(blockEnabled(entry)).toBe(false);
    expect(() => setBlockValue(entry, 9, 1)).toThrow();
    const gridEntries = emptyGrid();
    gridEntries[1] = entry;
    expect(gridEntries.filter(isBlock)).toHaveLength(1);
  });
});

describe("hlx export and plan parity", () => {
  const catalog = new Catalog(catalogSources());
  const blob = new Uint8Array(fixture("helix-synthetic.bin"));
  const expectedDocument = new Uint8Array(fixture("helix-synthetic.hlx"));

  it("exports the exact Python document bytes", () => {
    const document = exportHlx(blob, "Fixture", catalog);
    expect(bytesEqual(document, expectedDocument)).toBe(true);
    expect(Buffer.from(document).toString("utf8").startsWith('{\n  "data"')).toBe(true);
  });

  it("plans the same steps, skipped items and warnings", () => {
    const plan = planHlx(expectedDocument, blob, catalog);
    const expected = JSON.parse(fixture("helix-synthetic-plan.json").toString("utf8")) as JsonValue;
    expect(plan as unknown as JsonValue).toEqual(expected);
    expect(plan.steps.map((step) => step.block)).toEqual([1, 2, 4, 11, 12, 13]);
    expect(plan.warnings).toHaveLength(1);
    expect(plan.skipped[0]).toContain("no engine class for HD2_Unused");
  });

  it("clamps a float that round-off puts a hair outside its range", () => {
    const document = JSON.parse(Buffer.from(expectedDocument).toString("utf8")) as {
      data: { tone: { dsp0: Record<string, Record<string, unknown>> } };
    };
    const block = Object.values(document.data.tone.dsp0).find((node) => node["@slot"] === 1)!;
    block["Gain"] = -0.00002;
    const plan = planHlx(JSON.stringify(document), blob, catalog);
    expect(plan.steps.find((step) => step.block === 1)?.params[0]?.value).toBe(0);
  });

  it("reports a malformed document or template as an HlxConvertError", () => {
    expect(() => exportHlx(new Uint8Array(), "Name", catalog)).toThrow();
    expect(() => planHlx("not json", blob, catalog)).toThrow();
    expect(() => planHlx("{}", new Uint8Array(), catalog)).toThrow();
  });
});

describe("helix assignment conversion", () => {
  it("parses parameters, bypasses and globals in source order", () => {
    const sections = assignmentSections(
      [1, [param(9, 1, 22, 3, { min: 0.25, max: 0.75 })]],
      [3, [bypass(0, 3, 3)]],
      [6, [param(0, 6, 5, 1)]],
      [
        18,
        [
          bypass(1, 18, 9, 77),
          param(2, 18, 9, 5, { cc: 42 }),
          map([
            [
              1,
              map([
                [0, 18],
                [1, 4],
                [2, 0],
                [3, 60],
                [4, 1],
                [5, 8],
                [8, 45],
                [13, false],
              ]),
            ],
          ]),
        ],
      ],
    );
    const found = parse(sections);
    expect(found.map((item) => [item.kind, item.source, item.block])).toEqual([
      ["param", 1, 22],
      ["bypass", 3, 3],
      ["param", 6, 5],
      ["bypass", 18, 9],
      ["param", 18, 9],
      ["global", 18, 8],
    ]);
    expect(found[0]?.place).toBe(9);
    expect([found[0]?.dsp, found[0]?.grid]).toEqual([1, 2]);
    expect(found[0]?.cc).toBeNull();
    expect(found[3]?.cc).toBe(77);
    expect(found[5]?.global).toBe(45);
    expect(found[5]?.dsp).toBe(0);
  });

  it("merges parameter controls for a grid place", () => {
    const sections = assignmentSections(
      [1, [param(0, 1, 3, 2, { min: 1, max: 4 })]],
      [18, [param(0, 18, 3, 1, { cc: 77 })]],
      [6, [bypass(0, 6, 3)]],
    );
    expect(forBlock(sections, 3).map((item) => item.kind)).toEqual(["param", "bypass", "param"]);
    const controls = controlsFor(sections, 0, 3, 4);
    expect(controls.get(0)).toEqual({ controller: 0, min: 0, max: 1, cc: 0 });
    expect(controls.get(1)).toEqual({ controller: 18, min: 0, max: 1, cc: 77 });
    expect(controls.get(2)).toEqual({ controller: 1, min: 1, max: 4, cc: 0 });
    expect(controlsFor(sections, 2, 0, 4).size).toBe(0);
    expect(forBlock(sections, 999)).toEqual([]);
  });

  it("writes, moves and removes parameter assignments", () => {
    const sections: WireMap = new Map();
    expect(setController(sections, 0, 3, 2, 4, 6, { min: 0.2, max: 0.8 })).toBe(true);
    const table = sections.get(4) as unknown[];
    expect(table).toHaveLength(20);
    const entries = table[6] as WireMap[];
    expect(entries).toHaveLength(1);
    const inner = entries[0]?.get(1) as WireMap;
    expect(inner.get(0)).toBe(6);
    expect(inner.get(1)).toBe(4);
    expect(inner.get(2)).toBe(0.2);
    expect(inner.get(5)).toBe(3);
    const target = inner.get(6) as WireMap;
    expect(target.get(28)).toBe(0);
    expect(target.get(29)).toBe(2);
    expect(target.get(41)).toBe(false);

    expect(setController(sections, 1, 0, 1, 5, 18, { cc: 42 })).toBe(true);
    const midiInner = (table[18] as WireMap[])[0]?.get(1) as WireMap;
    expect([midiInner.get(1), midiInner.get(7)]).toEqual([42, 42]);
    expect(setController(sections, 1, 0, 1, 5, 18, { min: 7, max: 12 })).toBe(true);
    expect([midiInner.get(1), midiInner.get(7)]).toEqual([42, 42]);
    expect([midiInner.get(2), midiInner.get(3)]).toEqual([7, 12]);
    expect(setController(sections, 1, 0, 1, 5, 19)).toBe(true);
    expect(table[18]).toBeNull();
    const snapshotInner = (table[19] as WireMap[])[0]?.get(1) as WireMap;
    expect([snapshotInner.get(0), snapshotInner.get(1), snapshotInner.get(7)]).toEqual([19, 4, 0]);

    expect(setController(sections, 0, 3, 2, 4, 0)).toBe(true);
    expect(parse(sections)).toHaveLength(1);
  });

  it("rejects invalid writes without changing the sections", () => {
    const sections = assignmentSections([6, [param(0, 6, 1, 0)]]);
    expect(setController(sections, 2, 0, 0, 1, 6)).toBe(false);
    expect(setController(sections, 0, 20, 0, 1, 6)).toBe(false);
    expect(setController(sections, 0, 0, 0, 1, 20)).toBe(false);
    expect(setController(sections, 0, 1, 0, 1, 18, { min: "low" })).toBe(false);
    expect(setController(sections, 0, 1, 0, 1, 18, { cc: 128 })).toBe(false);
    expect(setController(sections, 0, 1, 2, 2, 6)).toBe(false);
    expect(parse(sections)).toHaveLength(1);
  });

  it("mirrors footswitch bypasses in section 3", () => {
    const sections = assignmentSections([6, [param(0, 6, 4, 1)]], [7, [bypass(0, 7, 1)]]);
    const switches = (sections.get(3) as WireMap).get(8) as (WireMap[] | null)[];
    switches[6] = [
      map([
        [10, 5],
        [
          11,
          map([
            [8, 9],
            [99, "keep"],
          ]),
        ],
      ]),
    ];
    expect(setBypassFootswitch(sections, 2, 1)).toBe(true);
    const table = sections.get(4) as unknown[];
    const entries = table[6] as WireMap[];
    expect(entries).toHaveLength(2);
    const inner = entries[1]?.get(1) as WireMap;
    expect([inner.get(0), inner.get(1), inner.get(4), inner.get(5), inner.get(9)]).toEqual([6, 0, 2, 2, 5]);
    expect(switches[6]?.some((item) => item.get(11) instanceof Map)).toBe(true);
    expect(parse(sections).filter((item) => item.kind === "bypass")).toHaveLength(2);
    expect(setBypassFootswitch(sections, 2, 1, false)).toBe(true);
    expect((table[6] as WireMap[]).every((item) => (item.get(1) as WireMap).get(9) !== 5)).toBe(true);
  });

  it("moves MIDI bypasses and removes them with source 0", () => {
    const sections: WireMap = new Map();
    expect(assignBypass(sections, 9, 18, true, 77)).toBe(true);
    const table = sections.get(4) as unknown[];
    const midi = (table[18] as WireMap[])[0]?.get(1) as WireMap;
    expect([midi.get(1), midi.get(7), midi.get(9)]).toEqual([77, 77, 5]);
    expect(assignBypass(sections, 9, 18, true)).toBe(true);
    expect(((table[18] as WireMap[])[0]?.get(1) as WireMap).get(1)).toBe(77);
    expect(assignBypass(sections, 9, 6)).toBe(true);
    expect(table[18]).toBeNull();
    expect(assignBypass(sections, 9, 0, true)).toBe(true);
    expect(parse(sections)).toEqual([]);
    expect(assignBypass(sections, 9, 18, true, 128)).toBe(false);
  });
});
