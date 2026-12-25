"""Run the Workbench's local demo server and re-export its public pieces for existing callers."""
from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import webbrowser
from pathlib import Path

import focus_view
import helix_native
import ui_assets
import workbench

from demo_session import (ASSET_URL, EDITABLE_ACTIONS, HOST_TO_ASSET, IR_BLOCK, JOIN_MODEL, PRESET_FORMAT, ROOT,
                          SPLIT_MODELS, UI, DemoSession, _defaults, _model_for, demo_state,
                          find_resources, localize_asset_urls)
from http_server import DemoHandler, DemoServer, make_catalog
from session_base import _MemoryLibrary
from workbench_page import (LIVE_LABEL_TEXT, _DEMO_HELPERS_JS, _DEMO_TONE_STYLE, _LIVE_BANNER_JS,
                            _LIVE_BANNER_STYLE, _OFFLINE_BANNER_STYLE, _embedded_script,
                            _offline_script, _with_demo_script, embedded_focus_page, embedded_page,
                            live_focus_page, live_page, offline_focus_page, offline_page)


def create_server(resources: Path, port: int = 0, *, embedded: bool = False, live: bool = False) -> DemoServer:
    """The Workbench's local server on 127.0.0.1:port (0: any free port), with the catalog HX Edit's own files make.
    embedded: the desktop app (frontend/src/main.js) is the host and its preload script the page's window.chrome.webview.
    live: the session is the Helix on USB (floor_live.LiveSession); when no unit answers (or HX Edit holds its USB
    interface) the demo session stands in and the banner says why."""
    catalog, folders = make_catalog(resources)
    session, error = DemoSession(catalog), ""
    if live:
        import floor_live
        try:
            session = floor_live.LiveSession(catalog, resources)
        except Exception as failure:                                  # (no unit, HX Edit holding the interface, …)
            error = str(failure)
            session = DemoSession(catalog)
    return DemoServer(("127.0.0.1", port), session, folders, embedded=embedded, live=live, live_error=error)


# The desktop app reads this line on stdout to learn the address it listens on (frontend/src/backend.js).
READY_PREFIX = "HX_EDIT_UNBOUND_READY "


def _stop_when_stdin_closes(server: DemoServer) -> None:
    """The desktop app holds this process's stdin open while it runs: when that closes (the app quit or crashed), stop
    serving instead of being left listening on a port nobody knows."""
    try:
        sys.stdin.buffer.read()
    except (OSError, ValueError):
        pass
    server.shutdown()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Open the HX Edit Unbound Workbench in an offline browser demo.")
    parser.add_argument("--resources", help="HX Edit 3.82 res folder; discovered automatically when omitted")
    parser.add_argument("--port", type=int, default=0, help="local port (default: choose an available port)")
    parser.add_argument("--no-browser", action="store_true", help="serve the demo without opening a browser")
    parser.add_argument("--electron", action="store_true",
                        help="serve the desktop app's page, print one ready line on stdout and stop when stdin closes")
    parser.add_argument("--live", action="store_true",
                        help="serve the Helix on USB (floor_live.LiveSession) instead of the demo preset; HX Edit must be closed")
    args = parser.parse_args(argv)
    resources = find_resources(args.resources)
    if resources is None:
        parser.error("HX Edit resources were not found; pass --resources PATH_TO_RES")
    try:
        server = create_server(resources, args.port, embedded=args.electron, live=args.live)
    except (OSError, ValueError, KeyError) as error:
        parser.error(f"could not build the local demo catalog: {error}")
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    if args.electron:
        print(READY_PREFIX + json.dumps({"url": url, "port": server.server_address[1]}), flush=True)
        if args.live and server.live_error:
            print(f"live session unavailable: {server.live_error}", file=sys.stderr, flush=True)
        threading.Thread(target=_stop_when_stdin_closes, args=(server,), daemon=True).start()
    else:
        print(f"Workbench demo: {url}")
        print("Offline and in-memory only. Stop with Ctrl+C.")
        if not args.no_browser:
            webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping the offline demo.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
