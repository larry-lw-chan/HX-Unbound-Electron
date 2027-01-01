import { describe, expect, it } from "vitest";

import type { FloorReadiness, FloorRecord } from "../../src/domain/backend/live/floor/types";
import { buildFloorState } from "../../src/main/services/floor/FloorState";
import type { FloorStoreResult } from "../../src/main/services/floor/FloorStoreBuilder";
import { seenFromDone, seenFromStatus } from "../../src/main/services/floor/FloorSeen";

function readiness(overrides: Partial<FloorReadiness> = {}): FloorReadiness {
  return {
    ready: true,
    canRead: true,
    missing: [],
    tools: true,
    toolRoot: "/tools",
    contract: 2,
    python: true,
    liveJson: "/live.json",
    floorArt: true,
    usb: true,
    ...overrides,
  };
}

function store(overrides: Partial<FloorStoreResult> = {}): FloorStoreResult {
  return {
    store: {},
    packsNow: {
      gear: { base: "3d", overlay: null },
      captures: { count: 0, slots: {}, map: {} },
      scenes: { count: 1, ids: ["studio"], ids_sha: "scenes" },
      names: "helix",
      by: "test",
    },
    captures: 0,
    captureSetExpected: 0,
    capturesReady: true,
    captureSet: false,
    gearFolder: null,
    modelFolder: null,
    sceneIds: ["studio"],
    choice: "helix-3d",
    ...overrides,
  };
}

const manifest: FloorRecord = {
  packs: {
    gear: { base: "3d", overlay: null },
    captures: { count: 0, slots: {} },
    scenes: { count: 1, ids: ["studio"], ids_sha: "scenes" },
    names: "helix",
    by: "test",
  },
};

function state(seen: FloorRecord | null, overrides: Record<string, unknown> = {}) {
  return buildFloorState({
    settings: {},
    readiness: readiness(),
    store: store(),
    sent: null,
    seen,
    partial: false,
    restart: false,
    art: null,
    installed: { named: { installed: false }, plain: { installed: false }, captures: { installed: false } },
    launchedAt: 1000,
    ...overrides,
  });
}

describe("Floor Art pack state", () => {
  it("starts unread and allows a send once the store is assembled", () => {
    const page = state(null);
    expect(page.headline.key).toBe("never-read");
    expect(page.can_send).toBe(true);
    expect(page.rows.map((row) => row.id)).toEqual(["real-named", "real-plain", "3d", "capture-set", "scenes"]);
    expect(page.rows[2]?.floor).toMatchObject({ state: "unknown" });
  });

  it("reports a matching reading and a matching record as in step", () => {
    const seen: FloorRecord = {
      at: new Date().toISOString(),
      ok: true,
      store: true,
      manifest,
      matches_record: true,
      firmware: { artPacks: true, names: "helix", version: 1 },
    };
    const page = state(seen);
    expect(page.headline.key).toBe("in-step");
    expect(page.floor).toMatchObject({ source: "read", names: "helix" });
    expect(page.can_send).toBe(true);
  });

  it("does not claim a real-gear pack on the Floor when the reading has no gear overlay", () => {
    const seen: FloorRecord = {
      at: new Date().toISOString(),
      ok: true,
      store: true,
      manifest,
      matches_record: true,
      firmware: { artPacks: true, names: "helix", version: 1 },
    };
    const page = state(seen);
    expect(page.rows.find((row) => row.id === "real-named")?.floor).toMatchObject({ state: "not-on" });
    expect(page.rows.find((row) => row.id === "real-plain")?.floor).toMatchObject({ state: "not-on" });
    expect(page.rows.find((row) => row.id === "3d")?.floor).toMatchObject({ state: "on" });
  });

  it("surfaces not-connected and unsupported readings instead of claiming a match", () => {
    expect(state({ at: new Date().toISOString(), ok: false, why: "not-connected" }).headline.key).toBe("not-connected");
    expect(state({ at: new Date().toISOString(), ok: false, why: "unsupported" }).headline.key).toBe("unsupported");
  });

  it("requires the full capture art for a send and says so", () => {
    const page = state(null, {
      store: store({ captures: 1, captureSetExpected: 2, capturesReady: false }),
    });
    expect(page.headline.key).toBe("need-captures");
    expect(page.can_send).toBe(false);
    expect(page.captures_ready).toBe(false);
  });

  it("requires a real-gear pack before choosing it", () => {
    const page = state(null, {
      store: store({ choice: "real-named" }),
    });
    expect(page.headline.key).toBe("need-download");
    expect(page.can_send).toBe(false);
    const installed = state(null, {
      store: store({ choice: "real-named" }),
      installed: { named: { installed: true }, plain: { installed: false }, captures: { installed: false } },
    });
    expect(installed.headline.key).toBe("never-read");
  });

  it("marks a partial send as stopped and removes the restart note from partial state", () => {
    const page = state(null, { partial: true, restart: true });
    expect(page.headline.key).toBe("partial");
    expect(page.partial).toBe(true);
    expect(page.restart).toBe(false);
    expect(page.chip).toMatchObject({ key: "stopped" });
  });
});

describe("Floor reading normalization", () => {
  it("keeps a good status reading and turns unsupported firmware into a failed reading", () => {
    const good = seenFromStatus(
      {
        event: "status",
        via: "identify",
        store: true,
        manifest,
        firmware: { artPacks: true, names: "helix", version: 1 },
      },
      null,
    );
    expect(good).toMatchObject({ ok: true, manifest_state: "ok" });
    const bad = seenFromStatus({ event: "status", firmware: { artPacks: false } }, null);
    expect(bad).toMatchObject({ ok: false, why: "unsupported" });
  });

  it("turns a failed transfer into an error reading, not a claim", () => {
    const seen = seenFromStatus({ event: "error", message: "No Floor", why: "not-connected" }, null);
    expect(seen).toMatchObject({ ok: false, why: "not-connected", message: "No Floor" });
  });

  it("a finished send keeps the firmware from the previous reading", () => {
    const seen = seenFromDone(
      { event: "done", manifest, pictures: 1 },
      { at: "x", ok: true, firmware: { artPacks: true, names: "helix", version: 1 } },
    );
    expect(seen).toMatchObject({ ok: true, matches_record: true, store: true, manifest });
    expect(seen.firmware).toMatchObject({ artPacks: true, names: "helix", version: 1 });
  });
});
