// Story 7 integration: send every version of one amp to one number through the capture-store
// worker path, keep what arrived after a partial send, re-send only what is missing, move and take
// off a number, migrate a legacy file-n capture after the replace confirmation, and refuse a
// number change while a known preset plays it or no link is available.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { numberActionResponse } = require("../build/main/workers/CaptureNumberWorker");
const { CaptureStoreService } = require("../build/main/services/floor/CaptureStoreService");
const { FirmwareOperationService } = require("../build/main/services/floor/FirmwareOperationService");
const { decideNumberChange } = require("../build/main/services/floor/AmpNumberService");
const { buildAmpNumbers } = require("../build/domain/backend/firmware/ampNumbers");
const { planLegacyAmpMigration } = require("../build/domain/backend/firmware/captureMigration");
const { placeOfVersion } = require("../build/domain/backend/firmware/captureVersionPlaces");

/** The current capability record of a Floor that reports the version store. */
function versionState() {
  return {
    status: "current",
    capabilities: {
      connectionId: "c",
      floorModel: "helix-floor",
      capturedAt: "2026-12-30T12:00:00.000Z",
      captureStore: {
        mode: "all-kinds",
        kinds: ["full", "original", "light16", "light14", "pedal"],
        versionRegion: true,
      },
      namBlocks: [],
      settingsTable: { state: "absent" },
      metronome: false,
    },
  };
}

/** An in-memory version store: version places, the amp-id rule at upload, one-shot failures. */
function createFloor() {
  const entries = [];
  const uploads = [];
  const deletes = [];
  const floor = { entries, uploads, deletes, failOnce: null };
  floor.adapter = {
    versions: {
      list: () => ({
        ok: true,
        value: { connectionId: "c", entries: entries.map((entry) => ({ ...entry })), complete: true },
      }),
      upload: (params) => {
        uploads.push(params);
        if (floor.failOnce === params.kind) {
          floor.failOnce = null;
          return { ok: false, outcome: "failed", reason: "The Floor stopped answering." };
        }
        if (entries.some((entry) => entry.number === params.number && entry.ampId && entry.ampId !== params.ampId))
          return { ok: false, outcome: "refused", reason: "Another amp is at this number." };
        const existing = entries.find(
          (entry) =>
            entry.number === params.number &&
            (entry.version ?? entry.kind) === params.kind &&
            entry.ampId === params.ampId,
        );
        if (existing) {
          existing.identity = `again-${params.number}-${params.kind}`;
        } else {
          entries.push({
            number: params.number,
            kind: params.kind,
            version: params.kind,
            place: placeOfVersion(params.kind),
            name: params.name,
            identity: `v-${params.number}-${params.kind}`,
            ampId: params.ampId,
          });
        }
        return { ok: true, number: params.number };
      },
      delete: (params) => {
        deletes.push(params);
        const at = entries.findIndex(
          (entry) =>
            entry.number === params.number &&
            (entry.version ?? entry.kind) === params.kind &&
            entry.ampId === params.ampId,
        );
        if (at >= 0) entries.splice(at, 1);
        return { ok: true, number: params.number };
      },
    },
    read: (number) => ({ ok: true, data: Uint8Array.from([number, 1, 2]) }),
    delete: (number, identity) => {
      deletes.push({ number, identity });
      const at = entries.findIndex((entry) => entry.number === number && entry.identity === identity);
      if (at >= 0) entries.splice(at, 1);
      return { ok: true, number };
    },
  };
  return floor;
}

/** Routes the worker's number answers through the operation service and the capture-store coordinator. */
function createService(floor) {
  const operations = new FirmwareOperationService({
    send: async (request) =>
      request.method === "capture-store"
        ? numberActionResponse(request, floor.adapter, "c")
        : { id: request.id, ok: false, error: { code: "NO_SESSION", message: "No live session is open." } },
  });
  return new CaptureStoreService(operations);
}

const data = new Uint8Array([1, 2, 3]);

/** Sends one version of amp-1 to a number through the coordinator. */
function send(service, state, kind, number = 5) {
  return service.sendMissingVersion(state, { number, kind, ampId: "amp-1", name: "Mesa", data });
}

test("sends several versions of one amp to one number, with the Full in its own place", async () => {
  const floor = createFloor();
  const service = createService(floor);
  const state = versionState();
  for (const kind of ["original", "light16", "full"]) {
    const result = await send(service, state, kind);
    assert.equal(result.kind, "operation");
    assert.equal(result.operation.state, "confirmed");
  }
  assert.deepEqual(
    floor.entries.map((entry) => [entry.number, entry.version, entry.place, entry.ampId]),
    [
      [5, "original", 1, "amp-1"],
      [5, "light16", 2, "amp-1"],
      [5, "full", 5, "amp-1"],
    ],
  );
  const listed = await service.listNumber(state, 5);
  assert.equal(listed.operation.value.state, "onFloor");
  assert.deepEqual(listed.operation.value.versions, [
    { version: "original", place: 1, state: "onFloor" },
    { version: "light16", place: 2, state: "onFloor" },
    { version: "full", place: 5, state: "onFloor" },
  ]);
  const missing = await service.missingAtNumber(state, 5);
  assert.deepEqual(missing.operation.value.missing, ["light14", "pedal"]);
});

