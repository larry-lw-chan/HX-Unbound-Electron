// Story 4 integration: the whole-library dependency scan blocks a removal on an unreadable preset,
// counts a damaged preset as no capture user but a possible IR user, and never clears on an incomplete
// or cancelled scan. A cache record is trusted only on a matching Floor fingerprint.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const { FloorPresetIndex } = require("../build/main/services/floor/FloorPresetIndex");
const { PresetUsageScan } = require("../build/main/services/floor/PresetUsageScan");
const { PresetDependencyGuard } = require("../build/main/services/floor/PresetDependencyGuard");

/** Builds an HX Edit tone document with optional capture and IR references. */
function toneDoc({ capture, irSlot, irHash } = {}) {
  const tone = { dsp0: {} };
  if (capture !== undefined) tone.dsp0.block0 = { "@model": "HD2_AmpNAMLite", Model: capture };
  if (irSlot !== undefined) {
    tone.dsp1 = { block0: { "@model": "HD2_ImpulseResponse1024", Index: irSlot } };
    if (irHash) tone.irUuidTable = { [String(irSlot)]: irHash };
  }
  return JSON.stringify({ schema: "L6Preset", data: { meta: { name: "Fixture" }, tone } });
}

/** A small stored-place Floor: names, listings, content bytes and a fingerprint per place. */
function createFloor() {
  const places = new Map();
  const reads = [];
  const keyOf = (place) => `${place.setlist}:${place.number}`;
  const port = {
    async setlistNames() {
      return ["Setlist 1"];
    },
    async list(setlist) {
      return [...places.values()]
        .filter((stored) => stored.setlist === setlist)
        .sort((a, b) => a.number - b.number)
        .map((stored) => stored.place);
    },
    async readContent(place) {
      reads.push(keyOf(place));
      const stored = places.get(keyOf(place));
      return stored && stored.bytes ? stored.bytes : null;
    },
  };
  function put(number, name, text, state = "valid") {
    const bytes = text === null ? null : Buffer.from(text, "utf8");
    const digest = text === null ? null : createHash("sha1").update(text).digest("hex");
    places.set(`0:${number}`, {
      setlist: 0,
      number,
      name,
      bytes,
      place: {
        setlist: 0,
        number,
        name,
        state,
        fingerprint: digest === null ? null : { length: text.length, saveCount: 1, contentSum: digest },
      },
    });
  }
  return { port, places, reads, put };
}

test("unreadable presets block while damaged ones count only as possible IR users", async () => {
  const floor = createFloor();
  floor.put(0, "Lead", toneDoc({ capture: 5 }));
  floor.put(1, "Broken", null, "damaged");
  floor.put(2, "Gone", null, "unreadable");
  const guard = new PresetDependencyGuard(new PresetUsageScan(floor.port, new FloorPresetIndex()));

  const capture = await guard.capture(5);
  assert.equal(capture.allowed, false);
  assert.deepEqual(capture.users, ["Lead"]);
  assert.deepEqual(capture.blocked, ["Gone"]);

  const noUsers = await guard.capture(6);
  assert.equal(noUsers.allowed, false, "an unreadable preset blocks even without a named user");
  assert.deepEqual(noUsers.users, []);

  const ir = await guard.ir(3);
  assert.equal(ir.allowed, false);
  assert.deepEqual(ir.users, ["Broken"]);
});

test("an incomplete scan never clears and a cancelled check reports no complete answer", async () => {
  const floor = createFloor();
  floor.put(0, "Lead", toneDoc({ capture: 5 }));
  const guard = new PresetDependencyGuard(new PresetUsageScan(floor.port, new FloorPresetIndex()));

  const cancelled = await guard.ir(3, undefined, { cancelled: () => true });
  assert.equal(cancelled.allowed, false);
  assert.equal(cancelled.blocked.length, 0);
  assert.match(cancelled.reason, /could not all be read/);
});

test("a cached record is trusted only while the Floor confirms the same fingerprint", async () => {
  const floor = createFloor();
  floor.put(0, "Lead", toneDoc({ capture: 5 }));
  floor.put(1, "Rhythm", toneDoc({ capture: 6 }));
  const guard = new PresetDependencyGuard(new PresetUsageScan(floor.port, new FloorPresetIndex()));

  await guard.capture(5);
  assert.equal(floor.reads.length, 2);
  await guard.capture(5);
  assert.equal(floor.reads.length, 2, "a fingerprint-confirmed record is used without reading again");

  floor.put(1, "Rhythm", toneDoc({ capture: 5 }));
  const changed = await guard.capture(5);
  assert.equal(floor.reads.length, 3, "only the changed fingerprint is read again");
  assert.deepEqual(changed.users.sort(), ["Lead", "Rhythm"]);
});

test("an IR hash reference and a store number match the right preset", async () => {
  const floor = createFloor();
  floor.put(0, "IR Lead", toneDoc({ irSlot: 12, irHash: "hash12" }));
  const guard = new PresetDependencyGuard(new PresetUsageScan(floor.port, new FloorPresetIndex()));

  const bySlot = await guard.ir(12);
  assert.equal(bySlot.allowed, false);
  assert.deepEqual(bySlot.users, ["IR Lead"]);
  const byHash = await guard.ir(40, "hash12");
  assert.deepEqual(byHash.users, ["IR Lead"]);
  const allowed = await guard.ir(40, "hash-other");
  assert.equal(allowed.allowed, true);
});
