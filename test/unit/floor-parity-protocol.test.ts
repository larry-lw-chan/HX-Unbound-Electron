import { describe, expect, it } from "vitest";

import { parseFirmwareWorkerRequest } from "../../src/domain/backend/firmware/workerProtocol";

const fingerprint = { length: 10, saveCount: 1, contentSum: "abc" };

describe("parity worker protocol validation", () => {
  it("accepts a place read and a fingerprinted place write", () => {
    expect(
      parseFirmwareWorkerRequest({ id: 1, method: "place", params: { action: "read", setlist: 1, number: 2 } }),
    ).toEqual({ id: 1, method: "place", params: { action: "read", setlist: 1, number: 2 } });
    expect(
      parseFirmwareWorkerRequest({
        id: 2,
        method: "place",
        params: {
          action: "write",
          setlist: 1,
          number: 2,
          name: "Lead",
          contentRef: "/tmp/a.hlx",
          expected: fingerprint,
        },
      }),
    ).not.toBeNull();
  });

  it("rejects malformed place locations, missing fingerprints and unknown auxiliary families", () => {
    expect(
      parseFirmwareWorkerRequest({ id: 3, method: "place", params: { action: "read", setlist: -1, number: 2 } }),
    ).toBeNull();
    expect(
      parseFirmwareWorkerRequest({
        id: 4,
        method: "place",
        params: { action: "write", setlist: 1, number: 2, name: "Lead", contentRef: "/tmp/a.hlx" },
      }),
    ).toBeNull();
    expect(
      parseFirmwareWorkerRequest({ id: 5, method: "parity-aux", params: { family: "favourite", action: "explode" } }),
    ).toBeNull();
    expect(
      parseFirmwareWorkerRequest({ id: 6, method: "parity-aux", params: { family: "unknown", action: "read" } }),
    ).toBeNull();
  });

  it("accepts a valid auxiliary family/action pair and a multi-place write", () => {
    expect(
      parseFirmwareWorkerRequest({ id: 7, method: "parity-aux", params: { family: "geq", action: "read" } }),
    ).toEqual({ id: 7, method: "parity-aux", params: { family: "geq", action: "read" } });
    expect(
      parseFirmwareWorkerRequest({
        id: 8,
        method: "place",
        params: {
          action: "write-many",
          writes: [
            { action: "write", setlist: 1, number: 1, name: "A", contentRef: "a", expected: fingerprint },
            { action: "write", setlist: 1, number: 2, name: "B", contentRef: "b", expected: fingerprint },
          ],
        },
      }),
    ).not.toBeNull();
  });
});
