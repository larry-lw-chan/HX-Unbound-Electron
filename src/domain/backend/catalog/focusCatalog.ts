// The catalog tree focus_view.catalog() assembles for the Focus view. Filesystem and image probing are
// inputs here: decoded model definitions, decoded catalog tree, parsed controls/icons and the host's
// existing picture names. The output is the same shape the Python page receives.

import { isRecord, type UnknownRecord } from "./catalogRecord";
import {
  basename,
  CATEGORY_LABEL_KEYS,
  controlRules,
  focusAssignment,
  modelParameters,
  NAM_KINDS,
  NAM_TINT,
  NEUTRAL,
  pictureUrl,
  tint,
  type FocusAssignment,
  type FocusHost,
  type ModelParameter,
} from "./focusParameters";
import { addCaptureGallery, capturePicturesOf, type FocusPicture } from "./focusPictures";
import { modelRenderEntries } from "./namModelDefinitions";
import { NAM_ENGINES, realGearPictureName } from "./namCatalog";
import { gearDisplayName, realGearNamesChosen } from "./realGearNames";

export interface FocusCatalogInput {
  /** Decoded HelixModelDefs.bin with cleaned strings. */
  definitions: unknown;
  /** Decoded HX_ModelCatalog.bin with cleaned strings. */
  tree: unknown;
  controls: unknown;
  /** Parsed icons.json ({icons: {picture: {render, full}}}). */
  icons: unknown;
  settings?: unknown;
  /** Art folders that exist on this machine, keyed like focus_view's host names. */
  folders: Partial<Record<FocusHost, string>>;
  modelPictures: ReadonlySet<string>;
  fullPictures: ReadonlySet<string>;
  realGearPictures: ReadonlySet<string>;
  /** The backgrounds known to the page, as focus_view.scenes() builds them. */
  scenes: Record<string, UnknownRecord>;
  captureIcons?: readonly string[];
}

interface FocusModel {
  name: string;
  category: string;
  key: string;
  tint: number[];
  pictures: string[];
  picture: string | null;
  scene: string | null;
  params: ModelParameter[];
  bypass: boolean;
  stereo: boolean;
}

interface FocusListShelf {
  name: string;
  models: string[];
}

interface FocusList {
  name: string;
  tint: number[];
  folders: FocusListShelf[];
}

export interface FocusCatalog {
  models: Record<string, FocusModel>;
  controls: Record<string, UnknownRecord>;
  scenes: Record<string, UnknownRecord>;
  captures: { pictures: string[] };
  nam: string[];
  lists: FocusList[];
  pictures: Record<string, FocusPicture>;
  nam_kinds: { name: string; gears: string[] }[];
}

const PICTURE_ID = /^(?:model|capture):[A-Za-z0-9_. -]{1,80}$/;

/** Implements the `nameOf` helper in the focus catalog module. */
function nameOf(record: UnknownRecord): string {
  const name = record.name;
  return typeof name === "string" ? name : String(name || "");
}

/** Implements the `categoriesOf` helper in the focus catalog module. */
function categoriesOf(tree: UnknownRecord): UnknownRecord[] {
  return Array.isArray(tree.categories) ? tree.categories.filter(isRecord) : [];
}

/** Implements the `foldersOf` helper in the focus catalog module. */
function foldersOf(category: UnknownRecord): UnknownRecord[] {
  const subcategories = Array.isArray(category.subcategories) ? category.subcategories.filter(isRecord) : [];
  return subcategories.length > 0 ? subcategories : [category];
}

/** Implements the `listedModels` helper in the focus catalog module. */
function listedModels(
  categories: readonly UnknownRecord[],
): Map<unknown, { category: UnknownRecord; entry: UnknownRecord }> {
  const listed = new Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>();
  for (const category of categories) {
    const name = nameOf(category);
    if (name === "Favorites" || name === "Connected Devices" || name.startsWith("NAM ")) continue;
    const subcategories = Array.isArray(category.subcategories) ? category.subcategories.filter(isRecord) : [];
    for (const folder of [category, ...subcategories]) {
      addListedFolder(listed, category, folder);
    }
  }
  return listed;
}

/** Adds the listed folder. */
function addListedFolder(
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
  category: UnknownRecord,
  folder: UnknownRecord,
): void {
  if (!Array.isArray(folder.models)) return;
  for (const entry of folder.models) {
    if (!isRecord(entry) || !entry.id || listed.has(entry.id)) continue;
    listed.set(entry.id, { category, entry });
  }
}

