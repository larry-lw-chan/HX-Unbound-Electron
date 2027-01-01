import { describe, expect, it } from "vitest";

import { emptySnapshot, reduceServerSnapshot } from "../../src/renderer/workbench/services/ServerSnapshotStore";

describe("whole-Floor job snapshot", () => {
  it("stores a job message in the server snapshot and clears it with null", () => {
    const job = {
      id: "job-1",
      kind: "restore" as const,
      status: "running" as const,
      done: 1,
      of: 3,
      label: "place 1:1",
      resumable: true,
    };
    const withJob = reduceServerSnapshot(emptySnapshot(true), { type: "job", job });
    expect(withJob.job).toEqual(job);
    const cleared = reduceServerSnapshot(withJob, { type: "job", job: null });
    expect(cleared.job).toBeNull();
  });
});
