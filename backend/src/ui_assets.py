"""Where the GUI's files are: its HTML pages, their JavaScript, the pictures they show and the display-name table.

They live in `frontend/src/renderer/` with the Electron app. In a checkout that is two levels above this module.
The packaged Electron app unpacks the same folder from its app asar and passes its path in
`HX_EDIT_UNBOUND_RENDERER`; the resolver also knows the standard unpacked location.
"""
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
_CANDIDATES = (HERE.parent.parent / 'frontend' / 'src' / 'renderer',
               HERE.parent.parent / 'app.asar.unpacked' / 'src' / 'renderer')
_configured = os.environ.get('HX_EDIT_UNBOUND_RENDERER')
UI = Path(_configured) if _configured else next((path for path in _CANDIDATES if path.is_dir()), _CANDIDATES[0])
