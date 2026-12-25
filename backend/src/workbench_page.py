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


def _demo_source(source: str) -> str:
    """workbench.html as the offline Workbench shows it: the same page, with the demo's own words (nothing is on the
    Floor) and its own sample Tone list (there is no TONE3000 pane to load the site in). The script insertion point is
    left for the caller."""
    old_pages = "const OLD_PAGES = new Set(['tone']);"
    if source.count(old_pages) != 1:
        raise ValueError("Could not find the TONE3000 host switch.")
    source = source.replace(old_pages, "const OLD_PAGES = new Set();", 1)
    source = source.replace("The captures on the Floor: drag one onto the chain", "Demo NAM captures: drag one onto the chain")
    source = source.replace("No captures on the Floor yet. Add some with the NAM library (in the rail).", "No demo captures are loaded yet.")
    source = source.replace("The Floor's IRs (without the captures' slots): drag one onto the chain", "Demo IR slots: drag one onto the chain")
    source = source.replace("No IRs on the Floor besides the captures. Import IRs on HX Edit's own screen (its IR list).", "No demo IR slots are loaded yet.")
    source = source.replace("all.length + ' on the Floor'", "all.length + ' in the demo'")
    source = source.replace("On the Floor and in Focus Mode", "Visible in this demo")
    source = source.replace("el('h5', '', 'On the Floor')", "el('h5', '', 'In demo memory')")
    source = source.replace("verified ? 'Use on the selected block' : 'Put on the Floor'", "verified ? 'Use on selected block' : 'Add to demo chain'")
    source = source.replace("trial ? 'End preview' : 'Preview'", "trial ? 'End preview' : 'Preview (no audio)'")
    source = source.replace("sub: 'Find captures and send them to the Floor'", "sub: 'Offline sample tones; no audio'")
    click_rule = "if (!block || !isChain(block) || !kind.fits(block)) { toast(kind.select); return; }"
    if source.count(click_rule) != 1:
        raise ValueError("Could not find the drawer click rule.")
    source = source.replace("if (!block || !isChain(block) || !kind.fits(block)) { toast(kind.select); return; }",
                            "if (!block || !isChain(block)) { toast(kind.select); return; }", 1)
    source = source.replace("'On the Floor'", "'In this demo'")
    source = source.replace("'Put on the Floor'", "'Add to demo chain'")
    source = source.replace("'Save for the Floor'", "'Keep in demo session'")
    source = source.replace("Every capture you have, on the Floor or only on this PC", "Offline captures and IRs in demo memory")
    source = source.replace("Floor slots", "Demo slots")
    source = source.replace("Floor · slot ", "Demo · slot ")
    source = source.replace("On the Floor: slot ", "In demo: slot ")
    source = source.replace("Remove from Floor", "Remove from demo")
    source = source.replace("Versions \u00b7 Put on the Floor uses the ticked one", "Versions \u00b7 demo uses the selected one")
    source = source.replace("Put on the Floor uses the original", "Demo uses the original")
    source = source.replace("Captures and IRs share the Floor’s 128 IR slots.", "Captures and IRs share 128 demo slots.")
    return source


def _with_demo_script(source: str, style: str, script: str) -> str:
    marker = "<script>\n'use strict';"
    if source.count(marker) != 1:
        raise ValueError("Could not find the Workbench script insertion point.")
    source = source.replace("</head>", style + "</head>", 1)
    return source.replace(marker, "<script>\n" + script + "\n'use strict';", 1)


def offline_page(source: str) -> str:
    """The page in a plain browser: workbench_demo's own script is the page's host, with the demo's banner and tools."""
    return _with_demo_script(_demo_source(source), _DEMO_TONE_STYLE + _OFFLINE_BANNER_STYLE, _offline_script())


def embedded_page(source: str) -> str:
    """The page in the Electron app: frontend/src/preload.js is the page's host, and the app's own menus are its tools."""
    return _with_demo_script(_demo_source(source), _DEMO_TONE_STYLE, _embedded_script())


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
