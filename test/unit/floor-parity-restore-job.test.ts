import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { planRestore } from "../../src/domain/backend/floorplaces/restorePlan";
import { FloorJobJournal } from "../../src/main/services/floor/FloorJobJournal";
import { FloorJobService } from "../../src/main/services/floor/FloorJobService";
import { runRestoreJob } from "../../src/main/services/floor/RestoreJob";
import type { FloorBackup } from "../../src/shared/types/floorFiles";

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-restore-job-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const backup: FloorBackup = {
  format: "hxb",
  version: 1,
  setlists: [
    {
      index: 0,
      name: "Setlist 1",
      presets: [
        {
          setlist: 0,
          number: 0,
          name: "Lead",
          contentRef: "lead.hlx",
          fingerprint: { length: 3000, saveCount: 1, contentSum: "aaa" },
        },
        {
          setlist: 0,
          number: 1,
          name: "Rhythm",
          contentRef: "rhythm.hlx",
          fingerprint: { length: 3000, saveCount: 1, contentSum: "bbb" },
        },
      ],
    },
  ],
  irs: [],
  settings: [],
  favourites: [],
  userDefaults: [],
  damaged: [],
  identity: "abc",
};

describe("restore execution", () => {
  it("applies write units, saves the journal and verifies the result", async () => {
    const dir = await tempDir();
    const journal = new FloorJobJournal(join(dir, "restore-journal.json"));
    const plan = planRestore(
      backup,
      { presets: [{ setlist: 0, number: 0, fingerprint: "old" }], irs: [], settings: [], favouriteNames: [] },
      ["presets"],
    );
    const applied: string[] = [];
    const view = await runRestoreJob({
      jobs: new FloorJobService(),
      journal,
      plan,
      safetyBackupHash: "safety",
      port: {
        apply: async (unit) => {
          applied.push(unit.name);
          return { state: "confirmed" };
        },
        verify: async () => true,
      },
      now: () => 5,
    });
    expect(view.status).toBe("done");
    expect(applied.sort()).toEqual(["Lead", "Rhythm"]);
    const saved = await journal.load();
    expect(saved?.status).toBe("complete");
    expect(saved?.plan.every((entry) => entry.state === "confirmed")).toBe(true);
  });

  it("stops on a failed unit and resumes without re-writing confirmed units", async () => {
    const dir = await tempDir();
    const journal = new FloorJobJournal(join(dir, "restore-journal.json"));
    const plan = planRestore(backup, { presets: [], irs: [], settings: [], favouriteNames: [] }, ["presets"]);
    let calls = 0;
    const first = await runRestoreJob({
      jobs: new FloorJobService(),
      journal,
      plan,
      safetyBackupHash: "safety",
      port: { apply: async () => (++calls === 1 ? { state: "confirmed" } : { state: "failed", reason: "changed" }) },
      now: () => 5,
    });
    expect(first.status).toBe("stopped");
    let refreshed = 0;
    const second = await runRestoreJob({
      jobs: new FloorJobService(),
      journal,
      plan,
      safetyBackupHash: "safety",
      port: {
        apply: async () => ({ state: "confirmed" }),
        refresh: async () => {
          refreshed += 1;
        },
      },
      now: () => 6,
    });
    expect(second.status).toBe("done");
    expect(calls).toBe(2);
    expect(refreshed).toBe(1);
  });

  it("starts a fresh plan when a completed journal has the same safety backup", async () => {
    const dir = await tempDir();
    const journal = new FloorJobJournal(join(dir, "restore-journal.json"));
    const first = planRestore(
      backup,
      {
        presets: [
          { setlist: 0, number: 0, fingerprint: "old" },
          { setlist: 0, number: 1, fingerprint: "bbb" },
        ],
        irs: [],
        settings: [],
        favouriteNames: [],
      },
      ["presets"],
    );
    const applied: string[] = [];
    const port = {
      apply: async (unit: { name: string }) => {
        applied.push(unit.name);
        return { state: "confirmed" as const };
      },
    };
    const firstRun = await runRestoreJob({
      jobs: new FloorJobService(),
      journal,
      plan: first,
      safetyBackupHash: "same",
      port,
    });
    expect(firstRun.status).toBe("done");
    const second = planRestore(
      backup,
      {
        presets: [
          { setlist: 0, number: 0, fingerprint: "aaa" },
          { setlist: 0, number: 1, fingerprint: "old" },
        ],
        irs: [],
        settings: [],
        favouriteNames: [],
      },
      ["presets"],
    );
    const secondRun = await runRestoreJob({
      jobs: new FloorJobService(),
      journal,
      plan: second,
      safetyBackupHash: "same",
      port,
    });
    expect(secondRun.status).toBe("done");
    expect(applied).toEqual(["Lead", "Rhythm"]);
  });
});
