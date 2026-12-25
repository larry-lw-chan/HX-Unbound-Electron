"""The local Workbench HTTP server and route handler."""
from __future__ import annotations

import base64
import json
import mimetypes
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import focus_view
import helix_native
import ui_assets
import workbench

from demo_session import DemoSession, localize_asset_urls
from workbench_page import (embedded_focus_page, embedded_page, live_focus_page, live_page,
                            offline_focus_page, offline_page)

ROOT = Path(__file__).resolve().parent
UI = ui_assets.UI                              # the pages, their scripts and pictures (frontend/ui; ui/ in the bundle)


class DemoServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, session: DemoSession, asset_folders: dict[str, Path], embedded: bool = False,
                 live: bool = False, live_error: str = ""):
        self.session = session
        self.asset_folders = asset_folders
        # (embedded: the desktop app serves the page: its preload script is the page's host, with no browser banner)
        self.embedded = embedded
        # (live: the session is a Helix on USB, floor_live.LiveSession; the page shows the unit's own words and a banner)
        self.live = live
        self.live_error = live_error
        super().__init__(address, DemoHandler)

    def live_status(self) -> dict:
        """What the live banner asks for: the unit and its preset when the session is live, else why it is not.
        A live session's `changed` flag asks the banner to load the page's fresh state after a unit-side change."""
        status = getattr(self.session, "device_status", None)
        if callable(status):
            return status()
        return {"live": False, "error": self.live_error or "no Helix answered on USB"}

    def boot_config(self) -> dict:
        """How the page should present its session. The Workbench reads this before its own script starts instead of
        the server rewriting the page's words to match the mode."""
        return {"demo": not self.live, "live": self.live, "embedded": self.embedded}


class DemoHandler(BaseHTTPRequestHandler):
    server: DemoServer

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/", "/workbench.html"):
            source = (UI / "workbench.html").read_text(encoding="utf-8")
            if self.server.live:
                page = live_page(source, self.server.embedded)
            else:
                page = embedded_page(source) if self.server.embedded else offline_page(source)
            self._send(200, page.encode("utf-8"), "text/html; charset=utf-8")
        elif path in ("/focus", "/focus_view.html"):
            source = (UI / "focus_view.html").read_text(encoding="utf-8")
            if self.server.live:
                page = live_focus_page(source, self.server.embedded)
            else:
                page = embedded_focus_page(source) if self.server.embedded else offline_focus_page(source)
            self._send(200, page.encode("utf-8"), "text/html; charset=utf-8")
        elif path == "/api/boot":
            self._json(200, self.server.session.boot_messages())
        elif path == "/api/boot.js":
            config = "window.__HX_BOOT__ = " + json.dumps(self.server.boot_config(), separators=(",", ":")) + ";\n"
            self._send(200, config.encode("utf-8"), "text/javascript; charset=utf-8")
        elif path == "/api/live":
            self._json(200, self.server.live_status())
        elif path == "/api/preset":
            self._json(200, self.server.session.preset_document())
        elif path == "/api/preset.json":
            self._json(200, self.server.session.preset_document(), attachment="hx-edit-unbound-demo.json")
        elif path == "/api/native/export.hls":
            found = self.server.session.export_native_data(".hls")
            if found is None:
                self._json(409, DemoSession._notice("Import a native HLS, HLB or HLX file first, before the conservative export."))
            else:
                filename, data = found
                self._send(200, data, "application/octet-stream", attachment=filename)
        elif re.fullmatch(r"/api/library/[0-9a-f]{64}\.nam", path):
            identity = path.rsplit("/", 1)[-1][:-4]
            found = self.server.session.export_nam_data(identity)
            if found is None:
                self._send(404, b"Not found", "text/plain; charset=utf-8")
            else:
                filename, data = found
                self._send(200, data, "application/octet-stream", attachment=filename)
        elif path.startswith("/assets/"):
            self._asset(path)
        else:
            self._static(path)

    def _read_body(self, limit: int) -> bytes:
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 < length <= limit:
            raise ValueError("invalid request size")
        return self.rfile.read(length)

    def _read_json_body(self, limit: int):
        return json.loads(self._read_body(limit))

    def do_POST(self):
        parsed = urlparse(self.path)
        route = parsed.path
        if route == "/api/native/import":
            try:
                data = self._read_body(16 * 1024 * 1024)
                filename = parse_qs(parsed.query).get("name", ["preset.hls"])[0]
            except ValueError:
                self._json(400, DemoSession._notice("Invalid or oversized Helix container."))
                return
            self._json(200, self.server.session.import_native_data(data, filename))
            return
        if route == "/api/library/import":
            try:
                data = self._read_body(64 * 1024 * 1024)
                filename = parse_qs(parsed.query).get("name", ["capture.nam"])[0]
            except ValueError:
                self._json(400, DemoSession._notice("Invalid or oversized NAM file."))
                return
            self._json(200, self.server.session.import_nam_data(data, filename))
            return
        if route == "/api/library/picture":
            try:
                request = self._read_json_body(6 * 1024 * 1024)
            except (ValueError, json.JSONDecodeError):
                self._json(400, DemoSession._notice("Invalid image."))
                return
            self._json(200, self.server.session.import_demo_picture(request))
            return
        if route not in ("/api/action", "/api/preset"):
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        try:
            request = self._read_json_body(2 * 1024 * 1024 if route == "/api/preset" else 65536)
        except (ValueError, json.JSONDecodeError):
            self._json(400, DemoSession._notice("Invalid demo request."))
            return
        messages = self.server.session.import_document(request) if route == "/api/preset" else self.server.session.handle(request)
        self._json(200, messages)

    def _asset(self, url_path: str):
        parts = url_path.split("/", 3)
        if len(parts) != 4:
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        folder = self.server.asset_folders.get(parts[2])
        self._serve_file(folder, parts[3])

    def _static(self, url_path: str):
        self._serve_file(UI, url_path.lstrip("/"))

    def _serve_file(self, folder: Path | None, relative: str):
        if folder is None:
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        path = (folder / unquote(relative)).resolve()
        try:
            path.relative_to(folder.resolve())
        except ValueError:
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        if not path.is_file():
            self._send(404, b"Not found", "text/plain; charset=utf-8")
            return
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if content_type in ("text/javascript", "application/javascript"):
            content_type = "text/javascript"
        self._send(200, path.read_bytes(), f"{content_type}; charset=utf-8" if content_type.startswith("text/") else content_type)

    def _json(self, status: int, value, attachment: str | None = None):
        self._send(status, json.dumps(value, ensure_ascii=False, indent=2).encode("utf-8"),
                   "application/json; charset=utf-8", attachment=attachment)

    def _send(self, status: int, body: bytes, content_type: str, attachment: str | None = None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if attachment:
            filename = re.sub(r"[^A-Za-z0-9._ -]", "_", Path(attachment).name)
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Security-Policy", "default-src 'self' data:; connect-src 'self'; img-src 'self' data: blob:; media-src 'none'; object-src 'none'; frame-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        return


def make_catalog(resources: Path) -> tuple[dict, dict[str, Path]]:
    found = focus_view.catalog(resources, {})
    found.update(workbench.extras(resources))
    folders = focus_view.art_folders(resources, {})
    return localize_asset_urls(found), folders

