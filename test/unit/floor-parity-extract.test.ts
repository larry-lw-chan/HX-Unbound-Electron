import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { ExtractBackupService } from "../../src/main/services/floor/ExtractBackupService";
import type { FloorBackup } from "../../src/shared/types/floorFiles";

const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-extract-"));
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
      presets: [{ setlist: 0, number: 0, name: "Lead", contentRef: "preset-ref" }],
    },
  ],
  irs: [],
  settings: [],
  favourites: [{ name: "Fav A" }],
  userDefaults: [],
  damaged: [{ setlist: 0, number: 1, name: "Bad", bytesHex: "00ff" }],
  identity: "abc",
};

const bytes = new TextEncoder().encode("preset bytes");

describe("backup extraction", () => {
  it("writes preset, favourite and damaged files and never overwrites an existing file", async () => {
    const dir = await tempDir();
    const service = new ExtractBackupService((ref) => (ref === "preset-ref" ? bytes : null));
    const first = await service.extract(backup, dir);
    expect(first).toMatchObject({ written: 5, skipped: 0, missing: [] });
    expect(await readFile(join(dir, "Setlist 1", "001 Lead.hlx"), "utf8")).toBe("preset bytes");
    expect((await readFile(join(dir, "Favourites", "Fav A.fav"), "utf8")).startsWith("{")).toBe(true);
    const files = await readdir(join(dir, "damaged"));
    expect(files).toEqual(["0-1-Bad.txt"]);
    const second = await service.extract(backup, dir);
    expect(second).toMatchObject({ written: 0, skipped: 5 });
  });

  it("reports missing content instead of inventing a file", async () => {
    const dir = await tempDir();
    const missingBackup = {
      ...backup,
      setlists: [{ ...backup.setlists[0]!, presets: [{ setlist: 0, number: 0, name: "Gone", contentRef: "gone" }] }],
    };
    const summary = await new ExtractBackupService(() => null).extract(missingBackup, dir);
    expect(summary.missing).toEqual(["gone"]);
  });
});
