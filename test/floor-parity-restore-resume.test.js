// Story 1 integration: an interrupted restore resumes against the same safety backup after the
// backup file moved; confirmed places are not written twice and a place changed meanwhile is named.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { createFloor, createHost } = require("./fixtures/floor-parity/hostHarness.cjs");

test("interrupted restore resumes after reconnect and a moved backup, without double writes", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-resume-"));
  try {
    const floor = createFloor({
      setlistNames: [[0, "Setlist 1"]],
      presets: [
        { setlist: 0, number: 0, name: "A", content: "tone-a" },
        { setlist: 0, number: 1, name: "B", content: "tone-b" },
        { setlist: 0, number: 2, name: "C", content: "tone-c" },
        { setlist: 0, number: 3, name: "D", content: "tone-d" },
      ],
    });
    const destination = path.join(dir, "backup.hxb");
    const host = createHost(floor, { dataFolder: path.join(dir, "data") });
    host.setPaths({ save: destination, open: destination });
    await host.service.create();

    // Mutate before the restore: places 0 and 2 differ from the backup, 1 and 3 do not.
    floor.putPreset({ setlist: 0, number: 0 }, "A changed", "tone-a-changed");
    floor.putPreset({ setlist: 0, number: 2 }, "C changed", "tone-c-changed");

    const realApply = floor.apply.bind(floor);
    const applied = [];
    floor.apply = async (unit) => {
      applied.push(unit.number);
      if (unit.number === 2) return { state: "failed", reason: "the connection dropped" };
      return realApply(unit);
    };

    const interrupted = await host.service.restore();
    assert.match(interrupted[0].text, /Stopped/);
    assert.deepEqual(applied, [0, 2]);
    assert.equal(floor.place({ setlist: 0, number: 0 }).name, "A");
    assert.equal(floor.place({ setlist: 0, number: 2 }).name, "C changed");

    const journalPath = path.join(dir, "data", "restore-journal.json");
    const journal = JSON.parse(await fs.readFile(journalPath, "utf8"));
    assert.equal(journal.status, "stopped");
    assert.equal(journal.plan[0].state, "confirmed");

    // The player keeps using the Floor: place 2 changes again, and the original backup file is moved.
    floor.putPreset({ setlist: 0, number: 2 }, "Player edit", "player-edited-tone");
    const moved = path.join(dir, "moved", "backup-moved.hxb");
    await fs.mkdir(path.dirname(moved), { recursive: true });
    await fs.rename(destination, moved);

    applied.length = 0;
    const resumed = await host.service.restoreContinue();
    assert.equal(resumed[0].type, "notice");
    assert.match(resumed[0].text, /not restored: C/);
    // The confirmed place was not written twice.
    assert.deepEqual(applied, [2]);
    assert.equal(floor.place({ setlist: 0, number: 0 }).name, "A");
    // The changed place was left alone and named in the outcome.
    assert.equal(floor.place({ setlist: 0, number: 2 }).name, "Player edit");
    assert.equal(floor.place({ setlist: 0, number: 1 }).name, "B");
    assert.equal(floor.place({ setlist: 0, number: 3 }).name, "D");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
