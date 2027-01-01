// Builds the offline demo's catalog from HX Edit 3.82's res files and the renderer's own picture folders. The pure
// focusCatalog, model-load and NUL-cleaning helpers do the shaping; this host module only reads files and scans folders.

import fs from "node:fs/promises";
import path from "node:path";

import {
  focusCatalog,
  isRecord,
  loadMessagePack,
  modelLoads,
  modelStereoLoads,
  type FocusCatalog,
  type FocusHost,
} from "../../domain/backend/catalog";
import { parseIconRules, pickerGroups, type IconRules } from "../../domain/backend/library";
import { localizeAssetUrls } from "../../domain/backend";
import type { DemoSessionOptions, SessionCatalog } from "../../domain/backend";
import type { UnknownRecord } from "../../domain/backend/catalog";
import { buildScenes, chooseArtFolders } from "./DemoCatalogArt";
import { listFiles, readJson, readJsonOptional } from "./DemoCatalogFiles";
import type { DemoCatalogInput, LoadedDemoCatalog } from "./DemoCatalogTypes";

export type { DemoCatalogInput, LoadedDemoCatalog };

const CAPTURE_TABS: Readonly<Record<string, readonly string[]>> = {
  Amp: ["NAM Amp", "NAM Amp + cab"],
  Preamp: ["NAM Amp"],
  Cab: ["NAM Cab"],
  Distortion: ["NAM Pedal"],
  Dynamics: ["NAM Pedal"],
};

/** Implements the `captureIconIds` helper in the demo catalog loader module. */
function captureIconIds(manifest: unknown): string[] {
  if (!isRecord(manifest) || !Array.isArray(manifest.icons)) return [];
  return manifest.icons
    .filter((icon): icon is UnknownRecord => isRecord(icon) && typeof icon.id === "string")
    .map((icon) => String(icon.id));
}

/** Implements the `captureRules` helper in the demo catalog loader module. */
function captureRules(manifest: unknown): IconRules | undefined {
  if (!isRecord(manifest) || !Array.isArray(manifest.icons)) return undefined;
  try {
    return parseIconRules(manifest);
  } catch {
    return undefined;
  }
}

/** Formats the names. */
function formatNames(spec: unknown): string[] {
  const format = isRecord(spec) && Array.isArray(spec.format) ? spec.format : [];
  return format.map((name) => String(name));
}

/** Implements the `routeNames` helper in the demo catalog loader module. */
function routeNames(controls: unknown): { inputs: string[]; outputs: string[]; ledColors: string[] } {
  const source = isRecord(controls) ? controls : {};
  return {
    inputs: formatNames(source.input_type),
    outputs: formatNames(source.output_type),
    ledColors: formatNames(source.footswitchLED),
  };
}

/** Implements the `iconsOf` helper in the demo catalog loader module. */
function iconsOf(value: unknown): unknown {
  return isRecord(value) ? value : {};
}

/** Implements the `modelAssets` helper in the demo catalog loader module. */
async function modelAssets(
  folders: Partial<Record<FocusHost, string>>,
  rendererRoot: string,
): Promise<{
  renders: unknown;
  modelPictures: ReadonlySet<string>;
  fullPictures: ReadonlySet<string>;
  realGearPictures: ReadonlySet<string>;
}> {
  const renders = await readJsonOptional(path.join(rendererRoot, "static", "img", "helix_model_icons", "icons.json"));
  return {
    renders: iconsOf(renders),
    modelPictures: new Set(await listFiles(folders.models)),
    fullPictures: new Set(await listFiles(folders.full)),
    realGearPictures: new Set(await listFiles(folders.realgear)),
  };
}

/** Implements the `assembleCatalog` helper in the demo catalog loader module. */
function assembleCatalog(focus: FocusCatalog, definitions: unknown, controls: unknown): SessionCatalog {
  const catalog = {
    ...focus,
    loads: modelLoads(definitions),
    loadsStereo: modelStereoLoads(definitions),
    ...routeNames(controls),
    captureTabs: Object.fromEntries(Object.entries(CAPTURE_TABS).map(([key, value]) => [key, [...value]])),
  } as unknown as SessionCatalog;
  return localizeAssetUrls(catalog) as SessionCatalog;
}

/** Reads the catalog resources. */
async function readCatalogResources(resources: string): Promise<{
  definitions: unknown;
  tree: unknown;
  controls: unknown;
}> {
  const definitions = loadMessagePack(await fs.readFile(path.join(resources, "HelixModelDefs.bin")), {
    cleanStrings: true,
  });
  const tree = loadMessagePack(await fs.readFile(path.join(resources, "HX_ModelCatalog.bin")), { cleanStrings: true });
  const controls = await readJson(path.join(resources, "HelixControls.json"));
  return { definitions, tree, controls };
}

/** Returns the session options, sharing the loaded settings record with the session so a later save keeps every choice. */
function sessionOptions(captureManifest: unknown, settings: unknown): DemoSessionOptions {
  const rules = captureRules(captureManifest);
  return {
    settings: isRecord(settings) ? settings : {},
    pictures: {},
    ...(rules ? { iconRules: rules, pickerGroups: pickerGroups(rules) } : {}),
  };
}

/** The catalog, session options and asset folders the TypeScript demo runs on. */
export async function loadDemoCatalog(input: DemoCatalogInput): Promise<LoadedDemoCatalog> {
  const resources = path.resolve(input.resources);
  const rendererRoot = path.resolve(input.rendererRoot);
  const images = path.join(rendererRoot, "static", "img");
  const focus = path.join(images, "focus_backgrounds");
  const { definitions, tree, controls } = await readCatalogResources(resources);
  const captureManifest = await readJsonOptional(path.join(images, "nam_capture_icons", "icons.json"));
  const captureIcons = captureIconIds(captureManifest);
  const art = await chooseArtFolders(input, images, focus, captureIcons);
  const assets = await modelAssets(art.folder, rendererRoot);
  const scenes = await buildScenes(focus, art.folder);
  const built = focusCatalog({
    definitions,
    tree,
    controls,
    icons: assets.renders,
    settings: input.settings,
    folders: art.folder,
    modelPictures: assets.modelPictures,
    fullPictures: assets.fullPictures,
    realGearPictures: assets.realGearPictures,
    scenes,
    captureIcons,
  });
  return {
    catalog: assembleCatalog(built, definitions, controls),
    options: sessionOptions(captureManifest, input.settings),
    folders: art.folder,
  };
}
