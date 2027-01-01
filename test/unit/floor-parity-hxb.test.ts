import { describe, expect, it } from "vitest";

import { backupIdentity } from "../../src/domain/backend/floorplaces/backupPlan";
import { decodeHxb, encodeHxb } from "../../src/domain/backend/floorfiles/hxbBackup";
import { decodeHxbContainer } from "../../src/domain/backend/floorfiles/hxb";
import type { FloorBackup } from "../../src/shared/types/floorFiles";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function hlx(name: string, tone: Record<string, unknown>): Uint8Array {
  return encoder.encode(JSON.stringify({ schema: "L6Preset", data: { meta: { name, device_id: 0x210001 }, tone } }));
}

function sample(): { backup: FloorBackup; contents: Map<string, Uint8Array> } {
  const contents = new Map<string, Uint8Array>([
    ["presets/0/0.hlx", hlx("Eight Miles", { dsp0: { block0: { "@model": "HD2_AmpNAMLite", gain: 0.5 } }, dsp1: {} })],
    ["presets/0/3.hlx", hlx("Clean", { dsp0: {} })],
    ["irs/5.wav", Uint8Array.from([82, 73, 70, 70, 0, 1, 2, 3])],
  ]);
  const withoutIdentity = {
    format: "hxb" as const,
    version: 1,
    setlists: [
      {
        index: 0,
        name: "Setlist 1",
        presets: [
          {
            setlist: 0,
            number: 0,
            name: "Eight Miles",
            contentRef: "presets/0/0.hlx",
            fingerprint: { length: 4096, saveCount: 3, contentSum: "aabbcc" },
          },
          { setlist: 0, number: 3, name: "Clean", contentRef: "presets/0/3.hlx" },
        ],
      },
      { index: 1, name: "Setlist 2", presets: [] },
    ],
    irs: [{ slot: 5, name: "Big Room", hash: "f00d", contentRef: "irs/5.wav" }],
    settings: [
      { identifier: "3", name: "Guitar In Pad", kind: "boolean" as const, value: true },
      { identifier: "12", name: "Tempo", kind: "number" as const, value: 120, range: { min: 40, max: 240 } },
    ],
    favourites: [
      {
        number: 1,
        name: "My Amp",
        category: "amp",
        symbol: "HD2_AmpNAMLite",
        form: "mono",
        block: { slot0: { "@model": "HD2_AmpNAMLite", gain: 0.4 } },
        floor: { number: 2 },
      },
    ],
    userDefaults: [
      {
        key: { primaryModel: "HD2_AmpNAMLite", composite: false, fxType: 1 },
        values: { gain: 0.5, bass: 3 },
      },
    ],
    damaged: [{ setlist: 1, number: 2, name: "Broken", bytesHex: "00ff" }],
  };
  return { backup: { ...withoutIdentity, identity: backupIdentity(withoutIdentity) }, contents };
}

