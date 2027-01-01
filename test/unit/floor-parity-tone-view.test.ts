import { describe, expect, it } from "vitest";

import { toneViewNavigation } from "../../src/domain/backend/tone3000/toneViewPolicy";

describe("embedded TONE3000 view navigation policy", () => {
  it("allows TONE3000 pages and its callback path", () => {
    expect(toneViewNavigation("https://www.tone3000.com/tones/123")).toEqual({ allowed: true });
    expect(toneViewNavigation("https://tone3000.com/callback?code=abc&state=s")).toEqual({ allowed: true });
  });

  it("refuses other origins, other schemes and non-URLs with a stated reason", () => {
    for (const url of [
      "https://example.com/tones/123",
      "http://www.tone3000.com/tones/123",
      "javascript:alert(1)",
      "tone3000.com/tones/123",
      null,
    ]) {
      const decision = toneViewNavigation(url);
      expect(decision.allowed).toBe(false);
      if (!decision.allowed) expect(decision.reason).toContain("TONE3000");
    }
  });
});
