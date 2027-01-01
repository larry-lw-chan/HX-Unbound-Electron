import { describe, expect, it } from "vitest";

import {
  existingNumberForResend,
  numberIdentity,
  sharedNumberGroups,
} from "../../src/domain/backend/firmware/captureNumbering";
import {
  CAPTURE_VERSION_PLACES,
  foreignNumber,
  numberAmpId,
  placeOfVersion,
  versionOfPlace,
} from "../../src/domain/backend/firmware/captureVersionPlaces";
import { buildAmpNumbers } from "../../src/domain/backend/firmware/ampNumbers";
import { parseCaptureParams } from "../../src/domain/backend/firmware/workerCaptureProtocol";
import { numberActionResponse, numberListResponse } from "../../src/main/workers/CaptureNumberWorker";
import {
  decideNumberChange,
  lateAmpVersions,
  missingAmpVersions,
  planAmpSend,
} from "../../src/main/services/floor/AmpNumberService";
import type { StoreEntry } from "../../src/shared/types/floorCapture";
import type { CaptureKind } from "../../src/shared/types/floorFirmware";

const ALL: readonly CaptureKind[] = ["original", "light16", "light14", "pedal", "full"];

describe("one number per amp", () => {
  it("groups every version of one amp identity, Full included, under one number", () => {
    expect(sharedNumberGroups("amp-1", ALL, true)).toEqual([[...ALL]]);
    expect(new Set(ALL.map((version) => numberIdentity("amp-1", version, true))).size).toBe(1);
    expect(sharedNumberGroups("amp-1", ALL, false)).toHaveLength(5);
    expect(numberIdentity("amp-1", "full", false)).not.toBe(numberIdentity("amp-1", "original", false));
  });

  it("maps the five capture versions to their version places and back", () => {
    expect(placeOfVersion("original")).toBe(1);
    expect(placeOfVersion("light16")).toBe(2);
    expect(placeOfVersion("light14")).toBe(3);
    expect(placeOfVersion("pedal")).toBe(4);
    expect(placeOfVersion("full")).toBe(CAPTURE_VERSION_PLACES.full);
    expect(versionOfPlace(1)).toBe("original");
    expect(versionOfPlace(5)).toBe("full");
    expect(versionOfPlace(0)).toBeNull();
    expect(versionOfPlace(6)).toBeNull();
    expect(versionOfPlace("1")).toBeNull();
  });

  it("refuses a number that belongs to another amp", () => {
    const entries: StoreEntry[] = [
      { number: 4, kind: "original", place: 1, name: "Amp", identity: "id", ampId: "amp-1", localAssetId: "amp-1" },
    ];
    expect(numberAmpId(entries, 4)).toBe("amp-1");
    expect(foreignNumber(entries, 4, "amp-2")).toBe(true);
    expect(foreignNumber(entries, 4, "amp-1")).toBe(false);
    expect(foreignNumber(entries, 9, "amp-2")).toBe(false);
  });

  it("reuses the amp's number when another version is sent again", () => {
    const entries: StoreEntry[] = [
      { number: 7, kind: "light16", name: "Amp", identity: "id", localAssetId: "amp-1", ampId: "amp-1" },
    ];
    expect(existingNumberForResend(entries, "amp-1", "light16")).toBe(7);
    expect(existingNumberForResend(entries, "amp-1", "full")).toBe(7);
    expect(existingNumberForResend(entries, "amp-2", "full")).toBeUndefined();
  });
});

