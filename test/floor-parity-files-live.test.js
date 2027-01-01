// Story 6 integration: export/import round trip through the built preset file service, the seen
// guard, the loaded-setlist or all-setlists question, setlist names, empty places left alone and one
// Floor job at a time.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { PresetFileService } = require("../build/main/services/floor/PresetFileService");
const { FloorJobService } = require("../build/main/services/floor/FloorJobService");
const { createNativeContainerAdapter } = require("../build/main/services/NativeContainerAdapter");

const FLOOR = 0x210001;

/** An in-memory Floor with two setlists, a loaded preset and its edit buffer. */
function createFilePort() {
  const places = new Map();
  const names = ["Set One", "Set Two"];
  const edits = new Map(); // setlist -> {name}
  const loaded = { setlist: 0, number: 3, name: "Loaded" };
  const state = {
    loaded,
    buffer: JSON.stringify({ global: { "@tempo": 130 }, dsp0: { block0: { "@model": "HD2_AmpTest" } } }),
    written: [],
  };
  const key = (place) => `${place.setlist}:${place.number}`;
  const toneOf = (blob) => JSON.parse(Buffer.from(blob).toString("utf8"));
  const port = {
    async setlistNames() {
      return names.map((name, index) => edits.get(index) ?? name);
    },
    async readPlace(place) {
      const found = places.get(key(place));
      if (!found) return { state: "empty", name: "" };
      return { state: found.damaged ? "damaged" : "valid", name: found.name };
    },
    async readPreset(place) {
      const found = places.get(key(place));
      return found && !found.damaged ? found.blob : null;
    },
    async writePlace(place, name, blob) {
      places.set(key(place), { name, blob });
      state.written.push(`${key(place)}:${name}`);
      return true;
    },
    async renameSetlist(index, name) {
      edits.set(index, name);
      return true;
    },
    loaded() {
      return state.loaded;
    },
    editBuffer() {
      return Buffer.from(state.buffer);
    },
    toneOf(blob) {
      return toneOf(blob);
    },
    async blobOf(preset) {
      return Buffer.from(JSON.stringify(preset.tone));
    },
  };
  return { port, places, names, state, key };
}

function makeService(setup, options = {}) {
  const { port, state } = setup;
  const jobs = new FloorJobService();
  const service = new PresetFileService({ port, containers: createNativeContainerAdapter(), jobs });
  return { service, jobs, state };
}

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "hx-files-live-"));
}

/** The report one request answered with. */
function reportOf(messages) {
  const found = messages.find((message) => message && message.type === "fileReport");
  assert.ok(found, "a fileReport message");
  return found.report;
}

/** Stores one valid preset at a place. */
function put(setup, setlist, number, name, tone = { global: { "@tempo": 120 } }) {
  setup.places.set(setup.key({ setlist, number }), {
    name,
    blob: Buffer.from(JSON.stringify(tone)),
  });
}

test("exports the loaded preset with its unsaved edits and imports it into an empty place", async () => {
  const setup = createFilePort();
  const { service, state } = makeService(setup);
  const dir = await tempDir();
  const file = path.join(dir, "loaded.hlx");
  const exported = reportOf(
    await service.handle({ what: "exportPreset", paths: [file], seen: { setlist: 0, number: 3 } }),
  );
  assert.match(exported.text, /Exported to loaded\.hlx/);
  const document = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(document.schema, "L6Preset");
  assert.equal(document.data.meta.name, "Loaded");
  assert.equal(document.data.tone.global["@tempo"], 130, "the unsaved edit buffer went out, not the stored state");
  assert.equal(document.data.tone.dsp0.block0["@model"], "HD2_AmpTest");
  put(setup, 0, 0, "Taken");
  state.loaded = { setlist: 0, number: 0, name: "Taken" };
  const imported = reportOf(await service.handle({ what: "importPresets", paths: [file] }));
  assert.match(imported.text, /1 presets imported/);
  assert.equal(state.written.at(-1), "0:1:Loaded");
  assert.equal(setup.places.get("0:1").name, "Loaded");
});

test("refuses a seen guard that no longer names the loaded preset", async () => {
  const setup = createFilePort();
  const { service } = makeService(setup);
  const dir = await tempDir();
  const file = path.join(dir, "x.hlx");
  const report = reportOf(
    await service.handle({ what: "exportPreset", paths: [file], seen: { setlist: 0, number: 2 } }),
  );
  assert.match(report.text, /Another preset or setlist is loaded/);
  await assert.rejects(fs.access(file));
  const seenSetlist = reportOf(
    await service.handle({ what: "exportSetlist", paths: [file], seen: { setlist: 1, number: 3 } }),
  );
  assert.match(seenSetlist.text, /Another setlist is loaded/);
});

