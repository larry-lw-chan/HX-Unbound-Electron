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
    expect(dispatch).toContain('name === "commandCenter"');
    expect(dispatch).toContain('name === "geq"');
    expect(dispatch).toContain('name === "favourites"');
  });

  it("wires the aux panels into the Workbench overlays and the menu", () => {
    const page = source("src/renderer/workbench/WorkbenchPage.tsx");
    expect(page).toContain("<AuxOverlay />");
    const overlay = source("src/renderer/workbench/components/floor-parity/AuxOverlay.tsx");
    for (const piece of ['ask("commandCenter"', 'ask("geq"', 'ask("favourites"']) expect(overlay).toContain(piece);
    const events = source("src/renderer/workbench/WorkbenchFacadeEvents.ts");
    expect(events).toContain('action === "commandCenter"');
    expect(events).toContain("setAuxPanel");
    const menu = source("src/main/app/MenuBuilder.ts");
    for (const label of ["Command Center…", "Global EQ…", "Favorites…"]) expect(menu).toContain(label);
  });

  it("keeps the parity module layout assertions current", () => {
    const modules: [string, string][] = [
      ["src/domain/backend/flooraux/commandCenter.ts", "emptyCommandCenter"],
      ["src/domain/backend/flooraux/geq.ts", "emptyGlobalEq"],
      ["src/domain/backend/flooraux/favourites.ts", "findFavourite"],
      ["src/domain/backend/floorfiles/favFile.ts", "decodeFavouriteFile"],
      ["src/domain/backend/updates/releaseFeed.ts", "approvedReleaseUrl"],
      ["src/domain/backend/floorlook/liveLookState.ts", "beginLiveLook"],
      ["src/domain/backend/firmware/captureVersionPlaces.ts", "CAPTURE_VERSION_PLACES"],
      ["src/domain/backend/firmware/ampNumbers.ts", "buildAmpNumbers"],
      ["src/domain/backend/tone3000/toneViewPolicy.ts", "toneViewNavigation"],
      ["src/main/services/UpdateService.ts", "UpdateService"],
      ["src/main/services/floor/AmpNumberService.ts", "planAmpSend"],
      ["src/main/workers/LiveWorkerUpdates.ts", "checkUpdatesAnswer"],
    ];
    for (const [path, symbol] of modules) expect(source(path)).toContain(symbol);
  });

  it("routes the aux views and gates the aux tools on a current Floor", () => {
    const store = source("src/renderer/workbench/services/ServerSnapshotStore.ts");
    for (const piece of ["favourites:", "commandCenter:", "geq:"]) expect(store).toContain(piece);
    expect(source("src/domain/backend/firmware/capabilities.ts")).toContain("auxSupport");
    expect(source("src/renderer/workbench/components/WorkbenchView.tsx")).toContain("UpdateDialog");
  });

  it("routes capture and IR removal through the whole-library dependency guard", () => {
    const clear = source("src/main/services/LiveSlotClearActions.ts");
    expect(clear).toContain("dependencyGuard");
    expect(clear).toContain("guard.ir");
    expect(source("src/main/services/LiveSlotVersionActions.ts")).toContain("dependencyGuard.capture");
    expect(source("src/main/services/floor/CaptureStoreService.ts")).toContain("checkRemoval");
    const guard = source("src/main/services/floor/PresetDependencyGuard.ts");
    expect(guard).toContain("PresetUsageScan");
    expect(guard).toContain("captureRemoval");
  });

  it("answers every places action through the service and the parity port", () => {
    const service = source("src/main/services/floor/PresetPlaceService.ts");
    for (const what of ["read", "copy", "paste", "insert", "move", "saveAs", "rename", "renameSetlist", "go", "cancel"])
      expect(service).toContain(`"${what}"`);
    expect(source("src/main/services/floor/PlaceParityPort.ts")).toContain('name !== "places"');
    expect(source("src/domain/backend/live/liveParityDispatch.ts")).toContain("places: isPlacesRequest");
  });
});