describe("amp number view model", () => {
  const entries: StoreEntry[] = [
    { number: 4, kind: "original", place: 1, name: "Amp", identity: "id", ampId: "amp-1" },
    { number: 4, kind: "full", place: 5, name: "Amp", identity: "id", ampId: "amp-1" },
    { number: 9, kind: "original", place: 1, name: "Other", identity: "id2", ampId: "amp-2", damaged: true },
  ];

  it("groups versions by number with their places and states", () => {
    const numbers = buildAmpNumbers({ entries });
    expect(numbers.map((item) => item.number)).toEqual([4, 9]);
    expect(numbers[0]).toMatchObject({ ampId: "amp-1", state: "onFloor" });
    expect(numbers[0]?.versions).toEqual([
      { version: "original", place: 1, state: "onFloor" },
      { version: "full", place: 5, state: "onFloor" },
    ]);
    expect(numbers[1]?.state).toBe("damaged");
  });

  it("adds queued and missing versions without duplicating ones on the Floor", () => {
    const numbers = buildAmpNumbers({
      entries,
      pending: [
        { ampId: "amp-1", number: 4, version: "light16" },
        { ampId: "amp-1", number: 4, version: "full" },
        { ampId: "amp-3", number: 12, version: "original", state: "missing" },
      ],
    });
    const four = numbers.find((item) => item.number === 4);
    expect(four?.state).toBe("toSend");
    expect(four?.versions).toContainEqual({ version: "light16", place: 2, state: "toSend" });
    expect(four?.versions.filter((item) => item.version === "full")).toHaveLength(1);
    expect(numbers.find((item) => item.number === 12)).toMatchObject({ state: "missing", ampId: "amp-3" });
  });

  it("marks foreign and unsupported numbers", () => {
    const foreign: StoreEntry[] = [
      { number: 5, kind: "original", name: "A", identity: "a", ampId: "amp-a" },
      { number: 5, kind: "full", name: "B", identity: "b", ampId: "amp-b" },
    ];
    expect(buildAmpNumbers({ entries: foreign })[0]?.state).toBe("foreign");
    const unsupported = buildAmpNumbers({ entries, unsupported: true });
    expect(unsupported.every((item) => item.state === "unsupported")).toBe(true);
  });
});

describe("amp send-only-missing", () => {
  const amp = buildAmpNumbers({
    entries: [{ number: 4, kind: "original", place: 1, name: "Amp", identity: "i", ampId: "a" }],
  })[0]!;

  it("lists only the wanted versions that are not on the Floor", () => {
    expect(missingAmpVersions(amp, ["original", "light16", "light14"])).toEqual(["light16", "light14"]);
    expect(missingAmpVersions(amp, ["original"])).toEqual([]);
  });

  it("names a partial send when some versions are already there", () => {
    expect(planAmpSend(amp, ["original", "light16"])).toMatchObject({
      number: 4,
      send: ["light16"],
      skip: ["original"],
      outcome: "partial",
    });
    expect(planAmpSend(amp, ["full"]).outcome).toBe("sent");
    expect(planAmpSend(amp, ["original"]).outcome).toBe("unchanged");
  });

  it("refuses an unsupported, damaged or foreign number and names late versions", () => {
    const refused = planAmpSend({ ...amp, state: "unsupported" }, ["original"]);
    expect(refused.outcome).toBe("refused");
    expect(refused.detail).toContain("version store");
    expect(lateAmpVersions(amp, ["original"])).toEqual([]);
    expect(
      lateAmpVersions({ ...amp, versions: [...amp.versions, { version: "pedal", place: 4, state: "onFloor" }] }, [
        "original",
      ]),
    ).toEqual(["pedal"]);
  });
});

