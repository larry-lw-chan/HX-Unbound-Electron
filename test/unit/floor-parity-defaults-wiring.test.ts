import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { LiveSessionService } from "../../src/domain/backend/live";
import { openLiveDefaults } from "../../src/main/workers/LiveDefaultsWiring";

describe("live user-defaults wiring", () => {
  it("loads, persists and exposes the PC's per-model defaults through the session port", async () => {
    const folder = mkdtempSync(join(tmpdir(), "hx-live-defaults-"));
    const first = { ports: {} } as unknown as LiveSessionService;
    await openLiveDefaults(first, folder);
    expect(first.ports.defaults?.list()).toEqual([]);
    await first.ports.defaults?.save({ primaryModel: "HD2_AmpTest" }, { Boost: 0.5 });
    expect(first.ports.defaults?.get({ primaryModel: "HD2_AmpTest" })).toEqual({ Boost: 0.5 });
    const second = { ports: {} } as unknown as LiveSessionService;
    await openLiveDefaults(second, folder);
    expect(second.ports.defaults?.list()).toEqual([{ key: { primaryModel: "HD2_AmpTest" }, values: { Boost: 0.5 } }]);
    await second.ports.defaults?.forget({ primaryModel: "HD2_AmpTest" });
    expect(second.ports.defaults?.list()).toEqual([]);
    rmSync(folder, { recursive: true, force: true });
  });
});
