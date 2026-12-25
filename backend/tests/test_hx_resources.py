"""HX Edit's res folder is found from the macOS app bundle and from the environment overrides."""
from pathlib import Path

import hx_resources


def resources(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name in ('HelixModelDefs.bin', 'HX_ModelCatalog.bin', 'HelixControls.json'):
        (folder / name).write_text('', encoding='utf-8')
    return folder


def test_hx_edit_res_reads_the_macos_bundle_or_explicit_res_override(tmp_path, monkeypatch):
    res = resources(tmp_path / 'HX Edit.app' / 'Contents' / 'Resources')
    monkeypatch.setenv('HX_EDIT_RES', str(res))
    assert hx_resources.find_resources() == res.resolve()


def test_hx_edit_source_directory_can_name_the_install_folder(tmp_path, monkeypatch):
    source = tmp_path / 'HX Edit'
    res = resources(source / 'res')
    monkeypatch.delenv('HX_EDIT_RES', raising=False)
    monkeypatch.setenv('HX_EDIT_SOURCE_DIRECTORY', str(source))
    assert hx_resources.find_resources() == res.resolve()
