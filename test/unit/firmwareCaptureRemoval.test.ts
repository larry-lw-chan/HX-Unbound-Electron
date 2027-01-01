import { describe, expect, it } from "vitest";

import { CaptureStoreService } from "../../src/main/services/floor/CaptureStoreService";

describe("capture removal guard", () => {
  it("refuses a store capture named by a known preset and does not confuse IR slot numbers", () => {
    const service = new CaptureStoreService();
    const known = [{ presetName: "Lead", loaded: true, storage: "store" as const, numbers: [4] }];
    expect(service.canRemove({ storage: "store", number: 4 }, known)).toMatchObject({
      allowed: false,
      users: ["Lead"],
    });
    expect(service.canRemove({ storage: "ir-slot", number: 4 }, known).allowed).toBe(true);
  });
});
