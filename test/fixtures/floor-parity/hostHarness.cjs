// Node-test harness for whole-Floor backup/restore integration: a simulated Floor with real .hlx tone
// files, fingerprint-expected writes, IR slots, named settings, favourites and setlist names. It
// implements the ParityFloorPort that ParityBackupService consumes, with no USB or Electron imports.

"use strict";

const { createHash } = require("node:crypto");

function sha1(value) {
  return createHash("sha1").update(value).digest("hex");
}

function key(ref) {
  return `${ref.setlist}:${ref.number}`;
}

function hlxDocument(name, content) {
  return JSON.stringify({
    schema: "L6Preset",
    data: { meta: { name }, tone: { dsp0: { block0: { "@model": "HD2_AmpNAMLite", gain: 0.5 } }, signature: content } },
  });
}

/** Creates a simulated Floor from a small declarative description. */
function createFloor(description = {}) {
  const setlistNames = new Map((description.setlistNames ?? [[0, "Setlist 1"], [1, "Setlist 2"]]));
  const places = new Map();
  const irs = new Map();
  const settings = new Map();
  const contents = new Map();
  let favourites = [...(description.favourites ?? [])];
  let saveCount = 0;

  function fingerprintOf(content) {
    return { length: Buffer.byteLength(content), saveCount: 1, contentSum: sha1(content) };
  }

  function putPreset(ref, name, content, damaged = false) {
    saveCount += 1;
    const fp = fingerprintOf(content);
    places.set(key(ref), {
      name,
      content,
      damaged,
      fingerprint: { ...fp, saveCount },
    });
    contents.set(fp.contentSum, Buffer.from(hlxDocument(name, content)));
  }

  for (const item of description.presets ?? []) putPreset(item, item.name, item.content ?? item.name);
  for (const item of description.damaged ?? []) putPreset(item, item.name ?? "Damaged", "\0damaged", true);
  for (const [slot, ir] of description.irs ?? []) {
    const hash = sha1(ir.bytes);
    irs.set(slot, { ...ir, hash });
    contents.set(hash, Buffer.from(ir.bytes));
  }
  for (const setting of description.settings ?? []) settings.set(setting.identifier, { ...setting });

  function place(ref) {
    const found = places.get(key(ref));
    if (!found) return { ...ref, state: "empty", name: "", fingerprint: null };
    return { ...ref, state: found.damaged ? "damaged" : "valid", name: found.name, fingerprint: found.fingerprint };
  }

  function contentRefOf(ref) {
    const found = places.get(key(ref));
    return found ? `preset:${key(ref)}` : null;
  }

  function readContent(ref) {
    if (ref.startsWith("preset:")) {
      const found = places.get(ref.slice("preset:".length));
      return found ? Buffer.from(hlxDocument(found.name, found.content)) : null;
    }
    if (ref.startsWith("ir:")) {
      const found = irs.get(Number(ref.slice(3)));
      return found ? Buffer.from(found.bytes) : null;
    }
    return contents.get(ref) ?? null;
  }

  async function load(report) {
    const list = [...setlistNames]
      .sort((a, b) => a[0] - b[0])
      .map(([index, name]) => ({
        index,
        name,
        places: [...places.keys()]
          .map((k) => k.split(":").map(Number))
          .filter(([setlist]) => setlist === index)
          .map(([setlist, number]) => ({ place: place({ setlist, number }), contentRef: contentRefOf({ setlist, number }) }))
          .filter((entry) => entry.place.state === "valid"),
      }));
    report?.(list.length, list.length);
    return {
      setlists: list,
      irs: [...irs].map(([slot, ir]) => ({ slot, name: ir.name, hash: ir.hash, contentRef: `ir:${slot}` })),
      settings: [...settings.values()],
      favourites: [...favourites],
      userDefaults: [...(description.userDefaults ?? [])],
      damaged: [...places]
        .filter(([, entry]) => entry.damaged)
        .map(([k, entry]) => {
          const [setlist, number] = k.split(":").map(Number);
          return { setlist, number, name: entry.name, bytesHex: Buffer.from(entry.content).toString("hex") };
        }),
    };
  }

  async function currentState() {
    return {
      presets: [...places].map(([k, entry]) => {
        const [setlist, number] = k.split(":").map(Number);
        return { setlist, number, fingerprint: entry.fingerprint?.contentSum ?? null, damaged: entry.damaged };
      }),
      irs: [...irs].map(([slot, ir]) => ({ slot, hash: ir.hash })),
      settings: [...settings.values()].map((setting) => ({ identifier: setting.identifier, value: setting.value })),
      favouriteNames: favourites.map((favourite) => favourite.name),
      setlistNames: [...setlistNames].sort((a, b) => a[0] - b[0]).map(([, name]) => name),
      userDefaultKeys: (description.userDefaultKeys ?? []).map((item) => JSON.stringify(item)),
    };
  }

  async function apply(unit) {
    if (unit.kind === "preset") {
      const ref = { setlist: unit.setlist, number: unit.number };
      const here = place(ref);
      const expected = here.state === "damaged" ? "damaged" : (here.fingerprint?.contentSum ?? null);
      if (expected !== unit.expected) return { state: "skipped", reason: `place ${key(ref)} changed` };
      if (expected === unit.target) return { state: "unchanged" };
      const bytes = readContent(unit.target);
      if (!bytes) return { state: "skipped", reason: `content for ${unit.target} is missing` };
      const parsed = JSON.parse(bytes.toString("utf8"));
      putPreset(ref, unit.name, parsed.data.tone.signature);
      const after = place(ref);
      return after.fingerprint?.contentSum === unit.target ? { state: "confirmed" } : { state: "failed" };
    }
    if (unit.kind === "ir") {
      const here = irs.get(unit.slot);
      if ((here?.hash ?? null) !== unit.expected) return { state: "skipped", reason: `IR ${unit.slot} changed` };
      if (unit.expected === unit.target) return { state: "unchanged" };
      const bytes = readContent(unit.target);
      if (!bytes) return { state: "skipped", reason: `IR content for ${unit.slot} is missing` };
      irs.set(unit.slot, { name: unit.ir?.name ?? unit.name, bytes: bytes.toString("utf8"), hash: unit.target });
      return { state: "confirmed" };
    }
    if (unit.kind === "setting") {
      const here = settings.get(unit.identifier);
      if (JSON.stringify(here?.value ?? null) !== unit.expected)
        return { state: "skipped", reason: `setting ${unit.identifier} changed` };
      if (unit.expected === unit.target) return { state: "unchanged" };
      if (here) here.value = JSON.parse(unit.target);
      return { state: "confirmed" };
    }
    if (unit.kind === "setlistName") {
      setlistNames.set(unit.setlist, unit.target);
      return { state: "confirmed" };
    }
    if (unit.kind === "favourite") {
      if (unit.removeFavourite) {
        const before = favourites.length;
        favourites = favourites.filter((favourite) => favourite.name !== unit.name);
        if (favourites.length === before) return { state: "skipped", reason: `favourite ${unit.name} changed` };
        return { state: "confirmed" };
      }
      const restored = { ...(unit.favourite ?? {}), name: unit.target };
      const at = favourites.findIndex((favourite) => favourite.name === unit.target);
      favourites = at < 0 ? [...favourites, restored] : favourites.map((item, index) => (index === at ? restored : item));
      return { state: "confirmed" };
    }
    return { state: "skipped", reason: `unit kind ${unit.kind} is not applied by the harness` };
  }

  return {
    load,
    currentState,
    apply,
    readContent,
    place,
    putPreset,
    damagePlace(ref, name) {
      const found = places.get(key(ref));
      if (!found) return;
      found.damaged = true;
      if (name) found.name = name;
      found.fingerprint = { length: 8, saveCount: 1, contentSum: sha1("\0damaged") };
    },
    setSetlist(index, name) {
      setlistNames.set(index, name);
    },
    putIr(slot, name, bytes) {
      const hash = sha1(bytes);
      irs.set(slot, { name, bytes, hash });
      contents.set(hash, Buffer.from(bytes));
    },
    putSetting(setting) {
      settings.set(setting.identifier, { ...setting });
    },
    setFavourites(list) {
      favourites = [...list];
    },
    snapshot() {
      return {
        setlists: [...setlistNames].sort((a, b) => a[0] - b[0]),
        presets: [...places].sort().map(([k, entry]) => [k, entry.name, entry.content, entry.damaged, entry.fingerprint?.contentSum]),
        irs: [...irs].sort((a, b) => a[0] - b[0]).map(([slot, ir]) => [slot, ir.name, ir.hash]),
        settings: [...settings].sort((a, b) => a[0].localeCompare(b[0])).map(([k, value]) => [k, value.value]),
        favourites: [...favourites],
      };
    },
  };
}

