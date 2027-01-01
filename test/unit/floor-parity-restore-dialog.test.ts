import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import RestoreDialog from "../../src/renderer/workbench/components/floor-parity/RestoreDialog";

describe("restore preview dialog", () => {
  it("shows the chosen parts and differing units by name", () => {
    const markup = renderToStaticMarkup(
      createElement(RestoreDialog, {
        preview: {
          parts: ["presets", "settings"],
          units: [
            { kind: "preset", name: "Lead", setlist: 0, number: 0, expected: null, target: "x", state: "write" },
            {
              kind: "setting",
              name: "Tempo",
              identifier: "15",
              expected: "100",
              target: "120",
              state: "skipped",
              reason: "on-the-floor",
            },
            { kind: "ir", name: "Cab", slot: 1, expected: "a", target: "a", state: "unchanged" },
          ],
        },
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(markup).toContain("Presets with setlist names");
    expect(markup).toContain("Settings");
    expect(markup).toContain("Lead");
    expect(markup).toContain("will change");
    expect(markup).toContain("Tempo");
    expect(markup).toContain("on-the-floor");
    expect(markup).not.toContain("Cab");
    expect(markup).toContain("Restore");
    expect(markup).toContain("Cancel");
  });
});
