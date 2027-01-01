// Verifies the foundational whole-Floor job service: one job at a time, progress, orderly stop and outcome.

const assert = require("node:assert/strict");
const test = require("node:test");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const { FloorJobService } = require("../build/main/services/floor/FloorJobService");
const { FloorJobJournal } = require("../build/main/services/floor/FloorJobJournal");

test("a second job is refused while one is running and a stop ends it between units", async () => {
  const messages = [];
  const service = new FloorJobService((message) => messages.push(message));
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const first = service.run("restore", 2, async (run) => {
    run.progress(1, 2, "one");
    await gate;
    if (run.cancelled()) return { status: "stopped", outcome: "Stopped after 1 of 2.", resumable: true };
    return { status: "done", outcome: "Done." };
  });
  await assert.rejects(
    service.run("backup", 1, async () => ({ status: "done" })),
    /still running/i,
  );
  assert.equal(service.current()?.status, "running");
  assert.equal(service.stop(), true);
  release();
  const finished = await first;
  assert.equal(finished.status, "stopped");
  assert.equal(finished.done, 1);
  assert.equal(finished.resumable, true);
  assert.equal(finished.outcome, "Stopped after 1 of 2.");
  assert.equal(service.current(), null);
  assert.ok(messages.some((message) => message.type === "job" && message.job.status === "stopping"));
});

test("a restore journal survives a crash and is cleared after completion", async () => {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-job-"));
  try {
    const journal = new FloorJobJournal(join(dir, "restore-journal.json"));
    const value = {
      id: "job-1",
      safetyBackupHash: "backup-hash",
      parts: ["presets"],
      plan: [{ unit: "place 1:1", expected: "a", target: "b", state: "planned" }],
      status: "running",
      progress: { done: 0, of: 1 },
      startedAt: 1,
      updatedAt: 1,
    };
    await journal.save(value);
    assert.deepEqual(await journal.load(), value);
    await journal.clear();
    assert.equal(await journal.load(), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a long job publishes progress for every unit as it happens, not only at the end", async () => {
  const messages = [];
  const service = new FloorJobService((message) => messages.push(message));
  const seen = [];
  await service.run("backup", 5, async (run) => {
    for (let i = 1; i <= 5; i += 1) {
      run.progress(i, 5, `unit ${i}`);
      const last = messages.filter((message) => message.type === "job").at(-1);
      seen.push(last.job.done);
    }
    return { status: "done", outcome: "Done." };
  });
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
});
