import { describe, expect, it } from "vitest";

import {
  floorGearName,
  gearDisplayName,
  realGearName,
  realGearNamesChosen,
  REAL_GEAR_NAMES,
} from "../../src/domain/backend/catalog/realGearNames";
import type { ServerSnapshot } from "../../src/renderer/workbench/services/ServerSnapshotStore";
import { BlockFactsService } from "../../src/renderer/workbench/services/BlockFactsService";
import type { Block } from "../../src/shared/types/preset";

describe("real gear names", () => {
  it("maps HX Edit symbols to the real gear name and the Floor's own name", () => {
    expect(realGearName("HD2_AmpA30FawnBrt")).toBe("Vox AC30 Fawn B");
    expect(floorGearName("HD2_AmpA30FawnBrt")).toBe("A30 Fawn Brt");
    expect(realGearName("HD2_NoSuchModel")).toBeNull();
    expect(floorGearName(undefined)).toBeNull();
    expect(Object.keys(REAL_GEAR_NAMES).length).toBe(533);
  });

  it("shows the real name only when the real names choice is on", () => {
    expect(gearDisplayName("HD2_AmpA30FawnBrt", "A30 Fawn Brt", "helix")).toBe("A30 Fawn Brt");
    expect(gearDisplayName("HD2_AmpA30FawnBrt", "A30 Fawn Brt", "real")).toBe("Vox AC30 Fawn B");
    expect(gearDisplayName("HD2_NoSuchModel", "HX Name", "real")).toBe("HX Name");
    expect(realGearNamesChosen({ realNames: true })).toBe(true);
    expect(realGearNamesChosen({ realNames: "true" })).toBe(false);
    expect(realGearNamesChosen(null)).toBe(false);
  });

  it("uses the real name in the Workbench model facts when the setting is on", () => {
    const server = (realNames: boolean) =>
      ({
        options: { realNames },
        catalog: { models: { HD2_AmpA30FawnBrt: { name: "A30 Fawn Brt" } } },
      }) as unknown as ServerSnapshot;
    const block = { model: "HD2_AmpA30FawnBrt" } as Block;
    expect(new BlockFactsService(server(true)).model(block).name).toBe("Vox AC30 Fawn B");
    expect(new BlockFactsService(server(false)).model(block).name).toBe("A30 Fawn Brt");
  });
});
