"""The architecture rule: renderer files live in src/renderer; lib/legacy/src is Python API only."""
from pathlib import Path

import ui_assets

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / 'lib' / 'legacy' / 'src'
UI = REPO / 'src' / 'renderer'


def test_gui_pages_scripts_and_pictures_live_in_the_renderer():
    assert ui_assets.UI == UI
    for name in ('workbench.html', 'focus_view.html', 'app.jsx',
                 'library_card.html', 'real_names.csv',
                 'shared/controls/format.js', 'shared/controls/useParamDrag.js', 'shared/controls/ParamControl.jsx',
                 'shared/host/useHostBridge.js', 'shared/host/useLiveStatus.js',
                 'shared/components/LiveBanner.jsx', 'shared/components/DemoTonePanel.jsx',
                 'shared/components/ConfirmDialog.jsx', 'shared/components/Toast.jsx',
                 'shared/components/StickyNote.jsx'):
        assert (UI / name).is_file(), name
    for name in ('ArtPacksView.jsx', 'FloorChip.jsx'):
        assert (UI / 'shared' / 'components' / 'FloorPacks' / name).is_file(), name
    for name in ('pane_controls.js', 'live-banner.js', 'demo-helpers.js'):
        assert not (UI / name).exists(), name
    assert not (UI / 'focus' / 'focus-controller.js').exists()
    assert not (UI / 'workbench' / 'workbench-controller.js').exists()
    assert not (UI / 'workbench' / 'runtime.js').exists()
    assert not (UI / 'workbench' / 'hooks' / 'useWorkbenchRuntime.js').exists()
    for name in ('FocusContext.jsx', 'FocusPage.jsx', 'hooks/useFocusLook.js', 'hooks/useGearCutout.js',
                 'components/FocusChainStrip.jsx', 'components/FocusStage.jsx', 'components/FocusDeck.jsx',
                 'components/FocusFloorPreview.jsx', 'components/FocusPicker.jsx', 'components/FocusLookPanel.jsx'):
        assert (UI / 'focus' / name).is_file(), name
    for name in ('WorkbenchContext.jsx', 'WorkbenchPage.jsx', 'engine.js',
                 'hooks/useChainDrag.js', 'hooks/useSaveFlow.js', 'hooks/useRename.js',
                 'hooks/useSetlistBrowse.js',
                 'components/topbar/WorkbenchHeader.jsx', 'components/topbar/PresetDropdown.jsx',
                 'components/topbar/SnapshotBar.jsx', 'components/topbar/AppMenu.jsx',
                 'components/chain/WorkbenchBoard.jsx', 'components/chain/DspPath.jsx',
                 'components/chain/BlockTile.jsx', 'components/chain/SplitJoinNode.jsx',
                 'components/chain/StageScene.jsx', 'components/inspector/WorkbenchInspector.jsx',
                 'components/inspector/BlockControls.jsx', 'components/inspector/EndpointPicker.jsx',
                 'components/inspector/BypassTab.jsx', 'components/inspector/SnapshotTab.jsx',
                 'components/inspector/ClassicEditArea.jsx', 'components/picker/ModelCapturePicker.jsx',
                 'components/drawers/WorkbenchSide.jsx', 'components/drawers/Rail.jsx',
                 'components/drawers/PresetDrawer.jsx', 'components/drawers/CaptureDrawer.jsx',
                 'components/drawers/IrDrawer.jsx', 'components/views/PresetGridView.jsx',
                 'components/views/FloorLookView.jsx', 'components/views/LevelsView.jsx',
                 'components/views/LibraryView.jsx', 'components/views/Tone3000View.jsx',
                 'components/WorkbenchFirmwareNote.jsx', 'components/WorkbenchConfirm.jsx',
                 'components/KnobDefs.jsx', 'components/WorkbenchPicturePicker.jsx',
                 'components/topbar/PresetBar.jsx', 'components/drawers/LibraryDrawer.jsx'):
        assert (UI / 'workbench' / name).is_file(), name
    for name in ('chain.js', 'pending.js', 'selection.js', 'history.js', 'layout.js', 'save-state.js',
                 'levels.js', 'names.js', 'setlists.js', 'slots.js', 'notices.js', 'index.js'):
        assert (UI / 'workbench' / 'logic' / name).is_file(), name
    for name in ('words.js', 'cells.js', 'connection.js', 'packs-view.js', 'chip-view.js', 'dom.js',
                 'art-packs.js', 'floor-chip.js', 'index.js'):
        assert (UI / 'floor_packs' / name).is_file(), name
    for name in ('tone_card.html', 'tone_side.html', 'focus_view.js', 'tone_view.js', 'nam_view.js'):
        assert (UI / 'legacy' / name).is_file(), name
    for folder in ('helix_model_icons', 'focus_backgrounds', 'nam_capture_icons', 'nam_category_icons', 'nav_images'):
        assert (UI / 'images' / folder).is_dir(), folder