test("exports a setlist with empty places empty and a bundle with setlist names, then imports both", async () => {
  const setup = createFilePort();
  const { service } = makeService(setup);
  put(setup, 0, 0, "Lead", { global: { "@tempo": 100 } });
  put(setup, 0, 5, "Echo", { global: { "@tempo": 90 } });
  put(setup, 1, 2, "Second");
  const dir = await tempDir();
  const setlistFile = path.join(dir, "set.hls");
  const exported = reportOf(
    await service.handle({ what: "exportSetlist", paths: [setlistFile], seen: { setlist: 0 } }),
  );
  assert.match(exported.text, /2 presets/);
  const bundleFile = path.join(dir, "bundle.hlb");
  const bundled = reportOf(await service.handle({ what: "exportBundle", paths: [bundleFile] }));
  assert.match(bundled.text, /3 presets exported/);

  const other = createFilePort();
  put(other, 0, 0, "Mine");
  const second = makeService(other);
  const asked = reportOf(await second.service.handle({ what: "importBundle", paths: [bundleFile] }));
  assert.match(asked.text, /loaded setlist/);
  const imported = reportOf(
    await second.service.handle({ what: "importBundle", paths: [bundleFile], scope: "all", names: true }),
  );
  assert.match(imported.text, /3 presets imported/);
  assert.equal(other.places.get("1:2").name, "Second");
  assert.equal(other.places.get("0:0").name, "Lead", "a file preset replaces the same place");
});

test("an .hls import keeps places the file leaves empty and can take the file's name", async () => {
  const setup = createFilePort();
  put(setup, 0, 0, "Lead");
  const dir = await tempDir();
  const file = path.join(dir, "set.hls");
  await makeService(setup).service.handle({ what: "exportSetlist", paths: [file], seen: { setlist: 0 } });
  const other = createFilePort();
  put(other, 0, 1, "Mine");
  put(other, 0, 4, "Still Mine");
  const { service } = makeService(other);
  const report = reportOf(await service.handle({ what: "importSetlist", paths: [file], names: true }));
  assert.match(report.text, /1 presets imported/);
  assert.equal(other.places.get("0:0").name, "Lead");
  assert.equal(other.places.get("0:1").name, "Mine", "a place the file leaves empty stays as it is");
  assert.equal(other.places.get("0:4").name, "Still Mine");
  assert.equal(
    await service
      .handle({ what: "exportSetlist" })
      .then(reportOf)
      .then((r) => r.text),
    "Choose a file to export to.",
  );
});

test("refuses a POD Go file and says why, without writing anything", async () => {
  const setup = createFilePort();
  const { service, state } = makeService(setup);
  const dir = await tempDir();
  const file = path.join(dir, "pod.pgp");
  await fs.writeFile(file, "<pgp/>");
  const report = reportOf(await service.handle({ what: "importPresets", paths: [file] }));
  assert.match(report.text, /POD Go/);
  assert.equal(state.written.length, 0);
});

test("one file job at a time: a second request is refused while the first runs", async () => {
  const setup = createFilePort();
  for (let number = 0; number < 128; number += 1) put(setup, 0, number, `P${number}`);
  const { service } = makeService(setup);
  const dir = await tempDir();
  const first = service.handle({ what: "exportSetlist", paths: [path.join(dir, "one.hls")] });
  const second = reportOf(await service.handle({ what: "exportPreset", paths: [path.join(dir, "two.hlx")] }));
  assert.match(second.text, /Another Floor job is still running/);
  await first;
});

test("an explicit to target replaces the places named, even where a preset is stored", async () => {
  const setup = createFilePort();
  const { service } = makeService(setup);
  const dir = await tempDir();
  const file = path.join(dir, "lead.hlx");
  put(setup, 0, 0, "Lead", { global: { "@tempo": 111 } });
  await service.handle({ what: "exportSetlist", paths: [file + ".hls"], seen: { setlist: 0 } });
  await service.handle({ what: "exportPreset", paths: [file] });
  put(setup, 0, 6, "Replaced");
  const report = reportOf(
    await service.handle({ what: "importPresets", paths: [file], to: { setlist: 0, number: 6 } }),
  );
  assert.match(report.text, /1 presets imported/);
  assert.equal(setup.places.get("0:6").name, "Loaded");
});
