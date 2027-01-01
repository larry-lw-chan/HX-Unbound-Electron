import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { backupIdentity } from "../../src/domain/backend/floorplaces/backupPlan";
import { decodeHxb, encodeHxb } from "../../src/domain/backend/floorfiles/hxbBackup";
import { LiveSessionService } from "../../src/domain/backend/live";
import { FakeLiveEditor, liveCatalog, liveDefaults, liveSymbolEntries } from "./fixtures/liveSessionFixture";
import { FloorJobService } from "../../src/main/services/floor/FloorJobService";
import { ParityBackupService, type ParityFloorPort } from "../../src/main/services/floor/ParityBackupService";
import { UserDefaultsStore, userDefaultKey } from "../../src/main/services/floor/UserDefaultsStore";
import type { FloorBackup } from "../../src/shared/types/floorFiles";

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-defaults-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const KEY = { primaryModel: "HD2_AmpUSDeluxeVib", composite: false, fxType: 1 };

describe("user defaults store", () => {
  it("saves, reads and forgets a model's defaults across a reload", async () => {
    const dir = await tempDir();
    const file = join(dir, "user-defaults.json");
    const store = new UserDefaultsStore(file);
    await store.load();
    expect(store.list()).toEqual([]);
    expect(store.get(KEY)).toBeNull();

    await store.save(KEY, { gain: 0.6, bass: 3, bright: true });
    expect(store.get(KEY)).toEqual({ gain: 0.6, bass: 3, bright: true });
    expect(store.get({ ...KEY, fxType: 2 })).toBeNull();

    const reloaded = new UserDefaultsStore(file);
    await reloaded.load();
    expect(reloaded.get(KEY)).toEqual({ gain: 0.6, bass: 3, bright: true });
    expect(await reloaded.forget(KEY)).toBe(true);
    expect(await reloaded.forget(KEY)).toBe(false);
    expect(reloaded.list()).toEqual([]);
  });

  it("imports only the defaults this PC lacks and never replaces existing ones", async () => {
    const dir = await tempDir();
    const store = new UserDefaultsStore(join(dir, "defaults.json"));
    await store.load();
    await store.save(KEY, { gain: 0.6 });
    const other = { primaryModel: "HD2_DelaySimpleDelay", composite: false, fxType: 2 };
    const added = await store.import([
      { key: KEY, values: { gain: 0.9 } },
      { key: other, values: { time: 0.25 } },
    ]);
    expect(added).toBe(1);
    expect(store.get(KEY)).toEqual({ gain: 0.6 });
    expect(store.get(other)).toEqual({ time: 0.25 });
    expect(userDefaultKey(KEY)).not.toBe(userDefaultKey(other));
  });

  it("treats a malformed file as an empty store", async () => {
    const dir = await tempDir();
    const file = join(dir, "defaults.json");
    await writeFile(file, "{ not json");
    const store = new UserDefaultsStore(file);
    await store.load();
    expect(store.list()).toEqual([]);
  });

  it("round-trips user defaults through the .hxb backup meta", async () => {
    const dir = await tempDir();
    const store = new UserDefaultsStore(join(dir, "defaults.json"));
    await store.load();
    await store.save(KEY, { gain: 0.6, bass: 3, bright: true });
    const withoutIdentity = {
      format: "hxb" as const,
      version: 1,
      setlists: [],
      irs: [],
      settings: [],
      favourites: [],
      userDefaults: store.list(),
      damaged: [],
    };
    const backup: FloorBackup = { ...withoutIdentity, identity: "defaults-backup" };
    const bytes = await encodeHxb(backup, () => null, 1);
    const decoded = await decodeHxb(bytes);
    expect(decoded.backup.userDefaults).toEqual(backup.userDefaults);
    const restored = new UserDefaultsStore(join(dir, "restored.json"));
    await restored.load();
    expect(await restored.import(decoded.backup.userDefaults)).toBe(1);
    expect(restored.get(KEY)).toEqual({ gain: 0.6, bass: 3, bright: true });
  });
});