def test_electron_serves_the_renderer_and_python_only_has_the_api():
    assert not (REPO / 'ui').exists()
    assert not (SRC / 'workbench_page.py').exists()
    assert not (UI / 'offline-host.js').exists()
    assert not (UI / 'embedded-host.js').exists()


def test_backend_src_is_python_only():
    files = [path for path in SRC.iterdir() if path.is_file() and not path.name.startswith('.')]
    assert files
    assert {path.suffix for path in files} <= {'.py', '.pyw'}


def test_there_is_no_native_platform_layer():
    assert not hasattr(ui_assets, 'PLATFORM')
    assert not (REPO / 'platform').exists()
    assert not (REPO / 'backend').exists()
    assert not (REPO / 'lib' / 'legacy' / 'platform').exists()
    # the legacy HX Edit launchers and native pane drivers are gone
    for name in ('start-hx-edit-nam.pyw', 'start-hx-edit-nam-macos.py', 'tone_browser.py', 'tone_preview.py'):
        assert not (SRC / name).exists(), name


def test_lib_holds_the_converter_in_nam_and_the_floor_tool_submodule():
    converter = {'LICENSE', 'hx_ctl.py', 'hx_dfu_reboot.py', 'nam2ir.py', 'nam_lite.py', 'nam_pack.py',
                 'recips_table.json', 'sasm.py', 'ssim.py'}
    lib = REPO / 'lib'
    assert {path.name for path in lib.iterdir() if path.is_file()} == set()
    assert {path.name for path in (lib / 'nam').iterdir() if path.is_file()} == converter
    assert not (REPO / 'lib' / 'legacy' / 'lib').exists()
    assert not (lib / 'helix-lt-nam').exists() and not (lib / 'nam' / 'helix-lt-nam').exists()
    tools = lib / 'hx-unbound-floor'
    assert (tools / 'helix-floor' / 'floor' / 'auto' / 'floor_look.py').is_file()
    assert (tools / 'LICENSE').is_file()
    submodules = (REPO / '.gitmodules').read_text(encoding='utf-8')
    assert 'path = lib/hx-unbound-floor' in submodules
    assert 'url = https://github.com/Suddl3/hx-unbound-floor' in submodules


def test_the_bundler_stages_the_converter_under_lib_nam(tmp_path):
    import importlib.util
    spec = importlib.util.spec_from_file_location('bundle_backend_flat_lib_test',
                                                  REPO / 'scripts' / 'bundle-backend.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    copied = module.copy_converter(tmp_path)
    assert set(copied) == {'LICENSE', 'hx_ctl.py', 'hx_dfu_reboot.py', 'nam2ir.py', 'nam_lite.py', 'nam_pack.py',
                           'recips_table.json', 'sasm.py', 'ssim.py'}
    assert {path.name for path in (tmp_path / 'lib' / 'nam').iterdir()} == set(copied)
    assert not (tmp_path / 'lib' / 'helix-lt-nam').exists()
    assert not (tmp_path / 'lib' / 'nam' / 'helix-lt-nam').exists()


def test_the_bundler_stages_the_floor_tools_submodule(tmp_path):
    import importlib.util
    spec = importlib.util.spec_from_file_location('bundle_backend_floor_tools_test',
                                                  REPO / 'scripts' / 'bundle-backend.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    staged = module.copy_floor_tools(tmp_path)
    assert staged == 'lib/hx-unbound-floor'
    tools = tmp_path / staged
    assert (tools / 'helix-floor' / 'floor' / 'auto' / 'floor_look.py').is_file()
    assert (tools / 'LICENSE').is_file()
    assert not (tools / '.git').exists()


def test_the_build_bundle_lives_under_root_build():
    import importlib.util
    import json

    spec = importlib.util.spec_from_file_location('bundle_backend_output_test',
                                                  REPO / 'scripts' / 'bundle-backend.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    assert module.BACKEND == REPO / 'lib' / 'legacy'
    assert (module.BACKEND / 'src' / 'workbench_demo.py').is_file()
    assert module.BUNDLE_OUTPUT == REPO / 'build' / 'backend'
    assert not hasattr(module, 'copy_hxconv')
    assert not (REPO / 'tools' / 'hxconv').exists()
    assert not (REPO / 'scripts' / 'build-hxconv.py').exists()
    assert not (REPO / 'vendor').exists()
    assert not (REPO / 'frontend').exists()
    package = json.loads((REPO / 'package.json').read_text(encoding='utf-8'))
    assert {'from': 'build/backend', 'to': 'backend'} in package['build']['extraResources']
    assert '/build/backend/' in (REPO / '.gitignore').read_text(encoding='utf-8')
