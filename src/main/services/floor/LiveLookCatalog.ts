// Prepares the HX Edit resource layout the pinned look tool asks for while it builds model pictures.
// The app's catalog generation holds Helix.sym and HX_ModelCatalog.json, and its generated HX Edit-named
// icons mark which models have their own picture; the real picture files come from the store's
// models_dir (HX_ART_DIR), so empty names here only tell the tool's art map which pictures exist.

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Writes the empty names of the model icons the art map looks up. */
function nameModelIcons(icons: string, target: string): void {
  for (const name of readdirSync(icons)) {
    const empty = join(target, "icons_models", name);
    if (!existsSync(empty)) writeFileSync(empty, new Uint8Array(0));
  }
}

/** Returns the prepared resource folder, or null when its inputs are not on this PC. */
export function prepareLiveLookCatalog(dataFolder: string, resources: string, rendererRoot: string): string | null {
  try {
    const target = join(dataFolder, "floor-art", "hx-edit-res");
    mkdirSync(join(target, "icons_models"), { recursive: true });
    mkdirSync(join(target, "icons_category"), { recursive: true });
    copyFileSync(join(resources, "Helix.sym"), join(target, "Helix.sym"));
    copyFileSync(join(resources, "HX_ModelCatalog.json"), join(target, "HX_ModelCatalog.json"));
    const icons = join(rendererRoot, "static", "img", "helix_model_icons", "hxedit");
    nameModelIcons(icons, target);
    return target;
  } catch {
    return null;
  }
}