describe("user defaults in restore", () => {
  it("imports the backup's defaults into the PC store and keeps existing ones", async () => {
    const dir = await tempDir();
    const sourcePath = join(dir, "backup.hxb");
    const base = {
      format: "hxb" as const,
      version: 1,
      setlists: [],
      irs: [],
      settings: [],
      favourites: [],
      userDefaults: [{ key: KEY, values: { gain: 0.65 } }],
      damaged: [],
    };
    await writeFile(sourcePath, await encodeHxb({ ...base, identity: backupIdentity(base) }, () => null, 1));
    const store = new UserDefaultsStore(join(dir, "defaults.json"));
    await store.load();
    const floor: ParityFloorPort = {
      load: async () => ({ setlists: [], irs: [], settings: [], favourites: [], userDefaults: [], damaged: [] }),
      apply: async () => ({ state: "confirmed" }),
      readContent: () => null,
      currentState: async () => ({
        presets: [],
        irs: [],
        settings: [],
        favouriteNames: [],
        setlistNames: [],
        userDefaultKeys: [],
      }),
    };
    const service = new ParityBackupService({
      jobs: new FloorJobService(),
      dataFolder: join(dir, "data"),
      floor,
      defaults: store,
      dialog: {
        saveBackup: async () => null,
        openBackup: async () => sourcePath,
        chooseExtractFolder: async () => null,
      },
    });
    const answer = await service.restore(["userDefaults"]);
    expect(answer[0]?.type).toBe("notice");
    expect(store.get(KEY)).toEqual({ gain: 0.65 });

    const again = await service.restore(["userDefaults"]);
    expect(again[0]?.type).toBe("notice");
    expect(store.get(KEY)).toEqual({ gain: 0.65 });
  });
});

describe("live block reset and user default actions", () => {
  /** A small in-memory defaults port for the live session tests. */
  function memoryPort() {
    const store = new Map<string, Record<string, number | string | boolean>>();
    return {
      store,
      get(key: { primaryModel: string }) {
        return store.get(key.primaryModel) ?? null;
      },
      save(key: { primaryModel: string }, values: Record<string, number | string | boolean>) {
        store.set(key.primaryModel, { ...values });
      },
      forget(key: { primaryModel: string }) {
        store.delete(key.primaryModel);
      },
      list() {
        return [...store].map(([primaryModel, values]) => ({ key: { primaryModel }, values }));
      },
    };
  }

  function liveSession(port: ReturnType<typeof memoryPort>) {
    const session = new LiveSessionService(liveCatalog(), {
      editor: new FakeLiveEditor(),
      symbolEntries: liveSymbolEntries(),
      defaults: liveDefaults(),
      ports: { defaults: port },
    });
    const ask = (request: unknown) => {
      const answer = session.handle(request);
      if (!Array.isArray(answer)) throw new Error("the live session answered asynchronously");
      return answer;
    };
    return { session, ask };
  }

  it("resets a block to its model defaults and saves/uses/forgets the player's own defaults", async () => {
    const port = memoryPort();
    const { session, ask } = liveSession(port);
    const driveOf = () =>
      session.state.blocks.find((block) => block.dsp === 0 && block.id === "block0")?.values?.["Drive"];
    // The edit buffer starts at the model definition's 0.35; a reset goes to the catalog's 0.5 default.
    expect(driveOf()).toBeCloseTo(0.35, 5);

    ask({ name: "set", value: { dsp: 0, id: "block0", key: "Drive", value: 0.8 } });
    expect(driveOf()).toBeCloseTo(0.8, 5);
    ask({ name: "defaults", value: { what: "reset", at: { dsp: 0, id: "block0" } } });
    expect(driveOf()).toBeCloseTo(0.5, 5);

    ask({ name: "set", value: { dsp: 0, id: "block0", key: "Drive", value: 0.7 } });
    ask({ name: "select", value: { dsp: 0, id: "block0" } });
    ask({ name: "defaults", value: { what: "save" } });
    expect(port.get({ primaryModel: "HD2_AmpTest" })?.["Drive"]).toBeCloseTo(0.7, 5);

    ask({ name: "defaults", value: { what: "reset", at: { dsp: 0, id: "block0" } } });
    expect(driveOf()).toBeCloseTo(0.5, 5);
    ask({ name: "defaults", value: { what: "use", at: { dsp: 0, id: "block0" } } });
    expect(driveOf()).toBeCloseTo(0.7, 5);

    ask({ name: "defaults", value: { what: "forget", modelKey: { primaryModel: "HD2_AmpTest" } } });
    expect(port.get({ primaryModel: "HD2_AmpTest" })).toBeNull();
    ask({ name: "defaults", value: { what: "use", at: { dsp: 0, id: "block0" } } });
    expect(driveOf()).toBeCloseTo(0.7, 5);
  });
});
