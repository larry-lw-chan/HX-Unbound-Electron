import { describe, expect, it } from "vitest";

import {
  canBlockPlay,
  existingNumberForResend,
  numberIdentity,
  sharedNumberGroups,
  versionsForBlock,
} from "../../src/domain/backend/firmware/captureNumbering";
import type { StoreEntry } from "../../src/shared/types/floorCapture";

describe("capture numbering and version compatibility", () => {
  it("allows the lighter capture versions according to the block compatibility matrix", () => {
    expect(versionsForBlock("HD2_AmpNAMLite")).toEqual(["original", "light16", "light14"]);
    expect(versionsForBlock("HD2_AmpNAMLite16")).toEqual(["light16", "light14"]);
    expect(canBlockPlay("HD2_AmpNAMLite14", "light14")).toBe(true);
    expect(canBlockPlay("HD2_AmpNAMLite14", "light16")).toBe(false);
    expect(canBlockPlay("HD2_AmpNAMPedal", "original")).toBe(false);
    expect(canBlockPlay("HD2_AmpNAMA2Full", "full")).toBe(true);
  });

  it("shares one number for every version of the amp, Full included", () => {
    expect(sharedNumberGroups("amp-1", ["original", "light16", "light14", "full"], true)).toEqual([
      ["original", "light16", "light14", "full"],
    ]);
    expect(numberIdentity("amp-1", "light14", true)).toBe(numberIdentity("amp-1", "full", true));
    expect(numberIdentity("amp-1", "light16", false)).not.toBe(numberIdentity("amp-1", "light14", false));
  });

  it("reuses the existing store number on a re-send", () => {
    const entries: StoreEntry[] = [{ number: 7, kind: "light16", name: "Amp", identity: "id", localAssetId: "amp-1" }];
    expect(existingNumberForResend(entries, "amp-1", "light16")).toBe(7);
    expect(existingNumberForResend(entries, "amp-1", "light14")).toBe(7);
  });
});
