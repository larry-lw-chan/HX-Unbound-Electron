import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { FloorJobJournal } from "../../src/main/services/floor/FloorJobJournal";
import { FloorPresetIndex } from "../../src/main/services/floor/FloorPresetIndex";
import { ReplacedContentStore } from "../../src/main/services/floor/ReplacedContentStore";
import type { RestoreJournal } from "../../src/shared/types/floorPlaces";
import type { PresetIndexRecord } from "../../src/shared/types/floorPresetScan";

const fingerprint = { length: 10, saveCount: 1, contentSum: "abc" };
const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-"));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("floor parity storage helpers", () => {
  it("writes and reads the restore journal atomically and clears it", async () => {
    const dir = await tempDir();
    const journal = new FloorJobJournal(join(dir, "restore-journal.json"));
    expect(await journal.load()).toBeNull();
    const value: RestoreJournal = {
      id: "job-1",
      safetyBackupHash: "hash",
      parts: ["presets", "irs"],
      plan: [{ unit: "place 1:1", expected: "a", target: "b", state: "planned" }],
      status: "planned",
      progress: { done: 0, of: 1 },
      startedAt: 1,
      updatedAt: 1,
    };
    await journal.save(value);
    expect(await journal.load()).toEqual(value);
    await journal.clear();
    expect(await journal.load()).toBeNull();
  });

  it("keeps replaced content without overwriting an earlier safety copy", async () => {
    const dir = await tempDir();
    const store = new ReplacedContentStore(dir);
    const first = await store.keep("preset", "Lead", new Uint8Array([1]));
    const second = await store.keep("preset", "Lead", new Uint8Array([2]));
    expect(first).not.toBe(second);
    expect((await readdir(join(dir, "replaced presets"))).sort()).toEqual(["Lead (2).hlx", "Lead.hlx"]);
  });

  it("uses a cached preset scan record only while its fingerprint matches and it was not written", () => {
    const index = new FloorPresetIndex();
    const record: PresetIndexRecord = {
      setlist: 1,
      number: 1,
      fingerprint,
      readAt: 1,
      captureNumbers: [4],
      irSlotNumbers: [],
      irHashes: [],
      damage: "none",
    };
    index.set(record);
    expect(index.get({ setlist: 1, number: 1 }, fingerprint)).toEqual(record);
    expect(index.get({ setlist: 1, number: 1 }, { ...fingerprint, saveCount: 2 })).toBeUndefined();
    index.noteWritten({ setlist: 1, number: 1 });
    expect(index.get({ setlist: 1, number: 1 }, fingerprint)).toBeUndefined();
  });
});
