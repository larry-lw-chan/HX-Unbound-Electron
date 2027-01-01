import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import UpdateDialog from "../../src/renderer/workbench/components/floor-parity/UpdateDialog";

describe("check for updates dialog", () => {
  it("shows the release text, notes and its approved pages", () => {
    const markup = renderToStaticMarkup(
      createElement(UpdateDialog, {
        result: {
          current: "1.2.0",
          available: true,
          text: "HX Edit Unbound 1.3.0 is available (you have 1.2.0).",
          detail: "Release notes body",
          pages: [
            {
              label: "HX Edit Unbound 1.3.0",
              url: "https://github.com/larry-lw-chan/HX-Unbound-Electron/releases/tag/v1.3.0",
            },
          ],
        },
        onOpenPage: () => undefined,
        onClose: () => undefined,
      }),
    );
    expect(markup).toContain("HX Edit Unbound 1.3.0 is available");
    expect(markup).toContain("Release notes body");
    expect(markup).toContain("HX Edit Unbound 1.3.0");
    expect(markup).toContain("Check for Updates");
    expect(markup).toContain("Close");
  });

  it("states the failure and the current version when the check could not read the feed", () => {
    const markup = renderToStaticMarkup(
      createElement(UpdateDialog, {
        result: {
          current: "1.2.0",
          available: false,
          text: "",
          detail: "",
          pages: [],
          error: "The update check could not reach the release feed: ENOTFOUND",
        },
      }),
    );
    expect(markup).toContain("You have HX Edit Unbound 1.2.0.");
    expect(markup).toContain("ENOTFOUND");
  });
});