/** Implements the `sceneFor` helper in the focus catalog module. */
function sceneFor(key: string, assignment: FocusAssignment, scenes: Record<string, UnknownRecord>): string | null {
  const own = Object.prototype.hasOwnProperty.call(assignment.category, key)
    ? assignment.category[key]
    : assignment.default;
  if (typeof own === "string" && Object.prototype.hasOwnProperty.call(scenes, own)) return own;
  return Object.prototype.hasOwnProperty.call(scenes, assignment.default) ? assignment.default : null;
}

/** Implements the `picturesOf` helper in the focus catalog module. */
function picturesOf(
  image: string,
  render: { render?: string; full?: string } | undefined,
  input: FocusCatalogInput,
): string[] {
  const pictures: string[] = [];
  if (render && render.render !== undefined && input.folders.realgear) {
    const real = realGearPictureName(render.render);
    if (real && input.realGearPictures.has(real)) pictures.push(pictureUrl("realgear", real));
  }
  if (render && render.full !== undefined && input.folders.full) {
    const full = basename(render.full);
    if (full && input.fullPictures.has(full)) pictures.push(pictureUrl("full", full));
  }
  if (image && !image.startsWith("icon-") && input.folders.models && input.modelPictures.has(image)) {
    pictures.push(pictureUrl("models", image));
  }
  return pictures;
}

/** Implements the `modelEntry` helper in the focus catalog module. */
function modelEntry(
  symbol: string,
  model: UnknownRecord,
  found: { category: UnknownRecord; entry: UnknownRecord },
  input: FocusCatalogInput,
  renders: ReturnType<typeof modelRenderEntries>,
  assignment: FocusAssignment,
  used: Set<string>,
  gallery: Record<string, FocusPicture>,
  namEngines: ReadonlySet<string>,
): FocusModel {
  const { category, entry } = found;
  const nam = namEngines.has(symbol);
  const label = nam ? "NAM" : nameOf(category);
  const key = nam ? "amp" : (CATEGORY_LABEL_KEYS[label] ?? "");
  const image = typeof entry.image === "string" ? entry.image : String(entry.image || "");
  const pictures = picturesOf(image, renders[image], input);
  const params = modelParameters(model, entry.params, input.controls);
  for (const param of params) used.add(param.display);
  const choice = realGearNamesChosen(input.settings) ? "real" : "helix";
  const title = gearDisplayName(symbol, String(entry.name || model.name || symbol).trim(), choice);
  const own = pictures.length > 0 && PICTURE_ID.test(`model:${image}`) ? `model:${image}` : null;
  if (own !== null && !nam && !Object.prototype.hasOwnProperty.call(gallery, own)) {
    gallery[own] = { name: title, group: label, urls: [...pictures] };
  }
  const modelParams = Array.isArray(model.params) ? model.params : [];
  /** Checks the `hasParam` condition. */
  const hasParam = (id: string): boolean => modelParams.some((param) => isRecord(param) && param.symbolicID === id);
  return {
    name: title,
    category: label,
    key,
    tint: nam ? [...NAM_TINT] : Object.keys(category).length > 0 ? tint(category.color) : [...NEUTRAL],
    pictures,
    picture: own,
    scene: sceneFor(key, assignment, input.scenes),
    params,
    bypass: hasParam("@enabled"),
    stereo: hasParam("@stereo"),
  };
}

/** Builds the models. */
function buildModels(
  definitions: readonly unknown[],
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
  input: FocusCatalogInput,
  renders: ReturnType<typeof modelRenderEntries>,
  assignment: FocusAssignment,
  used: Set<string>,
  gallery: Record<string, FocusPicture>,
  namEngines: ReadonlySet<string>,
): Record<string, FocusModel> {
  const models: Record<string, FocusModel> = {};
  for (const model of definitions) {
    if (!isRecord(model) || !model.symbolicID) continue;
    const found = listed.get(model.symbolicID) ?? { category: {}, entry: {} };
    const symbol = String(model.symbolicID);
    models[symbol] = modelEntry(symbol, model, found, input, renders, assignment, used, gallery, namEngines);
  }
  return models;
}

/** Builds the lists. */
function buildLists(
  categories: readonly UnknownRecord[],
  models: Record<string, FocusModel>,
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
  namEngines: ReadonlySet<string>,
): FocusList[] {
  const lists: FocusList[] = [];
  const skipped = ["None", "Favorites", "Connected Devices", "Input", "Output", "Split", "Merge"];
  for (const category of categories) {
    const name = nameOf(category);
    if (skipped.includes(name) || name.startsWith("NAM ")) continue;
    const folders = foldersOf(category);
    const tiles = tilesOf(folders);
    const shelves = shelvesOf(category, folders, tiles, listed, models, namEngines);
    if (shelves.length > 0) lists.push({ name, tint: tint(category.color), folders: shelves });
  }
  return lists;
}

