import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { PlaceRef, PresetFingerprint, PresetIdentity, PresetPlace } from "../../src/shared/types/floorPlaces";
import type { ServerMessage } from "../../src/shared/protocol/messages";
import { ReplacedContentStore } from "../../src/main/services/floor/ReplacedContentStore";
import { PresetPlaceService, type PresetPlacePort } from "../../src/main/services/floor/PresetPlaceService";

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "floor-parity-place-service-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

interface Stored {
  name: string;
  bytes: Uint8Array;
}

class FakePlacePort implements PresetPlacePort {
  readonly places = new Map<string, Stored>();
  readonly contents = new Map<string, Uint8Array>();
  readonly setlists = ["Setlist 1", "Setlist 2"];
  loadedPreset: { identity: PresetIdentity; bytes: Uint8Array; contentRef: string } | null = null;
  private nextContent = 0;

  private key(place: PlaceRef): string {
    return `${place.setlist}:${place.number}`;
  }

  private fingerprint(bytes: Uint8Array): PresetFingerprint {
    return { length: bytes.length, saveCount: 1, contentSum: createHash("sha1").update(bytes).digest("hex") };
  }

  put(place: PlaceRef, name: string, bytes: Uint8Array): void {
    this.places.set(this.key(place), { name, bytes });
  }

  clear(place: PlaceRef): void {
    this.places.delete(this.key(place));
  }

  async read(place: PlaceRef): Promise<PresetPlace> {
    const stored = this.places.get(this.key(place));
    if (!stored) return { ...place, state: "empty", name: "", fingerprint: null };
    return { ...place, state: "valid", name: stored.name, fingerprint: this.fingerprint(stored.bytes) };
  }

  async list(setlist: number): Promise<PresetPlace[]> {
    const places: PresetPlace[] = [];
    for (let number = 0; number < 4; number += 1) places.push(await this.read({ setlist, number }));
    return places;
  }

  async readContent(place: PlaceRef): Promise<Uint8Array | null> {
    return this.places.get(this.key(place))?.bytes ?? null;
  }

  async storeContent(name: string, bytes: Uint8Array): Promise<string> {
    void name;
    const ref = `content-${++this.nextContent}`;
    this.contents.set(ref, bytes);
    return ref;
  }

  async write(input: {
    place: PlaceRef;
    name: string;
    contentRef: string;
    expected: PresetFingerprint | null;
  }): Promise<PresetPlace> {
    const bytes = this.contents.get(input.contentRef);
    if (!bytes) throw new Error("The content file was not found.");
    this.places.set(this.key(input.place), { name: input.name, bytes });
    return this.read(input.place);
  }

  async rename(place: PlaceRef, name: string, expected: PresetFingerprint): Promise<PresetPlace> {
    void expected;
    const stored = this.places.get(this.key(place));
    if (stored) stored.name = name;
    return this.read(place);
  }

  async setlistNames(): Promise<string[]> {
    return [...this.setlists];
  }

  async renameSetlist(index: number, name: string): Promise<boolean> {
    this.setlists[index] = name;
    return this.setlists[index] === name;
  }

  async loaded(): Promise<{ identity: PresetIdentity; contentRef: string } | null> {
    if (!this.loadedPreset) return null;
    const ref = await this.storeContent("loaded", this.loadedPreset.bytes);
    return { identity: this.loadedPreset.identity, contentRef: ref };
  }

  setLoaded(place: PlaceRef, name: string, bytes: Uint8Array): void {
    this.loadedPreset = {
      identity: { ...place, name, fingerprint: this.fingerprint(bytes) },
      bytes,
      contentRef: "",
    };
  }
}

function firstOf(messages: ServerMessage[]): ServerMessage {
  const message = messages[0];
  if (!message) throw new Error("no message");
  return message;
}

