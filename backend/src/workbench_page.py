"""Static Workbench page assets and the Electron page assembly helpers."""
from __future__ import annotations

from functools import lru_cache

import ui_assets

UI = ui_assets.UI


@lru_cache(maxsize=None)
def _asset(name: str) -> str:
    return (UI / name).read_text(encoding="utf-8")


_DEMO_TONE_STYLE = _asset("demo-tone.css")
_LIVE_BANNER_STYLE = _asset("live-banner.css")
_DEMO_HELPERS_JS = _asset("demo-helpers.js")
_LIVE_BANNER_JS = _asset("live-banner.js")


def _embedded_script() -> str:
    """The Electron-page helper script: the preload is the host; only the sample Tone list is added."""
    return _asset("embedded-host.js").replace("__DEMO_HELPERS__", _DEMO_HELPERS_JS)


def _with_app_script(source: str, style: str, script: str) -> str:
    marker = "<script>\n'use strict';"
    if source.count(marker) != 1:
        raise ValueError("Could not find the Workbench script insertion point.")
    source = source.replace("</head>", style + "</head>", 1)
    return source.replace(marker, "<script>\n" + script + "\n'use strict';", 1)


def embedded_page(source: str) -> str:
    """The page in the Electron app: frontend/src/preload.js is the page's host, and the app's own menus are its tools."""
    return _with_app_script(source, _DEMO_TONE_STYLE, _embedded_script())


def live_page(source: str) -> str:
    """The page with a Helix on USB: the unit's own preset, the real words (nothing is demoed), and a banner naming
    the unit and the preset the edit buffer holds. The Electron app's preload is the host."""
    return _with_app_script(source, _DEMO_TONE_STYLE + _LIVE_BANNER_STYLE, _embedded_script() + _LIVE_BANNER_JS)


def live_focus_page(source: str) -> str:
    """Focus view with a Helix on USB: the same live session behind it as the Workbench."""
    return _with_app_script(source, _LIVE_BANNER_STYLE, _embedded_script() + _LIVE_BANNER_JS)


def embedded_focus_page(source: str) -> str:
    """Focus view in the Electron app: frontend/src/preload.js is the page's host, nothing is added."""
    return source


# The live banner reads /api/live, which floor_live.LiveSession.device_status answers.
