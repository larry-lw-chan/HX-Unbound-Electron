"""The live Workbench server (workbench_demo --live): its API config, the banner's status, and the demo fallback
when no unit answers. No hardware: the session is a demo session or a fake live one."""
import contextlib
import json
import subprocess
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import floor_usb
import ui_assets
import workbench_demo

UI = ui_assets.UI


def catalog():
    return {
        "models": {
            "HD2_AmpUSDeluxeVib": {"name": "US Deluxe Vib", "key": "amp", "bypass": True, "params": [
                {"id": "Drive", "default": 0.5, "min": 0.0, "max": 10.0}]},
            "HD2_DelaySimpleDelay": {"name": "Simple Delay", "key": "delay", "params": []},
        },
        "nam": [], "loads": {"HD2_AmpUSDeluxeVib": 22.2}, "scenes": {}, "lists": [],
    }


@contextlib.contextmanager
def running(live=True, session=None):
    """The Workbench's HTTP server on a free port, for the length of a `with` block."""
    server = workbench_demo.DemoServer(("127.0.0.1", 0), session or workbench_demo.DemoSession(catalog()), {},
                                       live=live)
    server.live_error = ""
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}/"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def status(url):
    return json.loads(urllib.request.urlopen(url + "api/live", timeout=5).read())


class LivePageTests(unittest.TestCase):
    """The renderer is static Electron content: the live banner and mode words follow the boot config."""

    def test_the_page_loads_its_static_helpers_and_boot_config(self):
        page = (UI / "workbench.html").read_text(encoding="utf-8")
        controller = (UI / "workbench" / "engine.js").read_text(encoding="utf-8")
        self.assertIn('<script src="/api/boot.js"></script>', page)
        self.assertNotIn('<script src="demo-helpers.js"></script>', page)
        self.assertNotIn('<script src="live-banner.js"></script>', page)
        self.assertIn('<link rel="stylesheet" href="live-banner.css">', page)
        app = (UI / "app.jsx").read_text(encoding="utf-8")
        self.assertIn("boot.live ? <LiveBanner />", app)
        self.assertIn("HostBridgeProvider", app)
        self.assertIn("modeWord('Find captures and send them to the Floor', 'Offline sample tones; no audio')", controller)
        self.assertIn("const OLD_PAGES = new Set();", controller)
        self.assertIn("function publishTone()", controller)
        tone_view = (UI / "workbench" / "components" / "views" / "Tone3000View.jsx").read_text(encoding="utf-8")
        self.assertIn("send('tone', {do: 'choose'})", tone_view)
        self.assertIn("import Tone3000View", (UI / "workbench" / "components" / "WorkbenchView.jsx").read_text(encoding="utf-8"))
        self.assertIn("const host = window.hxWebview;", controller)
        self.assertNotIn("window.chrome", page + controller)
        focus = (UI / "focus_view.html").read_text(encoding="utf-8")
        self.assertIn('<script src="/api/boot.js"></script>', focus)
        self.assertNotIn('<script src="live-banner.js"></script>', focus)
        self.assertIn('<link rel="stylesheet" href="live-banner.css">', focus)

    def test_the_live_banner_loads_the_new_state_after_a_unit_change(self):
        probe = Path(__file__).with_name('live_banner_probe.cjs')
        result = subprocess.run(['node', str(probe)],
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)


class LiveServerTests(unittest.TestCase):
    def test_a_live_server_reports_its_config_and_asks_for_the_status(self):
        with running(live=True) as url:
            config = json.loads(urllib.request.urlopen(url + "api/config", timeout=5).read())
            self.assertEqual(config, {"demo": False, "live": True})
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(url, timeout=5).read()
            self.assertEqual(error.exception.code, 404)
            self.assertEqual(status(url), {"live": False, "error": "no Helix answered on USB"})

    def test_a_demo_server_reports_demo_config_and_is_not_live(self):
        with running(live=False) as url:
            config = json.loads(urllib.request.urlopen(url + "api/config", timeout=5).read())
            self.assertEqual(config, {"demo": True, "live": False})
            self.assertEqual(status(url), {"live": False, "error": "no Helix answered on USB"})

    def test_the_status_comes_from_the_live_session(self):
        class LiveFake(workbench_demo.DemoSession):
            def device_status(self):
                return {"live": True, "model": "Helix Floor", "name": "US Double Nrm", "preset": 0, "setlist": 0,
                        "modified": True, "changed": True}

        with running(live=True, session=LiveFake(catalog())) as url:
            self.assertEqual(status(url)["name"], "US Double Nrm")
            self.assertTrue(status(url)["live"])
            self.assertTrue(status(url)["changed"])

class LiveFallbackTests(unittest.TestCase):
    """--live with no unit answering (or HX Edit holding its USB interface) keeps the demo session and says why."""

    def test_the_server_falls_back_to_the_demo_with_the_units_reason(self, ):
        import floor_live
        import msgpack

        def refuse(catalog_value, resources, editor=None, trace=None):
            raise floor_usb.FloorUsbError("HX Edit (or another program) is using the Helix on USB. Close HX Edit.")

        saved_session, saved_catalog = floor_live.LiveSession, workbench_demo.make_catalog
        with tempfile.TemporaryDirectory() as workspace:
            folder = Path(workspace)
            (folder / "HelixModelDefs.bin").write_bytes(msgpack.packb([]))
            (folder / "HX_ModelCatalog.bin").write_bytes(msgpack.packb({"categories": []}))
            (folder / "HelixControls.json").write_text("{}", encoding="utf-8")
            floor_live.LiveSession = refuse
            workbench_demo.make_catalog = lambda resources: (catalog(), {})
            try:
                server = workbench_demo.create_server(folder, 0, live=True)
            finally:
                floor_live.LiveSession, workbench_demo.make_catalog = saved_session, saved_catalog
            try:
                self.assertTrue(server.live)
                self.assertIsInstance(server.session, workbench_demo.DemoSession)
                self.assertIn("Close HX Edit", server.live_error)
                self.assertEqual(server.live_status()["live"], False)
                self.assertIn("Close HX Edit", server.live_status()["error"])
            finally:
                server.server_close()


if __name__ == "__main__":
    unittest.main()
