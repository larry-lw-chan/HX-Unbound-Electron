# HX Edit dependencies

HX Edit Unbound is a standalone Electron app. It does not start, patch or inject into Line 6 HX Edit, and it does
not read HX Edit's executable or application code. HX Edit **3.82** is still installed as a read-only data source;
HX Edit itself must stay closed while the app uses the Helix Floor's USB interface.

This page is the inventory of what the current build still reads from HX Edit. The normal Workbench and Focus View
model pictures are now the app's own generated renders (see [Bundled model art](#bundled-model-art)).

## At a glance

| Area | HX Edit data still read | Needed when |
|---|---|---|
| App startup and core Workbench/Focus catalog | `HelixModelDefs.bin`, `HX_ModelCatalog.bin`, `HelixControls.json` | **Always**, even in the offline demo |
| Live USB editing | `Helix.sym`, plus `HelixModelDefs.bin` for parameter defaults | Live editing |
| macOS USB link | `HX Edit.app/Contents/MacOS/libusb-1.0.0.dylib` | Live editing on macOS |
| Windows USB link | The Line 6 USB driver installed by HX Edit | Live editing on Windows |
| `.hlx` import/export | `HX_ModelCatalog.json` and the 19 `.models` files via the bundled `hxconv` helper | Only when using `.hlx` import/export |
| Floor look / Art packs / Send / Apply | `HX_ModelCatalog.json`, `Helix.sym`, and directory listings from `icons_models` and `icons_category` | Only for the Floor tools |

The app asks for HX Edit's `res` folder once and remembers it in its own `desktop.json`; it also accepts a copied
`res` folder. On this development Mac the three startup files total about 1.1 MiB, `Helix.sym` adds about 0.12 MiB,
the macOS libusb is about 309 KiB, and the `.hlx` metadata adds about 2.3 MiB. The HX Edit executable is not used.

## Required at startup

The main process calls `paths.findResources()` and only continues when the folder contains these three files
([main.js](../frontend/src/main/main.js), [hx_resources.py](../backend/src/hx_resources.py), and
[paths.js](../frontend/src/main/services/paths.js)):

- `HelixModelDefs.bin` — model and parameter definitions, including defaults and DSP load figures.
- `HX_ModelCatalog.bin` — the model/category tree HX Edit presents.
- `HelixControls.json` — control display rules, routing names and footswitch colours.

Without these files the app shows its "Find Line 6 HX Edit 3.82" prompt and cannot start, even for the in-memory
demo. The values are tied to HX Edit 3.82: in particular, model IDs are positional in that version's tables.

## Required for live USB

- `Helix.sym` — the model symbol table. Its index is the model ID the Floor uses, and each entry supplies the
  parameter names. [floor_live.py](../backend/src/floor_live.py) loads it for the live session. It is not part of the
  three-file startup check; without it the live session fails and the app falls back to the demo.
- `HelixModelDefs.bin` — already required at startup; the live session also reads its per-parameter defaults.
- On macOS, `HX Edit.app/Contents/MacOS/libusb-1.0.0.dylib` — [floor_usb.py](../backend/src/floor_usb.py) looks for
  it beside the selected resource folder's parent (`<res>/../MacOS/libusb-1.0.0.dylib`) and has no fallback.
- On Windows, the Line 6 USB driver installed by HX Edit. The app uses its bundled `libusb-package` DLL, but the
  system driver is still an HX Edit install requirement.

## Optional feature dependencies

### `.hlx` import/export

The Rust `hxconv` helper uses `hx-catalog`. It reads this JSON catalog from the HX Edit resource folder (the `.bin`
files used by the Python startup path are not read by `hx-catalog` itself):

- `HX_ModelCatalog.json`
- the 19 `.models` files: `amp.models`, `cab.models`, `cabmicirs.models`, `cabmicirswithpan.models`,
  `compressor.models`, `delay.models`, `distortion.models`, `eq.models`, `filter.models`, `fixed.models`,
  `gate.models`, `io.models`, `modulation.models`, `pitch-synth.models`, `preamp.models`, `reverb.models`,
  `sendreturn.models`, `volumepan.models`, and `wah.models`
- it also reads `HelixControls.json` and `Helix.sym` from the same folder

Without them `.hlx` export/import fails; the rest of the Workbench is unaffected.

### Floor look / Art packs / Send / Apply

[floor_send.py](../backend/src/floor_send.py) requires a valid HX Edit `res` folder to enable the Floor tools. It
passes `HX_EDIT_RES` to the bundled `hx-unbound-floor` tools. Their
[art_map.py](../backend/lib/hx-unbound-floor/helix-floor/floor/art_map.py) still reads:

- `HX_ModelCatalog.json` and `Helix.sym` for model IDs and categories
- directory listings from `icons_models` and `icons_category` for picture names

For the normal model set, `floor_send.models_folder()` builds its folder from the app's own `hxedit` renders (or an
optional real-gear/full-size pack) and passes it to the tools as `HX_ART_DIR`; it does not copy HX Edit's
`icons_models`. HX Edit's stock strips are still used for the six input/output strip files that have no `hxedit`
replacement unless the optional full-size pack is present. The bundled tool also still enumerates the two HX Edit
icon folders to build its ID-to-picture map. Removing HX Edit for Floor Art requires precomputing that map (or
teaching the tool to use the app's own filenames) first.

## Bundled model art

Workbench and Focus View now draw stock model pictures from the app's generated render set at
[frontend/src/renderer/images/helix_model_icons/hxedit](../frontend/src/renderer/images/helix_model_icons/hxedit).
It contains 427 PNGs with the same filenames as HX Edit's non-input/output stock pictures; the app's mapping is in
[icons.json](../frontend/src/renderer/images/helix_model_icons/icons.json), and the generated origin is described in
the [image-set README](../frontend/src/renderer/images/helix_model_icons/README.md). Optional larger renders still
come from the same own art pack, not from HX Edit.

[focus_view.py](../backend/src/focus_view.py) no longer takes an HX Edit resource path when choosing picture
folders: its model folder is always the bundled set. HX Edit's `icons_models` and any prepared
`icons_models_3d` are not used for the normal Workbench or Focus pages. The app's capture icons, model-chain
pictures and Floor backgrounds are likewise its own assets.

## Not runtime dependencies

- The HX Edit executable/application code, its installer/uninstaller, and the rest of its resource tree.
- The old prepared-copy helpers in `nam_catalog.py` (`prepare_copy`, `patch_catalog`, `patch_model_art`, …) and the
  `make_chain_pictures.py` / `make_category_icons.py` developer scripts. They are not called by the Electron app;
  they remain for making developer test copies of HX Edit.
- The app's own `HX Edit NAM` data folder and optional art packs are app data, not HX Edit resources.

## Removing the remaining dependencies

1. Bundle or generate a versioned catalog/ID snapshot (the three startup files plus `Helix.sym`) with permission to
   redistribute the data, or replace it with independently produced metadata.
2. For `.hlx`, generate the normalized `.models` / `HX_ModelCatalog.json` data at build time or drop the optional
   converter.
3. For macOS live USB, use the bundled `libusb-package` on macOS too (the code currently uses it only on Windows), or
   bundle libusb separately. The Windows Line 6 driver needs its own distribution plan.
4. For Floor Art, precompute the model-ID-to-picture map or teach the Floor tool to enumerate the app's own model-art
   folder; remove the HX Edit check from `floor_send.readiness()` and the `HX_EDIT_RES` environment it sets.

[FLOOR-SETUP.md](FLOOR-SETUP.md) describes the current install requirement from a player's point of view.