describe("number-level capture-store worker answers", () => {
  const entries: StoreEntry[] = [
    { number: 4, kind: "original", place: 1, name: "Amp", identity: "id", ampId: "amp-1" },
    { number: 4, kind: "full", place: 5, name: "Amp", identity: "id", ampId: "amp-1" },
    { number: 9, kind: "original", place: 1, name: "Other", identity: "id2", ampId: "amp-2" },
  ];
  const adapter = {
    versions: { list: () => ({ ok: true, value: { connectionId: "c", entries, complete: true } }) },
  } as never;

  it("accepts number-list in the capture-store params parser", () => {
    expect(parseCaptureParams({ action: "number-list", number: 4 })).toEqual({ action: "number-list", number: 4 });
    expect(parseCaptureParams({ action: "number-list" })).toEqual({ action: "number-list" });
  });

  it("answers one number's grouped amp view and still answers version-list", () => {
    const request = { id: 1, method: "capture-store", params: { action: "number-list", number: 4 } } as never;
    const answer = numberListResponse(request, adapter, "c");
    expect(answer).toMatchObject({ id: 1, ok: true, result: "confirmed" });
    expect((answer as { value: unknown }).value).toMatchObject({
      number: 4,
      ampId: "amp-1",
      state: "onFloor",
      versions: [
        { version: "original", place: 1, state: "onFloor" },
        { version: "full", place: 5, state: "onFloor" },
      ],
    });
    const listed = numberListResponse(
      { id: 2, method: "capture-store", params: { action: "version-list" } } as never,
      adapter,
      "c",
    );
    expect((listed as { value: { entries: unknown[] } }).value.entries).toHaveLength(3);
  });
});

describe("number-clear worker answer", () => {
  const entries: StoreEntry[] = [
    { number: 4, kind: "original", place: 1, name: "Amp", identity: "id-a", ampId: "amp-1" },
    { number: 4, kind: "full", place: 5, name: "Amp", identity: "id-b", ampId: "amp-1" },
    { number: 9, kind: "original", place: 1, name: "Other", identity: "id-c", ampId: "amp-2" },
  ];
  const request = { id: 1, method: "capture-store", params: { action: "number-clear", number: 4 } } as never;

  it("deletes every listed version of the number by its identity", () => {
    const calls: unknown[] = [];
    const adapter = {
      versions: {
        list: () => ({ ok: true, value: { connectionId: "c", entries, complete: true } }),
        delete: (params: unknown) => (calls.push(params), { ok: true, number: 4 }),
      },
      delete: (number: number, identity: string) => (calls.push({ number, identity }), { ok: true, number }),
    } as never;
    expect(numberActionResponse(request, adapter, "c")).toMatchObject({ ok: true, result: "confirmed" });
    expect(calls).toEqual([
      { mode: "delete", kind: "original", number: 4, ampId: "amp-1", expectedIdentity: "id-a" },
      { mode: "delete", kind: "full", number: 4, ampId: "amp-1", expectedIdentity: "id-b" },
    ]);
  });

  it("answers unchanged for an empty number and stops at the first refusal", () => {
    const empty = { versions: { list: () => ({ ok: true, value: { entries: [], complete: true } }) } } as never;
    expect(numberActionResponse(request, empty, "c")).toMatchObject({ result: "unchanged" });
    const failing = {
      versions: {
        list: () => ({ ok: true, value: { entries, complete: true } }),
        delete: () => ({ ok: false, outcome: "unknown", reason: "The link was lost." }),
      },
    } as never;
    expect(numberActionResponse(request, failing, "c")).toMatchObject({
      ok: true,
      result: "unknown",
      detail: "The link was lost.",
    });
  });
});

describe("number-missing worker answer", () => {
  it("lists the version kinds a number still lacks", () => {
    const entries: StoreEntry[] = [
      { number: 4, kind: "original", place: 1, name: "Amp", identity: "id", ampId: "amp-1" },
    ];
    const adapter = {
      versions: { list: () => ({ ok: true, value: { connectionId: "c", entries, complete: true } }) },
    } as never;
    const answer = numberActionResponse(
      { id: 1, method: "capture-store", params: { action: "number-missing", number: 4 } } as never,
      adapter,
      "c",
    );
    expect((answer as { value: unknown }).value).toEqual({
      number: 4,
      missing: ["light16", "light14", "pedal", "full"],
    });
    const empty = { versions: { list: () => ({ ok: true, value: { entries: [], complete: true } }) } } as never;
    const none = numberActionResponse(
      { id: 2, method: "capture-store", params: { action: "number-missing", number: 4 } } as never,
      empty,
      "c",
    );
    expect((none as { value: { missing: string[] } }).value.missing).toHaveLength(5);
  });
});

