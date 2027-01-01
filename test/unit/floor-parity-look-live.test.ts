import { describe, expect, it } from "vitest";

import {
  beginLiveLook,
  closeLiveLook,
  liveLookChange,
  liveLookOff,
  liveLookRead,
  liveLookSaved,
  liveLookUnavailable,
  liveLookUnavailableReason,
} from "../../src/domain/backend/floorlook/liveLookState";

const able = { bridgePort: true, liveLook: true };

describe("live look state", () => {
  it("reads once and reports a differing record as unsaved", () => {
    const reading = beginLiveLook(able, { scene: "A" });
    expect(reading.status).toBe("reading");
    expect(liveLookRead(reading, { scene: "A" }).status).toBe("upToDate");
    expect(liveLookRead(reading, { scene: "B" }).status).toBe("unsaved");
  });

  it("writes a change at once and shows saving until the Floor confirms", () => {
    const ready = liveLookRead(beginLiveLook(able, { scene: "A" }), { scene: "A" });
    const saving = liveLookChange(ready, { scene: "B" });
    expect(saving.status).toBe("onFloorSaving");
    const saved = liveLookSaved(saving);
    expect(saved.status).toBe("upToDate");
    expect(saved.live).toEqual({ scene: "B" });
    expect(saved.saved).toEqual({ scene: "B" });
  });

  it("reports an unsupported Floor instead of faking live look", () => {
    const state = beginLiveLook({ bridgePort: true, liveLook: false }, { scene: "A" });
    expect(state.status).toBe("unavailable");
    expect(state.reason).toBe("This firmware does not support live look.");
    expect(liveLookUnavailableReason({ bridgePort: false })).toContain("bridge");
    expect(liveLookUnavailableReason(able)).toBeNull();
  });

  it("restores the saved look when closing with an unsaved change", () => {
    const ready = liveLookRead(beginLiveLook(able, { scene: "A" }), { scene: "A" });
    const closing = closeLiveLook(liveLookChange(ready, { scene: "B" }));
    expect(closing.restore).toEqual({ scene: "A" });
    expect(closing.state.status).toBe("off");
    expect(closeLiveLook(ready).restore).toBeNull();
  });

  it("states the reason when the link is lost", () => {
    const lost = liveLookUnavailable(liveLookOff(), "The link was lost.");
    expect(lost.status).toBe("unavailable");
    expect(lost.bridge).toBe("lost");
    expect(lost.reason).toBe("The link was lost.");
  });
});
