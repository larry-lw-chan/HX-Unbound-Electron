import { describe, expect, it } from "vitest";

import { auxSupport, paritySupport } from "../../src/domain/backend/firmware/capabilities";
import { profileState } from "../fixtures/floor-firmware/FloorSimulator";

describe("parity capability support", () => {
  it("enables version store, bridge port and live look only when the Floor reports them", () => {
    const base = profileState("all-kinds-store");
    if (base.status !== "current") throw new Error("fixture changed");
    const supported = {
      ...base,
      capabilities: {
        ...base.capabilities,
        captureStore: { ...base.capabilities.captureStore, versionRegion: true },
        bridgePort: true,
        liveLook: true,
      },
    };
    expect(paritySupport(supported).features).toEqual({ versionStore: true, bridgePort: true, liveLook: true });
    const lacking = { ...base, capabilities: { ...base.capabilities, bridgePort: false, liveLook: false } };
    const support = paritySupport(lacking);
    expect(support.features).toEqual({ versionStore: false, bridgePort: false, liveLook: false });
    expect(support.reasons.versionStore).toBeTruthy();
    expect(support.reasons.bridgePort).toBeTruthy();
    expect(support.reasons.liveLook).toBeTruthy();
  });

  it("states why an unidentified Floor cannot offer the parity features", () => {
    const support = paritySupport({ status: "unavailable", reason: "The Floor has not been read." });
    expect(support.features.versionStore).toBe(false);
    expect(support.reasons.versionStore).toBe("The Floor has not been read.");
  });
});

describe("aux tool capability support", () => {
  it("gates Command Center, Favorites and Global EQ on a current Floor identity", () => {
    const base = profileState("all-kinds-store");
    if (base.status !== "current") throw new Error("fixture changed");
    expect(auxSupport(base).features).toEqual({ commandCenter: true, favorites: true, globalEq: true });
    const unavailable = auxSupport({ status: "unavailable", reason: "The Floor has not been read." });
    expect(unavailable.features).toEqual({ commandCenter: false, favorites: false, globalEq: false });
    expect(unavailable.reasons.commandCenter).toBe("The Floor has not been read.");
    const historical = auxSupport({ ...base, status: "historical", replacedAt: "now" });
    expect(historical.features.globalEq).toBe(false);
    expect(historical.reasons.globalEq).toBe("The Floor must be identified again.");
  });
});