describe("number-send-missing worker answer", () => {
  const entries: StoreEntry[] = [
    { number: 4, kind: "original", place: 1, name: "Amp", identity: "id", ampId: "amp-1" },
  ];
  const data = new Uint8Array([1, 2, 3]);

  it("uploads only a version the number lacks and reports an existing one unchanged", () => {
    const uploads: unknown[] = [];
    const adapter = {
      versions: {
        list: () => ({ ok: true, value: { entries, complete: true } }),
        upload: (params: unknown) => (uploads.push(params), { ok: true, number: 4 }),
      },
    } as never;
    const request = (kind: string) =>
      ({
        id: 1,
        method: "capture-store",
        params: { action: "number-send-missing", number: 4, kind, ampId: "amp-1", name: "Amp Lite", data },
      }) as never;
    expect(numberActionResponse(request("light16"), adapter, "c")).toMatchObject({ ok: true, result: "confirmed" });
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ mode: "upload", kind: "light16", number: 4, ampId: "amp-1" });
    expect(numberActionResponse(request("original"), adapter, "c")).toMatchObject({ result: "unchanged" });
    expect(uploads).toHaveLength(1);
    expect(
      parseCaptureParams({ action: "number-send-missing", number: 4, kind: "light16", ampId: "amp-1" }),
    ).toBeNull();
  });
});

describe("number-change worker answer", () => {
  it("uploads at the target number, then deletes the old number's version by identity", () => {
    const entries: StoreEntry[] = [
      { number: 4, kind: "original", place: 1, name: "Amp", identity: "id-old", ampId: "amp-1" },
    ];
    const uploads: unknown[] = [];
    const deletes: unknown[] = [];
    const adapter = {
      versions: {
        list: () => ({ ok: true, value: { entries, complete: true } }),
        upload: (params: unknown) => (uploads.push(params), { ok: true, number: 6 }),
        delete: (params: unknown) => (deletes.push(params), { ok: true, number: 4 }),
      },
    } as never;
    const request = {
      id: 1,
      method: "capture-store",
      params: {
        action: "number-change",
        from: 4,
        number: 6,
        kind: "original",
        ampId: "amp-1",
        name: "Amp",
        data: new Uint8Array([1]),
      },
    } as never;
    expect(numberActionResponse(request, adapter, "c")).toMatchObject({ ok: true, result: "confirmed" });
    expect(uploads[0]).toMatchObject({ mode: "upload", kind: "original", number: 6, ampId: "amp-1" });
    expect(deletes[0]).toMatchObject({ mode: "delete", kind: "original", number: 4, expectedIdentity: "id-old" });
    const bad = parseCaptureParams({ action: "number-change", from: 4, number: 6, kind: "original", ampId: "a" });
    expect(bad).toBeNull();
  });
});

