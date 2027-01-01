// Story 2 integration: Save As with its seen guard, copy/move/insert ordering, preset and setlist
// rename, replaced-file safety and damaged refusal — driven through the built place service.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");

const { PresetPlaceService } = require("../build/main/services/floor/PresetPlaceService");
const { ReplacedContentStore } = require("../build/main/services/floor/ReplacedContentStore");

function fingerprint(bytes) {
  return { length: bytes.length, saveCount: 1, contentSum: createHash("sha1").update(bytes).digest("hex") };
}

/** A small in-memory stored-place Floor implementing the service's port. */
function createPlacePort(size = 8) {
  const slots = new Map();
  const contents = new Map();
  const setlists = ["Setlist 1", "Setlist 2"];
  let nextContent = 0;
  let loaded = null;
  const keyOf = (place) => `${place.setlist}:${place.number}`;
  const asPlace = (place) => {
    const stored = slots.get(keyOf(place));
    if (!stored) return { ...place, state: "empty", name: "", fingerprint: null };
    return {
      ...place,
      state: stored.damaged ? "damaged" : "valid",
      name: stored.name,
      fingerprint: fingerprint(stored.bytes),
    };
  };
  const port = {
    async read(place) {
      return asPlace(place);
    },
    async list(setlist) {
      return Array.from({ length: size }, (_, number) => asPlace({ setlist, number }));
    },
    async readContent(place) {
      return slots.get(keyOf(place))?.bytes ?? null;
    },
    async storeContent(name, bytes) {
      void name;
      const ref = `content-${++nextContent}`;
      contents.set(ref, bytes);
      return ref;
    },
    async write(input) {
      const bytes = contents.get(input.contentRef);
      if (!bytes) throw new Error("the content file is missing");
      slots.set(keyOf(input.place), { name: input.name, bytes });
      return asPlace(input.place);
    },
    async rename(place, name) {
      const stored = slots.get(keyOf(place));
      if (stored) stored.name = name;
      return asPlace(place);
    },
    async setlistNames() {
      return [...setlists];
    },
    async renameSetlist(index, name) {
      setlists[index] = name;
      return setlists[index] === name;
    },
    async loaded() {
      if (!loaded) return null;
      const ref = await port.storeContent("loaded", loaded.bytes);
      return { identity: loaded.identity, contentRef: ref };
    },
    put(place, name, bytes) {
      slots.set(keyOf(place), { name, bytes });
    },
    putDamaged(place, name) {
      slots.set(keyOf(place), { name, bytes: Buffer.from("\0damaged"), damaged: true });
    },
    load(place, name, bytes) {
      loaded = { identity: { ...place, name, fingerprint: fingerprint(bytes) }, bytes };
    },
    names(setlist) {
      return port.list(setlist).then((places) => places.map((place) => place.name));
    },
    get setlists() {
      return setlists;
    },
  };
  return port;
}

function textOf(answer) {
  return answer[0].places;
}

test("Save As checks the seen preset, keeps replaced content, and renames preset and setlist", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-places-"));
  try {
    const port = createPlacePort();
    port.put({ setlist: 0, number: 0 }, "Lead", Buffer.from([1, 2, 3]));
    port.put({ setlist: 0, number: 1 }, "Old", Buffer.from([9, 9, 9]));
    port.load({ setlist: 0, number: 0 }, "Lead", Buffer.from([1, 2, 3]));
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));
    const seen = { setlist: 0, number: 0, name: "Lead", fingerprint: fingerprint(Buffer.from([1, 2, 3])) };

    const ask = await service.saveAs({ setlist: 0, number: 1, name: "Lead copy", seen });
    assert.equal(textOf(ask).what, "ask");
    const done = await service.go(textOf(ask).ticket);
    assert.equal(textOf(done).what, "done");
    assert.equal((await port.read({ setlist: 0, number: 1 })).name, "Lead copy");
    const kept = await fs.readFile(path.join(dir, "replaced presets", "Old.hlx"));
    assert.deepEqual(new Uint8Array(kept), new Uint8Array([9, 9, 9]));

    const stale = await service.saveAs({
      setlist: 0,
      number: 2,
      name: "Nope",
      seen: { ...seen, name: "Something else" },
    });
    assert.equal(textOf(stale).what, "no");
    assert.equal((await port.read({ setlist: 0, number: 2 })).state, "empty");

    const renamed = await service.rename({
      setlist: 0,
      number: 0,
      name: "Lead renamed",
      seen: { ...seen, fingerprint: (await port.read({ setlist: 0, number: 0 })).fingerprint },
    });
    assert.equal(textOf(renamed).what, "done");
    assert.equal((await port.read({ setlist: 0, number: 0 })).name, "Lead renamed");
    assert.equal((await service.renameSetlist(0, "Main")).length, 1);
    assert.equal(port.setlists[0], "Main");
    assert.equal(textOf(await service.renameSetlist(0, "Main")).what, "done");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("copy, insert, move and damaged refusal follow the expected order", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-parity-places-"));
  try {
    const port = createPlacePort();
    port.put({ setlist: 0, number: 0 }, "A", Buffer.from([1]));
    port.put({ setlist: 0, number: 1 }, "B", Buffer.from([2]));
    port.put({ setlist: 0, number: 2 }, "C", Buffer.from([3]));
    port.putDamaged({ setlist: 1, number: 0 }, "Broken");
    const service = new PresetPlaceService(port, new ReplacedContentStore(dir));

    const damaged = await service.copy([{ setlist: 1, number: 0 }]);
    assert.equal(textOf(damaged).what, "no");

    assert.equal(textOf(await service.copy([{ setlist: 0, number: 2 }])).what, "copied");
    assert.equal(textOf(await service.insert({ setlist: 0, number: 0 }, false)).what, "done");
    assert.deepEqual(await port.names(0), ["C", "A", "B", "C", "", "", "", ""]);

    assert.equal(textOf(await service.move([{ setlist: 0, number: 1 }], { setlist: 0, number: 3 }, true)).what, "done");
    assert.deepEqual(await port.names(0), ["C", "B", "C", "A", "", "", "", ""]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
