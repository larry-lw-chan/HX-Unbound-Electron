// Story 1 integration: create a whole-Floor .hxb with read-back, mutate the Floor, restore every part,
// compare the whole library, and extract without overwriting existing files.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { createFloor, createHost } = require("./fixtures/floor-parity/hostHarness.cjs");

function sampleFloor() {
  return createFloor({
    setlistNames: [
      [0, "Setlist 1"],
      [1, "Setlist 2"],
    ],
    presets: [
      { setlist: 0, number: 0, name: "Eight Miles", content: "eight-miles-tone" },
      { setlist: 0, number: 3, name: "Clean", content: "clean-tone" },
      { setlist: 1, number: 7, name: "Solo", content: "solo-tone" },
    ],
    irs: [[0, { name: "Big Room", bytes: "wav-big-room" }]],
    settings: [
      { identifier: "15", name: "Tempo", kind: "number", value: 120 },
      { identifier: "3", name: "Guitar In Pad", kind: "boolean", value: true },
    ],
    favourites: [{ name: "My Amp", number: 1, category: "amp", block: { slot0: { "@model": "HD2_AmpNAMLite" } } }],
  });
}

test("backup → mutate → restore all parts → compare; extract never overwrites", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-backup-"));
  try {
    const floor = sampleFloor();
    const original = floor.snapshot();
    const destination = path.join(dir, "floor.hxb");
    const extractFolder = path.join(dir, "extracted");
    const host = createHost(floor, { dataFolder: path.join(dir, "data") });
    host.setPaths({ save: destination, open: destination, extract: extractFolder });

    const created = await host.service.create();
    assert.equal(created[0].type, "notice");
    assert.match(created[0].text, /3 presets, 1 IRs, 1 favourites/);
    const bytes = await fs.readFile(destination);
    assert.equal(bytes.subarray(0, 4).toString("utf8"), "AF6L");

    // Mutate every part on the Floor.
    floor.putPreset({ setlist: 0, number: 0 }, "Changed", "different-tone");
    floor.putPreset({ setlist: 0, number: 3 }, "Changed Clean", "different-clean");
    floor.putIr(0, "Small Room", "wav-small-room");
    floor.putSetting({ identifier: "15", name: "Tempo", kind: "number", value: 90 });
    floor.setFavourites([{ name: "Other Amp" }]);
    floor.setSetlist(0, "Renamed Setlist");

    const restored = await host.service.restore();
    assert.match(restored[0].text, /Restored/);
    assert.deepEqual(floor.snapshot(), original);

    const first = await host.service.extract();
    assert.equal(first[0].type, "notice");
    assert.match(first[0].text, /Extracted/);
    const presetFile = path.join(extractFolder, "Setlist 1", "001 Eight Miles.hlx");
    assert.match(await fs.readFile(presetFile, "utf8"), /eight-miles-tone/);
    const before = await fs.readFile(presetFile, "utf8");
    await fs.writeFile(presetFile, "player-edited");
    const second = await host.service.extract();
    assert.match(second[0].text, /kept/);
    assert.equal(await fs.readFile(presetFile, "utf8"), "player-edited");
    assert.ok(before.length > 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("restoring makes the favourite list match the backup after names changed or were added", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-favourites-"));
  try {
    const floor = createFloor({
      setlistNames: [[0, "Setlist 1"]],
      presets: [],
      irs: [],
      settings: [],
      favourites: [
        { name: "Alpha", number: 1, category: "amp" },
        { name: "Beta", number: 2, category: "delay" },
      ],
    });
    const original = floor.snapshot();
    const destination = path.join(dir, "floor.hxb");
    const host = createHost(floor, { dataFolder: path.join(dir, "data") });
    host.setPaths({ save: destination, open: destination, extract: path.join(dir, "extracted") });
    await host.service.create();

    floor.setFavourites([
      { name: "Gamma", number: 1 },
      { name: "Alpha", number: 2 },
    ]);
    await host.service.restore();
    assert.deepEqual(
      floor.snapshot().favourites.map((favourite) => favourite.name),
      original.favourites.map((favourite) => favourite.name),
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
