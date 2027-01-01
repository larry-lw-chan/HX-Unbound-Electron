import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  liveLookChip,
  liveLookCloseWarning,
  liveLookTakesChanges,
} from "../../src/domain/backend/floorlook/liveLookState";
import type { LookState } from "../../src/shared/types/floorLookLive";
import { emptySnapshot, reduceServerSnapshot } from "../../src/renderer/workbench/services/ServerSnapshotStore";
import { FloorLookService } from "../../src/renderer/workbench/services/FloorLookService";
import type { FloorLookDeps } from "../../src/renderer/workbench/services/FloorLookContext";
import LiveLookChip from "../../src/renderer/workbench/components/floor-parity/LiveLookChip";

function look(status: LookState["status"], extra: Partial<LookState> = {}): LookState {
  return { record: null, saved: null, live: null, status, bridge: "available", ...extra };
}

function service(lookState: LookState | null): FloorLookService {
  return new FloorLookService({ server: { liveLook: lookState } } as unknown as FloorLookDeps);
}

describe("live look chip words", () => {
  it("says nothing when live look is off and reads while the state is read", () => {
    expect(liveLookChip(null)).toBeNull();
    expect(liveLookChip(look("off"))).toBeNull();
    expect(liveLookChip(look("reading"))).toMatchObject({
      tone: "wait",
      lead: "Reading your Floor’s look",
    });
  });

  it("shows saving, up to date, unsaved and the unavailable reason", () => {
    expect(liveLookChip(look("onFloorSaving"))).toEqual({ tone: "ok", lead: "On your Floor", rest: "saving" });
    expect(liveLookChip(look("upToDate"))).toEqual({ tone: "ok", lead: "Floor up to date" });
    expect(liveLookChip(look("unsaved"))).toMatchObject({ tone: "wait", lead: "Not on your Floor yet" });
    expect(liveLookChip(look("unavailable", { reason: "The link was lost." }))).toEqual({
      tone: "warn",
      lead: "Live look unavailable",
      rest: "The link was lost.",
    });
  });

  it("warns before closing with an unsaved look change only", () => {
    expect(liveLookCloseWarning(look("onFloorSaving"))).toContain("not saved on the Floor yet");
    expect(liveLookCloseWarning(look("unsaved"))).toContain("not saved on the Floor yet");
    expect(liveLookCloseWarning(look("upToDate"))).toBeNull();
    expect(liveLookCloseWarning(look("off"))).toBeNull();
    expect(liveLookCloseWarning(null)).toBeNull();
  });

  it("takes look changes over the live path only while live look runs", () => {
    expect(liveLookTakesChanges(look("reading"))).toBe(true);
    expect(liveLookTakesChanges(look("onFloorSaving"))).toBe(true);
    expect(liveLookTakesChanges(look("upToDate"))).toBe(true);
    expect(liveLookTakesChanges(look("off"))).toBe(false);
    expect(liveLookTakesChanges(look("unavailable"))).toBe(false);
    expect(liveLookTakesChanges(null)).toBe(false);
  });
});

describe("live look in the workbench store and service", () => {
  it("keeps the live look state from the liveLook message in the server snapshot", () => {
    expect(emptySnapshot(true).liveLook).toBeNull();
    const state = look("onFloorSaving", { record: { scene: "A" } });
    const snapshot = reduceServerSnapshot(emptySnapshot(true), { type: "liveLook", look: state });
    expect(snapshot.liveLook).toEqual(state);
    expect(reduceServerSnapshot(snapshot, { type: "liveLook", look: null }).liveLook).toBeNull();
  });

  it("exposes the chip, close warning and live path of the snapshot state", () => {
    const saving = service(look("onFloorSaving"));
    expect(saving.liveLookChangeLive()).toBe(true);
    expect(saving.liveLookChip()).toMatchObject({ lead: "On your Floor", rest: "saving" });
    expect(saving.liveLookCloseWarning()).toContain("not saved on the Floor yet");
    const ready = service(look("upToDate"));
    expect(ready.liveLookCloseWarning()).toBeNull();
    expect(ready.liveLookChip()).toMatchObject({ lead: "Floor up to date" });
    const off = service(null);
    expect(off.liveLookChip()).toBeNull();
    expect(off.liveLookChangeLive()).toBe(false);
  });

  it("renders the chip with its words and reason, and nothing when off", () => {
    const saving = renderToStaticMarkup(createElement(LiveLookChip, { look: look("onFloorSaving") }));
    expect(saving).toContain("On your Floor");
    expect(saving).toContain("saving");
    expect(saving).toContain('role="status"');
    const unavailable = renderToStaticMarkup(
      createElement(LiveLookChip, {
        look: look("unavailable", { reason: "This firmware does not support live look." }),
      }),
    );
    expect(unavailable).toContain("Live look unavailable");
    expect(unavailable).toContain("This firmware does not support live look.");
    expect(renderToStaticMarkup(createElement(LiveLookChip, { look: look("off") }))).toBe("");
  });
});