describe("number-migrate-legacy worker answer", () => {
  const base: StoreEntry = { number: 4, kind: "original", name: "Amp", identity: "id-base" };

  it("needs a confirmation, then reads the legacy base, uploads its version place and removes the base", () => {
    const uploads: unknown[] = [];
    const removals: unknown[] = [];
    let readCalls = 0;
    const adapter = {
      versions: {
        list: () => ({ ok: true, value: { entries: [base], complete: true } }),
        upload: (params: unknown) => (uploads.push(params), { ok: true, number: 4 }),
      },
      read: () => (readCalls++, { ok: true, data: new Uint8Array([1, 2]) }),
      delete: (number: number, identity: string) => (removals.push({ number, identity }), { ok: true, number }),
    } as never;
    const request = (confirm: boolean) =>
      ({
        id: 1,
        method: "capture-store",
        params: { action: "number-migrate-legacy", number: 4, kind: "original", ampId: "amp-1", confirm },
      }) as never;
    expect(numberActionResponse(request(false), adapter, "c")).toMatchObject({ result: "refused" });
    expect(readCalls).toBe(0);
    expect(numberActionResponse(request(true), adapter, "c")).toMatchObject({ ok: true, result: "confirmed" });
    expect(readCalls).toBe(1);
    expect(uploads[0]).toMatchObject({ mode: "upload", kind: "original", number: 4, ampId: "amp-1", name: "Amp" });
    expect(removals).toEqual([{ number: 4, identity: "id-base" }]);
  });

  it("answers unchanged when there is no legacy base capture", () => {
    const adapter = { versions: { list: () => ({ ok: true, value: { entries: [], complete: true } }) } } as never;
    const request = {
      id: 2,
      method: "capture-store",
      params: { action: "number-migrate-legacy", number: 4, kind: "original", ampId: "amp-1", confirm: true },
    } as never;
    expect(numberActionResponse(request, adapter, "c")).toMatchObject({ result: "unchanged" });
  });
});

describe("amp number change decisions", () => {
  const use = { users: ["Clean", "Lead", "Rhythm", "Solo"], complete: true };

  it("confirms a take-off or a move when stored presets use the number, naming them", () => {
    const asked = decideNumberChange({ action: "take-off", from: 4, to: 4, use, linked: true });
    expect(asked).toMatchObject({ allowed: false, needsConfirm: true, queued: false });
    expect(asked.reason).toBe("Number 4 is used by Clean, Lead, Rhythm and 1 more. Take it off the Floor anyway?");
    const confirmed = decideNumberChange({ action: "take-off", from: 4, to: 4, use, linked: true, confirmed: true });
    expect(confirmed).toMatchObject({ allowed: true, needsConfirm: false, queued: false });
    expect(decideNumberChange({ action: "change-number", from: 4, to: 9, use, linked: true }).reason).toContain(
      "Change its number anyway?",
    );
  });

  it("sends to the amp's own number without asking and sends to another number as a move", () => {
    expect(decideNumberChange({ action: "send", from: 4, to: 4, use, linked: true })).toMatchObject({
      allowed: true,
      needsConfirm: false,
    });
    expect(decideNumberChange({ action: "send", from: 4, to: 9, use, linked: true })).toMatchObject({
      allowed: false,
      needsConfirm: true,
    });
  });

  it("refuses while a known preset plays the number, and names the preset being edited", () => {
    const played = decideNumberChange({
      action: "take-off",
      from: 4,
      to: 4,
      use: { ...use, playing: "Stage" },
      linked: true,
      confirmed: true,
    });
    expect(played.allowed).toBe(false);
    expect(played.reason).toContain("Number 4 is played by Stage.");
    const editing = decideNumberChange({
      action: "change-number",
      from: 4,
      to: 9,
      use: { users: [], complete: true, editing: true },
      linked: true,
    });
    expect(editing.allowed).toBe(false);
    expect(editing.reason).toContain("The preset you're editing plays number 4 (unsaved).");
  });

  it("refuses when the presets using the number could not all be read", () => {
    const blocked = decideNumberChange({
      action: "take-off",
      from: 4,
      to: 4,
      use: { users: [], blocked: ["Broken"], complete: false },
      linked: true,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toContain("Could not tell whether Broken plays number 4.");
    const incomplete = decideNumberChange({
      action: "take-off",
      from: 4,
      to: 4,
      use: { users: [], complete: false },
      linked: true,
    });
    expect(incomplete.reason).toContain("Could not tell whether a preset plays number 4.");
  });

  it("refuses without a link and never queues anything for later", () => {
    const offline = decideNumberChange({ action: "send", from: 4, to: 4, use, linked: false });
    expect(offline).toMatchObject({ allowed: false, needsConfirm: false, queued: false });
    expect(offline.reason).toContain("The Floor link is not available. Nothing is queued.");
  });
});
