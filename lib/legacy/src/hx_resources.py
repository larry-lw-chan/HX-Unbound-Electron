"""Find HX Edit 3.82's local res folder (the model catalog and pictures the backend and Floor tool read)."""
from __future__ import annotations

import os
from pathlib import Path


def find_resources(value=None):
    """The res folder in a passed path, the HX_EDIT_RES / HX_EDIT_SOURCE_DIRECTORY env, an app build, the standard
    Windows install, or the macOS app's bundle; None when it is not HX Edit 3.82's."""
    candidates = [Path(value)] if value else []
    for name in ('HX_EDIT_RES', 'HX_EDIT_SOURCE_DIRECTORY'):
        raw = os.environ.get(name)
        if raw:
            base = Path(raw)
            candidates.extend((base, base / 'res'))
    here = Path(__file__).resolve()
    candidates.extend((here.parents[3] / 'build' / 'HX Edit' / 'res',
                       here.parents[1] / 'build' / 'HX Edit' / 'res'))
    program_files = [os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)'),
                     os.environ.get('ProgramFiles', r'C:\Program Files')]
    candidates.extend(Path(folder) / 'Line6' / 'HX Edit' / 'res' for folder in program_files)
    candidates.extend((Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'HX Edit NAM' / 'res',
                       Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'HX Edit NAM' / 'HX Edit' / 'res',
                       Path('/Applications/Line6/HX Edit.app/Contents/Resources'),
                       Path.home() / 'Applications' / 'Line6' / 'HX Edit.app' / 'Contents' / 'Resources',
                       Path.home() / 'Library' / 'Application Support' / 'HX Edit NAM' / 'res',
                       Path.home() / 'Library' / 'Application Support' / 'HX Edit NAM' / 'HX Edit' / 'res'))
    return next((path.resolve() for path in candidates
                 if (path / 'HelixModelDefs.bin').is_file()
                 and (path / 'HX_ModelCatalog.bin').is_file()
                 and (path / 'HelixControls.json').is_file()), None)
