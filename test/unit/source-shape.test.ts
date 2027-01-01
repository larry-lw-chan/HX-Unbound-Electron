import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

describe("source shape audit", () => {
  it("keeps code lines, methods and nesting within the recorded SPEC baseline", () => {
    const result = spawnSync(process.execPath, [resolve("scripts/audit-shape.mjs")], {
      cwd: resolve("."),
      encoding: "utf8",
    });
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
  }, 30_000);

  it("has no remaining code-line allowances", () => {
    const baseline = JSON.parse(readFileSync(resolve("config/shape-baseline.json"), "utf8")) as {
      lineBaseline?: string[];
    };
    expect(baseline.lineBaseline ?? []).toEqual([]);
  });
});

describe("stored-place UI wiring", () => {
  const source = (path: string): string => readFileSync(resolve(path), "utf8");

  it("renders the Save As / rename dialogs and the places ask notice", () => {
    const drawer = source("src/renderer/workbench/components/drawers/PresetDrawer.tsx");
    for (const piece of [
      "SaveAsDialog",
      "RenameDialog",
      '"renameSetlist"',
      '"rename"',
      '"paste"',
      '"insert"',
      '"move"',
    ])
      expect(drawer).toContain(piece);
    expect(source("src/renderer/workbench/components/WorkbenchView.tsx")).toContain("<PlaceNotice />");
    expect(source("src/renderer/workbench/services/ServerSnapshotStore.ts")).toContain("places:");
  });

  it("keeps the block picker catalog-driven with no family allowlist", () => {
    for (const file of ["InspectorPickItems.ts", "InspectorPickerModels.ts", "InspectorLookups.ts"]) {
      expect(source(`src/renderer/workbench/services/${file}`)).not.toContain("PLACEABLE_KEYS");
    }
    expect(source("src/renderer/workbench/services/InspectorPickItems.ts")).toContain("catalog.models || {}");
  });

  it("routes the catalog-family, defaults and snapshot-clipboard actions through the live dispatch", () => {
    const models = source("src/domain/backend/live/liveModels.ts");
    expect(models).toContain("FAMILY_KINDS");
    expect(models).not.toContain("PLACEABLE_KEYS");
    const dispatch = source("src/domain/backend/live/liveActionDispatch.ts");
    expect(dispatch).toContain('name === "defaults"');
    expect(dispatch).toContain('name === "edit"');
  });

  it("answers every places action through the service and the parity port", () => {
    const service = source("src/main/services/floor/PresetPlaceService.ts");
    for (const what of ["read", "copy", "paste", "insert", "move", "saveAs", "rename", "renameSetlist", "go", "cancel"])
      expect(service).toContain(`"${what}"`);
    expect(source("src/main/services/floor/PlaceParityPort.ts")).toContain('name !== "places"');
    expect(source("src/domain/backend/live/liveParityDispatch.ts")).toContain("places: isPlacesRequest");
  });
});
