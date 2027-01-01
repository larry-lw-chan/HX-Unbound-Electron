// Story 4 integration: a capture removal and an IR-slot clear are refused while a stored preset uses
// the number, slot or hash, and the affected preset names are reported. An empty scan allows the
// change and a loaded-preset use still refuses through the existing known-use rule.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const { CaptureStoreService } = require("../build/main/services/floor/CaptureStoreService");
const { FloorPresetIndex } = require("../build/main/services/floor/FloorPresetIndex");
const { PresetUsageScan } = require("../build/main/services/floor/PresetUsageScan");
const { PresetDependencyGuard } = require("../build/main/services/floor/PresetDependencyGuard");

/** Builds a stored preset tone with one capture or IR reference. */
function toneDoc(kind, number, hash) {
  if (kind === "capture")
    return JSON.stringify({ data: { tone: { dsp0: { block0: { "@model": "HD2_AmpNAMLite", Model: number } } } } });
  return JSON.stringify({
    data: {
      tone: {
        dsp1: { block0: { "@model": "HD2_ImpulseResponse1024", Index: number } },
        ...(hash ? { irUuidTable: { [String(number)]: hash } } : {}),
      },
    },
  });
}

/** A stored-place Floor port over a plain map of preset texts. */
function createPort(texts) {
  const places = [...texts.entries()].map(([number, entry]) => ({
    setlist: 0,
    number,
    name: entry.name,
    state: "valid",
    fingerprint: {
      length: Buffer.byteLength(entry.text),
      saveCount: 1,
      contentSum: createHash("sha1").update(entry.text).digest("hex"),
    },
  }));
  return {
    async setlistNames() {
      return ["Setlist 1"];
    },
    async list(setlist) {
      return setlist === 0 ? places : [];
    },
    async readContent(place) {
      const entry = texts.get(place.number);
      return entry ? Buffer.from(entry.text, "utf8") : null;
    },
  };
}

/** Builds a guarded capture store service over the given preset texts. */
function guardedService(texts) {
  const scan = new PresetUsageScan(createPort(texts), new FloorPresetIndex());
  const guard = new PresetDependencyGuard(scan);
  return { guard, service: new CaptureStoreService(undefined, guard) };
}

test("a stored preset using the capture number refuses removal and is named", async () => {
  const texts = new Map([
    [1, { name: "Never Opened", text: toneDoc("capture", 5) }],
    [2, { name: "Another", text: toneDoc("capture", 7) }],
  ]);
  const { service } = guardedService(texts);

  const decision = await service.checkRemoval({ number: 5, storage: "store" }, []);
  assert.equal(decision.allowed, false);
  assert.deepEqual(decision.users, ["Never Opened"]);
  assert.match(decision.reason, /Never Opened/);

  const free = await service.checkRemoval({ number: 6, storage: "store" }, []);
  assert.equal(free.allowed, true);
});

test("an IR slot and its hash refuse clearing and name every stored user", async () => {
  const texts = new Map([
    [1, { name: "IR Preset", text: toneDoc("ir", 12, "hash12") }],
    [2, { name: "Moved IR", text: toneDoc("ir", 30, "hash12") }],
  ]);
  const { guard, service } = guardedService(texts);

  const bySlot = await service.checkRemoval({ number: 12, storage: "ir-slot" }, []);
  assert.equal(bySlot.allowed, false);
  assert.deepEqual(bySlot.users, ["IR Preset"]);

  const byHash = await guard.ir(44, "hash12");
  assert.equal(byHash.allowed, false);
  assert.deepEqual(byHash.users.sort(), ["IR Preset", "Moved IR"]);
});

test("a loaded-preset use still refuses when the stored scan found no user", async () => {
  const { service } = guardedService(new Map());
  const known = [{ presetName: "Loaded", loaded: true, storage: "store", numbers: [4] }];

  const loaded = await service.checkRemoval({ number: 4, storage: "store" }, known);
  assert.equal(loaded.allowed, false);
  assert.deepEqual(loaded.users, ["Loaded"]);
  const free = await service.checkRemoval({ number: 4, storage: "store" }, []);
  assert.equal(free.allowed, true);
});

test("a whole-library report passed directly to canRemove names its users", () => {
  const service = new CaptureStoreService();
  const report = { captureNumber: 5, users: ["Never Opened"], blocked: [], complete: true };
  const decision = service.canRemove({ number: 5, storage: "store" }, [], report);
  assert.equal(decision.allowed, false);
  assert.deepEqual(decision.users, ["Never Opened"]);
});
