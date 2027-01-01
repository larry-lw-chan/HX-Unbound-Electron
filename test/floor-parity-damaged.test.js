// Story 1 integration: a damaged place is replaced from a good backup, a damaged backup entry is left
// alone and named by its kind, and damaged bytes are never written onto the Floor.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { createFloor, createHost } = require("./fixtures/floor-parity/hostHarness.cjs");

test("a damaged place is restored from a good backup while a damaged backup entry stays out", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-damaged-"));
  try {
    const floor = createFloor({
      setlistNames: [[0, "Setlist 1"]],
      presets: [
        { setlist: 0, number: 0, name: "Good", content: "good-tone" },
        { setlist: 0, number: 1, name: "Healthy", content: "healthy-tone" },
      ],
      damaged: [{ setlist: 0, number: 2, name: "Broken" }],
    });
    const destination = path.join(dir, "backup.hxb");
    const host = createHost(floor, { dataFolder: path.join(dir, "data") });
    host.setPaths({ save: destination, open: destination });
    await host.service.create();

    // The Floor's good place is damaged after the backup was taken.
    floor.damagePlace({ setlist: 0, number: 0 }, "Good broken");
    const damagedBefore = floor.place({ setlist: 0, number: 2 });

    const applied = [];
    const realApply = floor.apply.bind(floor);
    floor.apply = async (unit) => {
      applied.push(unit);
      return realApply(unit);
    };

    const restored = await host.service.restore();
    assert.equal(restored[0].type, "notice");
    // The damaged place was written from the backup.
    const repaired = floor.place({ setlist: 0, number: 0 });
    assert.equal(repaired.state, "valid");
    assert.equal(repaired.name, "Good");
    assert.ok(applied.some((unit) => unit.kind === "preset" && unit.number === 0));
    // A damaged backup entry is a skipped unit and is never applied.
    assert.ok(!applied.some((unit) => unit.kind === "preset" && unit.number === 2));
    // The damaged place still holds its damaged bytes and name.
    const damagedAfter = floor.place({ setlist: 0, number: 2 });
    assert.equal(damagedAfter.state, "damaged");
    assert.equal(damagedAfter.name, "Broken");
    assert.deepEqual(damagedAfter.fingerprint, damagedBefore.fingerprint);
    // Healthy place untouched.
    assert.equal(floor.place({ setlist: 0, number: 1 }).name, "Healthy");

    // Extract still writes the damaged entry as data with its bytes.
    const folder = path.join(dir, "extract");
    host.setPaths({ extract: folder });
    const extracted = await host.service.extract();
    assert.match(extracted[0].text, /Extracted/);
    const damagedFile = path.join(folder, "damaged", "0-2-Broken.txt");
    assert.equal(await fs.readFile(damagedFile, "utf8"), Buffer.from("\0damaged").toString("hex"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
