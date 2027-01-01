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
import { lateAmpVersions, missingAmpVersions, planAmpSend } from "../../src/main/services/floor/AmpNumberService";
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