describe("HXB backup content codec", () => {
  it("round-trips presets, IRs, settings, favourites, setlist names, damaged meta and defaults", async () => {
    const { backup, contents } = sample();
    const bytes = await encodeHxb(backup, (ref) => contents.get(ref) ?? null, 1_786_308_507);
    const decoded = await decodeHxb(bytes);
    expect(decoded.backup.format).toBe("hxb");
    expect(decoded.backup.version).toBe(1);
    expect(decoded.backup.identity).toBe(backup.identity);
    expect(decoded.backup.setlists.map((setlist) => [setlist.index, setlist.name])).toEqual([
      [0, "Setlist 1"],
      [1, "Setlist 2"],
    ]);
    expect(decoded.backup.settings).toEqual(backup.settings);
    expect(decoded.backup.userDefaults).toEqual(backup.userDefaults);
    expect(decoded.backup.favourites).toEqual(backup.favourites);
    expect(decoded.backup.damaged).toEqual(backup.damaged);
    const [first, second] = decoded.backup.setlists;
    expect(first?.presets.map((preset) => [preset.number, preset.name])).toEqual([
      [0, "Eight Miles"],
      [3, "Clean"],
    ]);
    expect(first?.presets[0]?.fingerprint).toEqual(backup.setlists[0]?.presets[0]?.fingerprint);
    expect(second?.presets).toEqual([]);
    expect(decoded.backup.irs).toMatchObject([{ slot: 5, name: "Big Room", hash: "f00d" }]);
    for (const content of decoded.contents) {
      const source = content.ref.startsWith("hxb:ir:") ? contents.get("irs/5.wav") : undefined;
      if (source) expect(content.bytes).toEqual(source);
    }
    expect(decoded.contents.length).toBe(3);
  });

  it("carries the HX Edit shape inside the AF6L blocks", async () => {
    const { backup, contents } = sample();
    const bytes = await encodeHxb(backup, (ref) => contents.get(ref) ?? null, 1_786_308_507);
    const { parts } = await decodeHxbContainer(bytes);
    expect(parts.map((part) => part.tag)).toEqual(["IDXH", "GLOB", "MNLS", "00LS", "10LS", "FAVS", "IRMD", "I005"]);
    const first = parts.find((part) => part.tag === "00LS");
    const document = JSON.parse(decoder.decode(first?.data)) as {
      schema: string;
      data: { presets: { meta?: { name?: string }; tone?: Record<string, unknown> }[] };
    };
    expect(document.schema).toBe("L6Setlist");
    expect(document.data.presets).toHaveLength(128);
    expect(document.data.presets[0]?.meta?.name).toBe("Eight Miles");
    expect(document.data.presets[0]?.tone).toEqual({
      dsp0: { block0: { "@model": "HD2_AmpNAMLite", gain: 0.5 } },
      dsp1: {},
    });
    expect(document.data.presets[1]?.meta).toBeUndefined();
    const glob = parts.find((part) => part.tag === "GLOB");
    expect(JSON.parse(decoder.decode(glob?.data)).meta.hxu_settings).toHaveLength(2);
    const mnls = parts.find((part) => part.tag === "MNLS");
    expect(JSON.parse(decoder.decode(mnls?.data))).toEqual(["Setlist 1", "Setlist 2"]);
    const damaged = parts.find((part) => part.tag === "10LS");
    expect(JSON.parse(decoder.decode(damaged?.data)).data.meta.hxu_damaged).toEqual([
      { number: 2, name: "Broken", bytesHex: "00ff" },
    ]);
  });

  it("reads a foreign HX Edit backup that has no hxu meta", async () => {
    const parts = [
      { tag: "IDXH", data: new Uint8Array(24), plain: true },
      {
        tag: "GLOB",
        data: encoder.encode(JSON.stringify({ schema: "L6GlobalSettings", data: { "1": 2 }, meta: {} })),
      },
      {
        tag: "SL00",
        data: encoder.encode(
          JSON.stringify({
            version: 2,
            schema: "L6Setlist",
            data: {
              meta: { name: "PRESETS" },
              presets: [{ meta: { name: "Foreign" }, device: 0x210001, tone: { dsp0: {} } }, { device: 0x210001 }],
            },
          }),
        ),
      },
    ];
    const bytes = await import("../../src/domain/backend/floorfiles/hxb").then((hxb) =>
      hxb.encodeHxbContainer({ parts }),
    );
    const decoded = await decodeHxb(bytes);
    expect(decoded.backup.setlists).toEqual([
      {
        index: 0,
        name: "PRESETS",
        presets: [{ setlist: 0, number: 0, name: "Foreign", contentRef: "hxb:preset:0:0" }],
      },
    ]);
    expect(decoded.backup.identity).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.parse(decoder.decode(decoded.contents[0]?.bytes)).data).toEqual({
      meta: { name: "Foreign" },
      tone: { dsp0: {} },
    });
  });

  it("refuses a backup whose preset content cannot be read", async () => {
    const { backup } = sample();
    await expect(encodeHxb(backup, () => null)).rejects.toThrow(/Eight Miles/);
  });
});