module.exports = { createFloor, hlxDocument, sha1 };

/** Builds a ParityBackupService over a simulated Floor with temp storage and scripted dialog choices. */
function createHost(floor, options = {}) {
  const { FloorJobService } = require("../../../build/main/services/floor/FloorJobService");
  const { ParityBackupService } = require("../../../build/main/services/floor/ParityBackupService");
  const path = require("node:path");
  const dataFolder = options.dataFolder;
  const messages = [];
  const jobs = new FloorJobService((message) => messages.push(message));
  let savePath = options.savePath;
  let openPath = options.openPath;
  let extractFolder = options.extractFolder;
  const service = new ParityBackupService({
    jobs,
    dataFolder,
    floor,
    dialog: {
      async saveBackup() {
        return savePath;
      },
      async openBackup() {
        return openPath;
      },
      async chooseExtractFolder() {
        return extractFolder;
      },
    },
  });
  return {
    service,
    jobs,
    messages,
    setPaths({ save, open, extract } = {}) {
      if (save !== undefined) savePath = save;
      if (open !== undefined) openPath = open;
      if (extract !== undefined) extractFolder = extract;
    },
    targetPath: path.join(dataFolder, "restore-target.hxb"),
    safetyPath: path.join(dataFolder, "safety-backup.hxb"),
  };
}

module.exports.createHost = createHost;
