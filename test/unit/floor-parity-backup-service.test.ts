import { describe, expect, it } from "vitest";

import { BackupService } from "../../src/renderer/workbench/services/BackupService";
import { emptySnapshot, reduceServerSnapshot } from "../../src/renderer/workbench/services/ServerSnapshotStore";
import type { WorkbenchStoreApi } from "../../src/renderer/workbench/store/types";

describe("renderer backup service", () => {
  it("sends the backup actions through the existing ask bridge", () => {
    const calls: unknown[] = [];
    const store = { getState: () => ({ server: emptySnapshot(true) }) } as unknown as WorkbenchStoreApi;
    const service = new BackupService(store, (name, value) => calls.push({ name, value }));
    service.create();
    service.extract();
    service.restore();
    service.stop();
    service.resume();
    expect(calls).toEqual([
      { name: "choose", value: { kind: "backup" } },
      { name: "choose", value: { kind: "extractBackup" } },
      { name: "choose", value: { kind: "restoreBackup" } },
      { name: "backup", value: { what: "filesStop" } },
      { name: "backup", value: { what: "restoreContinue" } },
    ]);
  });

  it("keeps a restore preview in the server snapshot and clears it", () => {
    const restore = {
      path: "/tmp/floor.hxb",
      parts: ["presets"],
      units: [{ kind: "preset", name: "Test", state: "write" }],
    };
    let snapshot = reduceServerSnapshot(emptySnapshot(true), { type: "restorePreview", restore });
    expect(snapshot.restorePreview).toEqual(restore);
    snapshot = reduceServerSnapshot(snapshot, { type: "restorePreview", restore: null });
    expect(snapshot.restorePreview).toBeNull();
  });

  it("reads the places view from the shared server snapshot reducer", () => {
    const message = { type: "places", places: { what: "done", ok: true, text: "done" } };
    const snapshot = reduceServerSnapshot(emptySnapshot(true), message);
    const store = { getState: () => ({ server: snapshot }) } as unknown as WorkbenchStoreApi;
    expect(new BackupService(store, () => undefined).places()).toEqual(message.places);
  });
});
