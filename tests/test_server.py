import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server


class FacecapServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data_dir = Path(self.tmp.name)
        self.srv = server.create_server(port=0, web_dir=ROOT / "web", data_dir=self.data_dir)
        self.port = self.srv.server_port
        self.url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.tmp.cleanup()

    def test_health_and_static_headers(self):
        with urllib.request.urlopen(f"{self.url}/api/health") as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(json.load(resp), {"app": server.APP_ID, "version": server.APP_VERSION})
            self.assertIn("wasm-unsafe-eval", resp.headers.get("Content-Security-Policy", ""))
            self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")

        with urllib.request.urlopen(f"{self.url}/") as resp:
            body = resp.read().decode("utf-8")
            self.assertEqual(resp.status, 200)
            self.assertIn("3D 面部捕捉", body)

    def test_removed_streaming_routes_and_directory_listing(self):
        for route in ("/obs", "/tv.html", "/chat.html", "/monitor.html", "/pose", "/api/chat/state", "/vendor/"):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"{self.url}{route}")
            try:
                self.assertEqual(ctx.exception.code, 404, route)
            finally:
                ctx.exception.close()

    def test_tracking_params_defaults_clamping_and_persistence(self):
        with urllib.request.urlopen(f"{self.url}/api/tracking/params") as resp:
            payload = json.load(resp)
        self.assertFalse(payload["saved"])
        self.assertEqual(len(payload["params"]), 33)
        self.assertEqual(payload["params"], server.DEFAULT_TRACKING_PARAMS)

        req = urllib.request.Request(
            f"{self.url}/api/tracking/params",
            data=json.dumps({"params": {"yaw": 1.356, "jaw": 9.9, "hairDamping": 0.05, "hairStrength": 1.4, "unknown": 2}}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as resp:
            saved = json.load(resp)
        self.assertTrue(saved["ok"])
        self.assertEqual(saved["params"]["yaw"], 1.36)
        self.assertEqual(saved["params"]["jaw"], 2.5)
        self.assertEqual(saved["params"]["hairDamping"], 0.18)
        self.assertEqual(saved["params"]["hairStrength"], 1.4)
        self.assertNotIn("unknown", saved["params"])

        reloaded = server.TrackingParamStore(self.data_dir).get()
        self.assertTrue(reloaded["saved"])
        self.assertEqual(reloaded["params"]["yaw"], 1.36)
        self.assertEqual(reloaded["params"]["hairDamping"], 0.18)

    def test_rejects_bad_origin_host_and_content_type(self):
        req_origin = urllib.request.Request(
            f"{self.url}/api/tracking/params",
            data=b'{"yaw": 1.2}',
            headers={"Content-Type": "application/json", "Origin": "https://example.com"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req_origin)
        try:
            self.assertEqual(ctx.exception.code, 403)
        finally:
            ctx.exception.close()

        req_type = urllib.request.Request(
            f"{self.url}/api/tracking/params",
            data=b'{"yaw": 1.2}',
            headers={"Content-Type": "text/plain"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req_type)
        try:
            self.assertEqual(ctx.exception.code, 415)
        finally:
            ctx.exception.close()

        req_host = urllib.request.Request(
            f"{self.url}/api/health",
            headers={"Host": "evil.example"},
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(req_host)
        try:
            self.assertEqual(ctx.exception.code, 403)
        finally:
            ctx.exception.close()


if __name__ == "__main__":
    unittest.main()