describe("PresetPlaceService Save As and rename", () => {
  it("saves the loaded preset over an empty place after checking the loaded identity", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.setLoaded({ setlist: 0, number: 0 }, "Lead", new Uint8Array([1, 2, 3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const seen: PresetIdentity = {
      setlist: 0,
      number: 0,
      name: "Lead",
      fingerprint: {
        length: 3,
        saveCount: 1,
        contentSum: createHash("sha1")
          .update(new Uint8Array([1, 2, 3]))
          .digest("hex"),
      },
    };
    const answer = firstOf(await service.saveAs({ setlist: 1, number: 2, name: "Saved Lead", seen }));
    expect(answer.type).toBe("places");
    expect((answer as { places: { what: string } }).places.what).toBe("done");
    const place = await port.read({ setlist: 1, number: 2 });
    expect(place.state).toBe("valid");
    expect(place.name).toBe("Saved Lead");
  });

  it("refuses when the loaded preset changed since the dialog opened", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.setLoaded({ setlist: 0, number: 0 }, "Lead", new Uint8Array([1, 2, 3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const seen: PresetIdentity = {
      setlist: 0,
      number: 0,
      name: "Other",
      fingerprint: null,
    };
    const answer = firstOf(await service.saveAs({ setlist: 1, number: 2, name: "Saved Lead", seen }));
    expect((answer as { places: { what: string; text: string } }).places).toMatchObject({
      what: "no",
      text: expect.stringContaining("changed"),
    });
    expect((await port.read({ setlist: 1, number: 2 })).state).toBe("empty");
  });

  it("asks before replacing occupied content, keeps the replaced bytes, and answers its ticket once", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.setLoaded({ setlist: 0, number: 0 }, "Lead", new Uint8Array([1, 2, 3]));
    port.put({ setlist: 1, number: 2 }, "Old One", new Uint8Array([9, 9, 9]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const seen = port.loadedPreset?.identity as PresetIdentity;
    const ask = firstOf(await service.saveAs({ setlist: 1, number: 2, name: "Saved Lead", seen }));
    const event = (ask as { places: { what: string; ticket: string } }).places;
    expect(event.what).toBe("ask");
    expect((await port.read({ setlist: 1, number: 2 })).name).toBe("Old One");
    const answer = firstOf(await service.go(event.ticket));
    expect((answer as { places: { what: string } }).places.what).toBe("done");
    expect((await port.read({ setlist: 1, number: 2 })).name).toBe("Saved Lead");
    const kept = await readFile(join(dir, "replaced presets", "Old One.hlx"));
    expect(new Uint8Array(kept)).toEqual(new Uint8Array([9, 9, 9]));
    const stale = firstOf(await service.go(event.ticket));
    expect((stale as { places: { what: string } }).places.what).toBe("no");
    const cancelled = await service.cancel();
    expect((firstOf(cancelled) as { places: { what: string } }).places.what).toBe("done");
  });

  it("renames a preset only while its fingerprint still matches and confirms the read-back", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    const bytes = new Uint8Array([4, 5, 6]);
    port.put({ setlist: 0, number: 1 }, "Lead", bytes);
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const now = await port.read({ setlist: 0, number: 1 });
    const seen = { setlist: 0, number: 1, name: now.name, fingerprint: now.fingerprint };
    const done = firstOf(await service.rename({ setlist: 0, number: 1, name: "Lead 2", seen }));
    expect((done as { places: { what: string } }).places.what).toBe("done");
    expect((await port.read({ setlist: 0, number: 1 })).name).toBe("Lead 2");
    expect((await port.read({ setlist: 0, number: 1 })).fingerprint).toEqual(now.fingerprint);
    const stale = firstOf(await service.rename({ setlist: 0, number: 1, name: "Again", seen }));
    expect((stale as { places: { what: string } }).places.what).toBe("no");
    expect((await port.read({ setlist: 0, number: 1 })).name).toBe("Lead 2");
  });

  it("renames a setlist and reports an unconfirmed name", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const done = firstOf(await service.renameSetlist(0, "Main"));
    expect((done as { places: { what: string } }).places.what).toBe("done");
    expect(await port.setlistNames()).toEqual(["Main", "Setlist 2"]);
    port.renameSetlist = async () => false;
    const refused = firstOf(await service.renameSetlist(0, "Other"));
    expect((refused as { places: { what: string } }).places.what).toBe("no");
  });
});

describe("PresetPlaceService copy and paste", () => {
  it("copies the content as it was and refuses to paste after the source changed", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.put({ setlist: 0, number: 0 }, "Lead", new Uint8Array([1, 2, 3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const copied = firstOf(await service.handle({ what: "copy", from: [{ setlist: 0, number: 0 }] }));
    expect((copied as { places: { what: string } }).places.what).toBe("copied");

    const pasted = firstOf(
      await service.handle({ what: "paste", from: [{ setlist: 0, number: 0 }], to: { setlist: 1, number: 1 } }),
    );
    expect((pasted as { places: { what: string } }).places.what).toBe("done");
    expect((await port.read({ setlist: 1, number: 1 })).name).toBe("Lead");
    expect(await port.readContent({ setlist: 1, number: 1 })).toEqual(new Uint8Array([1, 2, 3]));

    port.put({ setlist: 0, number: 0 }, "Lead changed", new Uint8Array([7, 7, 7]));
    const stale = firstOf(
      await service.handle({ what: "paste", from: [{ setlist: 0, number: 0 }], to: { setlist: 1, number: 2 } }),
    );
    expect((stale as { places: { what: string; text: string } }).places).toMatchObject({
      what: "no",
      text: expect.stringContaining("changed"),
    });
    expect((await port.read({ setlist: 1, number: 2 })).state).toBe("empty");
  });

  it("keeps the preset a paste replaces and refuses damaged or empty sources", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.put({ setlist: 0, number: 0 }, "Lead", new Uint8Array([1, 2, 3]));
    port.put({ setlist: 0, number: 1 }, "Replaced", new Uint8Array([8, 8]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const empty = firstOf(await service.copy([{ setlist: 0, number: 3 }]));
    expect((empty as { places: { what: string } }).places.what).toBe("no");
    await service.copy([{ setlist: 0, number: 0 }]);
    const pasted = firstOf(await service.paste({ setlist: 0, number: 1 }));
    expect((pasted as { places: { what: string } }).places.what).toBe("done");
    expect((await port.read({ setlist: 0, number: 1 })).name).toBe("Lead");
    const kept = await readFile(join(dir, "replaced presets", "Replaced.hlx"));
    expect(new Uint8Array(kept)).toEqual(new Uint8Array([8, 8]));
  });
});

describe("PresetPlaceService move and insert", () => {
  async function names(port: FakePlacePort, setlist: number): Promise<string[]> {
    return (await port.list(setlist)).map((place) => place.name);
  }

  it("inserts the held copy before a place and shifts the rest down", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.put({ setlist: 0, number: 0 }, "A", new Uint8Array([1]));
    port.put({ setlist: 0, number: 1 }, "B", new Uint8Array([2]));
    port.put({ setlist: 0, number: 2 }, "C", new Uint8Array([3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    await service.copy([{ setlist: 0, number: 2 }]);
    const answer = firstOf(await service.insert({ setlist: 0, number: 0 }, false));
    expect((answer as { places: { what: string } }).places.what).toBe("done");
    expect(await names(port, 0)).toEqual(["C", "A", "B", "C"]);
    expect(await port.readContent({ setlist: 0, number: 0 })).toEqual(new Uint8Array([3]));
    expect(await port.readContent({ setlist: 0, number: 3 })).toEqual(new Uint8Array([3]));
  });

  it("refuses an insert that does not fit and inserts after a place when one slot is free", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    for (const number of [0, 1, 2, 3]) port.put({ setlist: 0, number }, `P${number}`, new Uint8Array([number]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    await service.copy([{ setlist: 0, number: 0 }]);
    const full = firstOf(await service.insert({ setlist: 0, number: 1 }, true));
    expect((full as { places: { what: string; text: string } }).places).toMatchObject({
      what: "no",
      text: expect.stringContaining("room"),
    });
    port.clear({ setlist: 0, number: 3 });
    const appended = firstOf(await service.insert({ setlist: 0, number: 1 }, true));
    expect((appended as { places: { what: string } }).places.what).toBe("done");
    expect(await names(port, 0)).toEqual(["P0", "P1", "P0", "P2"]);
  });

  it("moves a preset within the setlist and puts it back when a write fails", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    for (const [number, name] of [
      [0, "A"],
      [1, "B"],
      [2, "C"],
      [3, "D"],
    ] as const)
      port.put({ setlist: 0, number }, name, new Uint8Array([number]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const moved = firstOf(await service.move([{ setlist: 0, number: 1 }], { setlist: 0, number: 0 }, false));
    expect((moved as { places: { what: string } }).places.what).toBe("done");
    expect(await names(port, 0)).toEqual(["B", "A", "C", "D"]);

    // The second write of this move (place 0) does not stick; the first must be rolled back.
    const realWrite = port.write.bind(port);
    port.write = async (input) => {
      if (input.place.number === 0) return port.read(input.place);
      return realWrite(input);
    };
    const refused = firstOf(await service.move([{ setlist: 0, number: 1 }], { setlist: 0, number: 0 }, false));
    expect((refused as { places: { what: string; text: string } }).places).toMatchObject({
      what: "no",
      text: expect.stringContaining("put back"),
    });
    expect(await names(port, 0)).toEqual(["B", "A", "C", "D"]);
  });

  it("rolls back a failed insert and names a place it could not clear again", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.put({ setlist: 0, number: 0 }, "A", new Uint8Array([1]));
    port.put({ setlist: 0, number: 1 }, "B", new Uint8Array([2]));
    port.put({ setlist: 0, number: 2 }, "C", new Uint8Array([3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    await service.copy([{ setlist: 0, number: 0 }]);
    const realWrite = port.write.bind(port);
    port.write = async (input) => {
      if (input.place.number === 1) return port.read(input.place);
      return realWrite(input);
    };
    const refused = firstOf(await service.insert({ setlist: 0, number: 0 }, false));
    const event = (refused as { places: { what: string; text: string } }).places;
    expect(event.what).toBe("no");
    expect(event.text).toContain("place 4 was empty and could not be cleared again");
    expect(await names(port, 0)).toEqual(["A", "B", "C", "C"]);
  });

  it("refuses a move across setlists", async () => {
    const dir = await tempDir();
    const port = new FakePlacePort();
    port.put({ setlist: 0, number: 0 }, "A", new Uint8Array([1]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const refused = firstOf(await service.move([{ setlist: 0, number: 0 }], { setlist: 1, number: 0 }, false));
    expect((refused as { places: { what: string } }).places.what).toBe("no");
  });
});
