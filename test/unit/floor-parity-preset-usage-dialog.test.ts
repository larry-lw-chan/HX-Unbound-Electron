import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PresetUsageDialog from "../../src/renderer/workbench/components/floor-parity/PresetUsageDialog";

describe("whole-library dependency dialog", () => {
  it("shows scan progress and a stop action while the check runs", () => {
    const markup = renderToStaticMarkup(
      createElement(PresetUsageDialog, {
        title: "Capture 5",
        progress: { done: 3, of: 9, label: "Lead" },
        onCancel: () => undefined,
      }),
    );
    expect(markup).toContain("Capture 5");
    expect(markup).toContain("3 of 9 presets checked");
    expect(markup).toContain("Lead");
    expect(markup).toContain("Stop check");
  });

  it("names the presets that use the entry and the ones that could not be read", () => {
    const markup = renderToStaticMarkup(
      createElement(PresetUsageDialog, {
        title: "IR slot 12",
        report: { irSlot: 12, users: ["Lead", "Rhythm"], blocked: ["Gone"], complete: false },
        onCancel: () => undefined,
      }),
    );
    expect(markup).toContain("Lead");
    expect(markup).toContain("Rhythm");
    expect(markup).toContain("Gone");
    expect(markup).toContain("could not be read");
    expect(markup).toContain("Close");
  });

  it("states plainly when no stored preset uses the entry", () => {
    const markup = renderToStaticMarkup(
      createElement(PresetUsageDialog, {
        title: "Capture 8",
        report: { captureNumber: 8, users: [], blocked: [], complete: true },
      }),
    );
    expect(markup).toContain("No stored preset uses it.");
    expect(markup).toContain("Capture 8");
  });
});
