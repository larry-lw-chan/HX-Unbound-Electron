"""Static Workbench page assets and the mode-specific page assembly helpers."""
from __future__ import annotations

from functools import lru_cache
import json

import ui_assets

UI = ui_assets.UI


@lru_cache(maxsize=None)
def _asset(name: str) -> str:
    return (UI / name).read_text(encoding="utf-8")


_DEMO_TONE_STYLE = _asset("demo-tone.css")
_OFFLINE_BANNER_STYLE = _asset("offline-banner.css")
_LIVE_BANNER_STYLE = _asset("live-banner.css")
_DEMO_HELPERS_JS = _asset("demo-helpers.js")
_LIVE_BANNER_JS = _asset("live-banner.js")


def _offline_script(label_text: str = "OFFLINE DEMO · NO AUDIO · NO CONNECTION OR FLOOR SAVE") -> str:
    """The plain-browser host script, with the banner label for a demo or a live session."""
    return (_asset("offline-host.js")
            .replace("__DEMO_HELPERS__", _DEMO_HELPERS_JS)
            .replace("__BANNER_LABEL__", json.dumps(label_text))
            .replace("__BANNER_ERROR__", json.dumps(label_text.split("·")[0].strip() + " · CATALOG LOAD ERROR")))


def _embedded_script() -> str:
    """The Electron-page helper script: the preload is the host; only the sample Tone list is added."""
    return _asset("embedded-host.js").replace("__DEMO_HELPERS__", _DEMO_HELPERS_JS)


def _with_demo_script(source: str, style: str, script: str) -> str:
    marker = "<script>\n'use strict';"
    if source.count(marker) != 1:
        raise ValueError("Could not find the Workbench script insertion point.")
    source = source.replace("</head>", style + "</head>", 1)
    return source.replace(marker, "<script>\n" + script + "\n'use strict';", 1)


def offline_page(source: str) -> str:
    """The page in a plain browser: workbench_demo's own script is the page's host, with the demo's banner and tools."""
    return _with_demo_script(source, _DEMO_TONE_STYLE + _OFFLINE_BANNER_STYLE, _offline_script())


def embedded_page(source: str) -> str:
    """The page in the Electron app: frontend/src/preload.js is the page's host, and the app's own menus are its tools."""
    return _with_demo_script(source, _DEMO_TONE_STYLE, _embedded_script())


def live_page(source: str, embedded: bool = False) -> str:
    """The page with a Helix on USB: the unit's own preset, the real words (nothing is demoed), and a banner naming
    the unit and the preset the edit buffer holds. In a plain browser the offline host script stands in for the
    desktop app's preload; the Electron app's own preload is the host."""
    script = (_embedded_script() if embedded else _offline_script(LIVE_LABEL_TEXT)) + _LIVE_BANNER_JS
    return _with_demo_script(source, _DEMO_TONE_STYLE + _LIVE_BANNER_STYLE, script)


def live_focus_page(source: str, embedded: bool = False) -> str:
    """Focus view with a Helix on USB: the same live session behind it as the Workbench."""
    script = _embedded_script() if embedded else _offline_script(LIVE_LABEL_TEXT)
    return _with_demo_script(source, _LIVE_BANNER_STYLE, script + _LIVE_BANNER_JS)


def offline_focus_page(source: str) -> str:
    """Focus view in a plain browser: Focus Mode's own page (focus_view.html), with the demo's host and banner. It is
    the same demo session as the Workbench: the preset, the block you picked and the undo history are the same."""
    return _with_demo_script(source, _OFFLINE_BANNER_STYLE, _offline_script())


def embedded_focus_page(source: str) -> str:
    """Focus view in the Electron app: frontend/src/preload.js is the page's host, nothing is added."""
    return source


# ---- the live Workbench page (a Helix on USB: floor_live.LiveSession) --------------------------------------------
# The same page, with the unit's own words (nothing is demoed) and a banner naming the unit and the preset the edit
# buffer holds. It reads /api/live, which floor_live.LiveSession.device_status answers.
LIVE_LABEL_TEXT = "LIVE · HELIX ON USB · READING THE EDIT BUFFER…"
