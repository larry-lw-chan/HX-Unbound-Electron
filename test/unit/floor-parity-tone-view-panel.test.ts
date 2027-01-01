import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ToneViewPanel, {
  TONE_VIEW_SITE,
  toneViewElementBounds,
} from "../../src/renderer/workbench/components/floor-parity/ToneViewPanel";
import { toneViewNavigation } from "../../src/domain/backend/tone3000/toneViewPolicy";
import { emptySnapshot, reduceServerSnapshot } from "../../src/renderer/workbench/services/ServerSnapshotStore";

describe("in-app TONE3000 entry and view state", () => {
  it("offers the in-app entry when closed and the close action when open", () => {
    const closed = renderToStaticMarkup(createElement(ToneViewPanel, { state: null }));
    expect(closed).toContain("TONE3000 in this app");
    expect(closed).toContain("Open TONE3000 in this app");
    expect(closed).toContain("Browse TONE3000 over the Workbench");
    const open = renderToStaticMarkup(
      createElement(ToneViewPanel, { state: { open: true, bounds: { x: 0, y: 0, width: 100, height: 100 } } }),
    );
    expect(open).toContain("TONE3000 is open over the Workbench.");
    expect(open).toContain("Close TONE3000");
  });

  it("opens an allowed TONE3000 page and converts the reported rectangle to whole pixels", () => {
    expect(toneViewNavigation(TONE_VIEW_SITE).allowed).toBe(true);
    expect(toneViewElementBounds({ left: 1.4, top: 2.6, width: 100.4, height: 50.2 })).toEqual({
      x: 1,
      y: 3,
      width: 100,
      height: 50,
    });
  });

  it("keeps the tone view open state in the server snapshot", () => {
    const view = { open: true, bounds: { x: 4, y: 8, width: 300, height: 200 } };
    const snapshot = reduceServerSnapshot(emptySnapshot(true), { type: "toneView", toneView: view });
    expect(snapshot.toneView).toEqual(view);
    expect(
      reduceServerSnapshot(snapshot, { type: "toneView", toneView: { open: false, bounds: null } }).toneView,
    ).toEqual({
      open: false,
      bounds: null,
    });
  });
});
