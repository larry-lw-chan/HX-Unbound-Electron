import { describe, expect, it } from "vitest";

import { runBackupJob } from "../../src/main/services/floor/BackupJob";
import { FloorJobService } from "../../src/main/services/floor/FloorJobService";
import type { BackupSource } from "../../src/domain/backend/floorplaces/backupPlan";

const source: BackupSource = {
  setlists: [
    {
      index: 0,
      name: "Setlist 1",
      places: [
        {
          place: {
            setlist: 0,
            number: 0,
            state: "valid",
            name: "Lead",
            fingerprint: { length: 3000, saveCount: 1, contentSum: "abc" },
          },
          contentRef: "lead.hlx",
        },
      ],
    },
  ],
  irs: [],
  settings: [],
  favourites: [],
  userDefaults: [],
  damaged: [],
};

describe("backup job", () => {
  it("loads, saves, verifies and reports what was backed up", async () => {
    const messages: unknown[] = [];
    const jobs = new FloorJobService((message) => messages.push(message));
    let savedName = "";
    const view = await runBackupJob(jobs, {
      load: async (report) => {
        report(1, 2, "preset");
        return source;
      },
      save: async (backup) => {
        savedName = backup.setlists[0]?.name ?? "";
      },
      verify: async () => true,
    });
    expect(view.status).toBe("done");
    expect(view.outcome).toContain("1 preset");
    expect(savedName).toBe("Setlist 1");
    expect(messages.length).toBeGreaterThan(0);
  });

  it("fails honestly when the read-back does not match", async () => {
    const view = await runBackupJob(new FloorJobService(), {
      load: async () => source,
      save: async () => undefined,
      verify: async () => false,
    });
    expect(view.status).toBe("failed");
    expect(view.outcome).toContain("does not match");
  });

  it("fails the job when saving throws", async () => {
    const view = await runBackupJob(new FloorJobService(), {
      load: async () => source,
      save: async () => {
        throw new Error("disk full");
      },
    });
    expect(view.status).toBe("failed");
    expect(view.outcome).toBe("disk full");
  });
});