test("a partial send keeps what arrived and a re-send uploads only what is missing", async () => {
  const floor = createFloor();
  floor.failOnce = "light16";
  const service = createService(floor);
  const state = versionState();
  assert.equal((await send(service, state, "original")).operation.state, "confirmed");
  const failed = await send(service, state, "light16");
  assert.equal(failed.operation.state, "failed");
  assert.match(failed.operation.detail, /stopped answering/);
  assert.equal(floor.entries.length, 1);
  assert.deepEqual((await service.missingAtNumber(state, 5)).operation.value.missing, [
    "light16",
    "light14",
    "pedal",
    "full",
  ]);
  const before = floor.uploads.length;
  const skipped = await send(service, state, "original");
  assert.equal(skipped.operation.state, "unchanged");
  assert.equal(floor.uploads.length, before, "a version already on the Floor is not uploaded again");
  const retried = await send(service, state, "light16");
  assert.equal(retried.operation.state, "confirmed");
  const amp = buildAmpNumbers({ entries: floor.entries })[0];
  assert.equal(amp.state, "onFloor");
  assert.deepEqual(
    amp.versions.map((version) => version.version),
    ["original", "light16"],
  );
});

test("refuses another amp's version, moves a numbered amp and takes the number off", async () => {
  const floor = createFloor();
  const service = createService(floor);
  const state = versionState();
  await send(service, state, "original");
  const foreign = await service.sendMissingVersion(state, {
    number: 5,
    kind: "light16",
    ampId: "amp-2",
    name: "Other Amp",
    data,
  });
  assert.equal(foreign.operation.state, "refused");
  assert.match(foreign.operation.detail, /Another amp is at this number/);
  assert.equal(floor.entries.length, 1);
  const moved = await service.changeNumber(state, {
    from: 5,
    number: 9,
    kind: "original",
    ampId: "amp-1",
    name: "Mesa",
    data,
  });
  assert.equal(moved.operation.state, "confirmed");
  assert.deepEqual(
    floor.entries.map((entry) => entry.number),
    [9],
  );
  const off = await service.takeOffNumber(state, 9);
  assert.equal(off.operation.state, "confirmed");
  assert.equal(floor.entries.length, 0);
});

test("migrates a legacy file-n capture only after the replace confirmation", async () => {
  const floor = createFloor();
  floor.entries.push({ number: 6, kind: "light16", name: "Amp Lite 16", identity: "legacy-16" });
  const service = createService(floor);
  const state = versionState();
  const plan = planLegacyAmpMigration(floor.entries);
  assert.equal(plan.needsConfirm, false);
  assert.deepEqual(
    plan.rows.map((row) => [row.number, row.version, row.place, row.state]),
    [[6, "light16", 2, "planned"]],
  );
  const unconfirmed = await service.migrateLegacy(state, {
    number: 6,
    kind: "light16",
    ampId: "amp-1",
    confirm: false,
  });
  assert.equal(unconfirmed.operation.state, "refused");
  assert.match(unconfirmed.operation.detail, /replace confirmation/);
  assert.equal(floor.entries.length, 1);
  const migrated = await service.migrateLegacy(state, { number: 6, kind: "light16", ampId: "amp-1", confirm: true });
  assert.equal(migrated.operation.state, "confirmed");
  assert.deepEqual(
    floor.entries.map((entry) => [entry.number, entry.version, entry.place, entry.ampId]),
    [[6, "light16", 2, "amp-1"]],
  );
  const blocked = planLegacyAmpMigration([
    { number: 6, kind: "light16", name: "Old", identity: "legacy-16" },
    { number: 6, kind: "light16", place: 2, name: "Unknown", identity: "unknown", ampId: "amp-1" },
  ]);
  assert.equal(blocked.needsConfirm, true);
  assert.equal(blocked.rows[0].state, "blocked");
  assert.equal(blocked.rows[0].replaces, "Unknown");
});

test("a number change names the presets using it, refuses while one plays it and queues nothing", () => {
  const use = { users: ["Clean", "Lead"], complete: true };
  const asked = decideNumberChange({ action: "take-off", from: 5, to: 5, use, linked: true });
  assert.equal(asked.allowed, false);
  assert.equal(asked.needsConfirm, true);
  assert.match(asked.reason, /Number 5 is used by Clean, Lead/);
  assert.equal(asked.queued, false);
  assert.equal(
    decideNumberChange({ action: "take-off", from: 5, to: 5, use, linked: true, confirmed: true }).allowed,
    true,
  );
  const played = decideNumberChange({
    action: "change-number",
    from: 5,
    to: 9,
    use: { ...use, playing: "Lead" },
    linked: true,
    confirmed: true,
  });
  assert.equal(played.allowed, false);
  assert.match(played.reason, /Number 5 is played by Lead/);
  const offline = decideNumberChange({ action: "send", from: 5, to: 9, use, linked: false });
  assert.equal(offline.allowed, false);
  assert.equal(offline.needsConfirm, false);
  assert.equal(offline.queued, false);
  assert.match(offline.reason, /Nothing is queued/);
});