/** Implements the `folderTiles` helper in the focus catalog module. */
function folderTiles(folder: UnknownRecord): Map<unknown, UnknownRecord> {
  const byId = new Map<unknown, UnknownRecord>();
  for (const entry of Array.isArray(folder.models) ? folder.models : []) {
    if (isRecord(entry) && entry.id) byId.set(entry.id, entry);
  }
  return byId;
}

/** Implements the `tilesOf` helper in the focus catalog module. */
function tilesOf(folders: readonly UnknownRecord[]): Map<unknown, Map<unknown, UnknownRecord>> {
  const tiles = new Map<unknown, Map<unknown, UnknownRecord>>();
  for (const folder of folders) tiles.set(folder.id, folderTiles(folder));
  return tiles;
}

/** Implements the `shelfSymbols` helper in the focus catalog module. */
function shelfSymbols(
  folder: UnknownRecord,
  tiles: Map<unknown, Map<unknown, UnknownRecord>>,
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
  models: Record<string, FocusModel>,
  namEngines: ReadonlySet<string>,
): string[] {
  const symbols: string[] = [];
  for (const entry of Array.isArray(folder.models) ? folder.models : []) {
    if (!isRecord(entry) || !entry.id) continue;
    const tile = tileOf(entry, tiles, listed);
    const symbol = String(entry.id);
    const fits =
      Object.prototype.hasOwnProperty.call(models, symbol) &&
      tile.name &&
      !tile.hidden &&
      !namEngines.has(symbol) &&
      !symbols.includes(symbol);
    if (fits) symbols.push(symbol);
  }
  return symbols;
}

/** Implements the `shelvesOf` helper in the focus catalog module. */
function shelvesOf(
  category: UnknownRecord,
  folders: readonly UnknownRecord[],
  tiles: Map<unknown, Map<unknown, UnknownRecord>>,
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
  models: Record<string, FocusModel>,
  namEngines: ReadonlySet<string>,
): FocusListShelf[] {
  const shelves: FocusListShelf[] = [];
  for (const folder of folders) {
    if (nameOf(folder) === "All" && folders.length > 1) continue;
    const symbols = shelfSymbols(folder, tiles, listed, models, namEngines);
    if (symbols.length > 0) shelves.push({ name: folder !== category ? nameOf(folder) : "", models: symbols });
  }
  return shelves;
}

/** Implements the `tileOf` helper in the focus catalog module. */
function tileOf(
  entry: UnknownRecord,
  tiles: Map<unknown, Map<unknown, UnknownRecord>>,
  listed: Map<unknown, { category: UnknownRecord; entry: UnknownRecord }>,
): UnknownRecord {
  const useSubcategory = entry.use_subcategory;
  if ((useSubcategory !== undefined && useSubcategory !== null) || !entry.name) {
    const fromFolder = tiles.get(useSubcategory)?.get(entry.id);
    return fromFolder || listed.get(entry.id)?.entry || {};
  }
  return entry;
}

/** focus_view.catalog(): the model table, picker lists, controls, scenes, pictures and NAM kinds. */
export function focusCatalog(input: FocusCatalogInput): FocusCatalog {
  const tree = isRecord(input.tree) ? input.tree : {};
  const categories = categoriesOf(tree);
  const renders = modelRenderEntries(input.icons);
  const assignment = focusAssignment(input.settings);
  const namEngines = new Set(NAM_ENGINES);
  const listed = listedModels(categories);
  const used = new Set<string>();
  const gallery: Record<string, FocusPicture> = {};
  const definitions = Array.isArray(input.definitions) ? input.definitions : [];
  const models = buildModels(definitions, listed, input, renders, assignment, used, gallery, namEngines);
  used.add("sync_note");
  const lists = buildLists(categories, models, listed, namEngines);
  const controls: Record<string, UnknownRecord> = {};
  for (const display of [...used].sort()) {
    if (display) controls[display] = controlRules(input.controls, display);
  }
  const pictures = capturePicturesOf(input.folders);
  addCaptureGallery(gallery, pictures, input.captureIcons ?? []);
  return {
    models,
    controls,
    scenes: input.scenes,
    captures: { pictures },
    nam: [...NAM_ENGINES],
    lists,
    pictures: gallery,
    nam_kinds: NAM_KINDS.map((kind) => ({ name: kind.name, gears: [...kind.gears] })),
  };
}
