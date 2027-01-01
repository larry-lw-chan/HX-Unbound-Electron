import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import CommandCenterView from "../../src/renderer/workbench/components/floor-parity/CommandCenterView";
import FavoritesPanel from "../../src/renderer/workbench/components/floor-parity/FavoritesPanel";
import GlobalEqView from "../../src/renderer/workbench/components/floor-parity/GlobalEqView";

describe("command center view", () => {
  it("renders the positions with their fields and the copy-all / clear-all / undo / redo / save controls", () => {
    const sources = Array.from({ length: 24 }, (_, index) => ({
      index: index + 1,
      source: index + 1,
      type: index === 0 ? 3 : 0,
      label: index === 1 ? "Drive" : "",
      value: index === 1 ? 5 : undefined,
      readOnly: index === 1,
    }));
    const markup = renderToStaticMarkup(
      createElement(CommandCenterView, {
        view: {
          connected: true,
          preset: "Lead",
          sources,
          types: {},
          colors: ["Red"],
          labelLongest: 5,
          copiedAll: true,
        },
      }),
    );
    expect(markup).toContain("Command Center");
    expect(markup).toContain("Lead");
    expect(markup.match(/cc-row/g)).toHaveLength(24);
    expect(markup).toContain("Drive");
    expect(markup).toContain('readOnly=""');
    expect(markup).toContain("Copy All");
    expect(markup).toContain("Paste All");
    expect(markup).toContain("Clear All");
    expect(markup).toContain("Undo");
    expect(markup).toContain("Red");
  });
});

describe("global eq view", () => {
  it("renders the bypass, mid gain and every band with undo/redo/save", () => {
    const markup = renderToStaticMarkup(
      createElement(GlobalEqView, { state: { on: true, midGain: 2, midGainMost: 12, values: [0, 1, 2, 3, 4] } }),
    );
    expect(markup).toContain("Global EQ");
    expect(markup).toContain("Mid gain");
    expect(markup.match(/geq-band/g)).toHaveLength(5);
    expect(markup).toContain("Band 5");
    expect(markup).toContain("checked");
    expect(markup).toContain("Undo");
    expect(markup).toContain("Redo");
    expect(markup).toContain("Save");
  });
});

describe("favorites panel", () => {
  it("lists the saved favourites with use, copy, move and delete", () => {
    const markup = renderToStaticMarkup(
      createElement(FavoritesPanel, {
        view: {
          list: [
            { number: 1, name: "Lead Delay", category: "Delay" },
            { number: 2, name: "Amp", category: "Amp" },
          ],
          block: null,
          place: null,
          by: "device",
          irs: [],
          copied: "Lead Delay",
        },
      }),
    );
    expect(markup).toContain("Favorites");
    expect(markup).toContain("Lead Delay");
    expect(markup).toContain("Amp");
    expect(markup).toContain("copied: Lead Delay");
    expect(markup).toContain("Use");
    expect(markup).toContain("Delete");
    expect(markup).toContain("Sort by Name");
  });

  it("says plainly when there are no favourites", () => {
    const markup = renderToStaticMarkup(
      createElement(FavoritesPanel, {
        view: { list: [], block: null, place: null, by: "device", irs: [], copied: null },
      }),
    );
    expect(markup).toContain("No favorites yet.");
  });
});
