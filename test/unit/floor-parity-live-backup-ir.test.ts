import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import type { FloorBackup } from "../../src/shared/types/floorFiles";
import type { RestoreUnit } from "../../src/domain/backend/floorplaces/restorePlan";
import { LiveBackupFloorPort } from "../../src/main/services/floor/LiveBackupFloorPort";

/** The hash the live backup port computes over IR samples. */
function hash(samples: readonly number[]): string {
  return createHash("sha1")
    .update(Buffer.from(JSON.stringify(samples)))
    .digest("hex");
}

function fakeSession(initial: number[]) {
  let name = "Old IR";
  let samples = [...initial];
  const uploads: { slot: number; name: string; samples: number[] }[] = [];
  const editor = {
    irSlots: () => [[0, name]],
    readIr: () => [name, samples],
    uploadIr: (slot: number, nextName: string, nextSamples: readonly number[]) => {
      uploads.push({ slot, name: nextName, samples: [...nextSamples] });
      name = nextName;
      samples = [...nextSamples];
    },
  };
  return { session: { editor, syncEpoch: "ir-test" } as never, uploads };
}

function backup(initial: number[], target: number[]): FloorBackup {
  return {
    format: "hxb",
    version: 1,
    identity: "backup",
    setlists: [],
    irs: [{ slot: 0, name: "New IR", hash: hash(target), contentRef: "hxb:ir:0" }],
    settings: [],
    favourites: [],
    userDefaults: [],
    damaged: [],
  };
}

/** Loads one target IR through the same restore preparation the backup service uses. */
function prepared(port: LiveBackupFloorPort, initial: number[], target: number[]): void {
  port.prepareRestore(backup(initial, target), (ref) =>
    ref === "hxb:ir:0" ? new TextEncoder().encode(JSON.stringify(target)) : null,
  );
}

function unit(initial: number[], target: number[], expected = hash(initial)): RestoreUnit {
  return {
    kind: "ir",
    name: "New IR",
    slot: 0,
    expected,
    target: hash(target),
    state: "write",
    ir: { slot: 0, name: "New IR", hash: hash(target), contentRef: "hxb:ir:0" },
  };
}

describe("live backup IR restore", () => {
  it("uploads the backup samples to the slot and confirms the read-back hash", async () => {
    const initial = [1, 2, 3];
    const target = [4, 5, 6];
    const { session, uploads } = fakeSession(initial);
    const port = new LiveBackupFloorPort(session, {} as never, {} as never);
    prepared(port, initial, target);
    expect(await port.apply(unit(initial, target))).toEqual({ state: "confirmed" });
    expect(uploads).toEqual([{ slot: 0, name: "New IR", samples: target }]);
  });

  it("skips an IR slot that changed since the restore was planned", async () => {
    const initial = [1, 2, 3];
    const target = [4, 5, 6];
    const { session, uploads } = fakeSession(initial);
    const port = new LiveBackupFloorPort(session, {} as never, {} as never);
    prepared(port, initial, target);
    expect(await port.apply(unit(initial, target, "another-hash"))).toEqual({
      state: "skipped",
      reason: "the IR slot changed",
    });
    expect(uploads).toEqual([]);
  });
});
