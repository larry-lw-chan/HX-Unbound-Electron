import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { blockEnabled, blockModel, blockValues, decode, grid } from "../../src/domain/backend/helix/helixBlob";
import { Catalog } from "../../src/domain/backend/helix/hlxModels";
import { symbolEntries } from "../../src/domain/backend/live";
import { buildModelContext } from "../../src/domain/backend/live/liveModels";
import { decodePreset } from "../../src/domain/backend/helix/hlxPreset";
import { toneToPresetBlob } from "../../src/domain/backend/live/liveToneBlob";
import { toneHash } from "../../src/main/services/floor/LiveBackupTone";
import { liveCatalog } from "./fixtures/liveSessionFixture";

function helixSources(): Record<string, string> {
  const directory = resolve("test/unit/fixtures/helix-res");
  return Object.fromEntries(
    readdirSync(directory).map((name) => [name, readFileSync(resolve(directory, name), "utf8")]),
  );
}

function models() {
  const catalog = liveCatalog();
  catalog.models = {
    ...catalog.models,
    HD2_AmpTest: { name: "Test Amp", key: "amp", category: "Amp", bypass: true, params: [] },
    HD2_AmpTestStereo: { name: "Test Amp Stereo", key: "amp", category: "Amp", bypass: true, params: [] },
    HD2_DelayTest: { name: "Test Delay", key: "delay", category: "Delay", bypass: true, params: [] },
    HD2_ReverbTest: { name: "Test Reverb", key: "reverb", category: "Reverb", bypass: true, params: [] },
    HD2_SendTest: { name: "Test Send", key: "sendreturn", category: "Send/Return", bypass: true, params: [] },
    HD2_ThreeNote: { name: "Three Note", key: "pitch", category: "Pitch/Synth", params: [] },
    HD2_CabTest: { name: "Test Cab", key: "cab", category: "Cab", params: [] },
  };
  const symbols = symbolEntries(JSON.parse(readFileSync(resolve("test/unit/fixtures/helix-res/Helix.sym"), "utf8")));
  return buildModelContext(catalog, symbols, {});
}

describe("toneToPresetBlob", () => {
  it("returns a preset blob whose planned blocks carry the tone's models and values", () => {
    const catalog = new Catalog(helixSources());
    const blob = new Uint8Array(readFileSync(resolve("test/fixtures/parity/helix-synthetic.bin")));
    const document = JSON.parse(readFileSync(resolve("test/unit/fixtures/helix-synthetic.hlx"), "utf8")) as {
      data: { meta: { name: string }; tone: Record<string, unknown> };
    };
    delete (document.data.tone.dsp0 as Record<string, unknown>).block2;

    const out = toneToPresetBlob({ name: document.data.meta.name, tone: document.data.tone }, blob, catalog, models());
    const amp = grid(decode(out).sections, 0)[1] as never;
    expect(blockModel(amp)).toBe(0);
    expect(blockValues(amp)).toEqual([0.25, true, 1]);
    expect(blockEnabled(amp)).toBe(true);
    const delay = grid(decode(out).sections, 0)[2] as never;
    expect(blockModel(delay)).toBe(2);
    expect(blockValues(delay)[0]).toBe(250);
    const paired = decodePreset(out, false).slots.find((slot) => slot.pairedId() !== null);
    expect(paired?.pairedId()).toBe(3);
    expect(paired?.pairedValues().slice(0, 2)).toEqual([100, 5000]);
    const snapshots = decodePreset(out, false).snapshots();
    expect(snapshots[0]).toMatchObject({ name: "MAIN", valid: true, named: true });
    const blockSlot = (document.data.tone.dsp0 as Record<string, { "@slot"?: number }>).block1?.["@slot"];
    expect(snapshots[0]?.enabled[blockSlot as number]).toBe(false);
    expect(decodePreset(out, false).tempo()).toBeCloseTo(110.5, 3);
  });

  it("throws when the tone holds content the shared importer cannot place", () => {
    const catalog = new Catalog(helixSources());
    const blob = new Uint8Array(readFileSync(resolve("test/fixtures/parity/helix-synthetic.bin")));
    const document = JSON.parse(readFileSync(resolve("test/fixtures/parity/helix-synthetic.hlx"), "utf8")) as {
      data: { meta: { name: string }; tone: Record<string, unknown> };
    };
    expect(() =>
      toneToPresetBlob({ name: document.data.meta.name, tone: document.data.tone }, blob, catalog, models()),
    ).toThrow(/cannot place/);
  });

  it("takes the split junction model the tone asks for when the template holds another", () => {
    const sources = helixSources();
    const symbols = JSON.parse(sources["Helix.sym"] ?? "[]") as Array<Record<string, unknown>>;
    symbols.push({ symbol: "HD2_AppDSPFlowSplitAB" }, { symbol: "HD2_AppDSPFlowSplitXOver" });
    sources["Helix.sym"] = JSON.stringify(symbols);
    const catalog = new Catalog(sources);
    const blob = new Uint8Array(readFileSync(resolve("test/fixtures/parity/helix-synthetic.bin")));
    const document = JSON.parse(readFileSync(resolve("test/unit/fixtures/helix-synthetic.hlx"), "utf8")) as {
      data: { meta: { name: string }; tone: Record<string, unknown> };
    };
    delete (document.data.tone.dsp0 as Record<string, unknown>).block2;
    const split = (document.data.tone.dsp0 as Record<string, Record<string, unknown>>).split;
    if (!split) throw new Error("the fixture has no split");
    split["@model"] = "HD2_AppDSPFlowSplitAB";

    const out = toneToPresetBlob({ name: document.data.meta.name, tone: document.data.tone }, blob, catalog, models());
    const slot = decodePreset(out, false).slots.find((item) => item.kind === 2);
    expect(slot).toBeDefined();
    expect(decodePreset(out, false).junctionModel(slot!.index)).toBe(
      catalog.resolve("HD2_AppDSPFlowSplitAB", {})!.number,
    );
  });
});

describe("tone backup hashes", () => {
  it("treats float round-off and unnamed placeholders as the same tone", () => {
    expect(toneHash({ x: 0.0999999, block: { Gain: 0.100000001 } })).toBe(
      toneHash({ x: 0.1, block: { Gain: 0.1, "@unnamed": [0] } }),
    );
    expect(toneHash({ x: 0.1 })).not.toBe(toneHash({ x: 0.2 }));
  });
});
