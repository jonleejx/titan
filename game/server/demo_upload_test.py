#!/usr/bin/env python3
"""demo-upload.py: what it uploads, when it waits and what it deletes (titantf/titan#259).

    python3 game/server/demo_upload_test.py
"""
import calendar, gzip, http.client, importlib.util, json, os, shutil, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from types import SimpleNamespace
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("demo_upload", os.path.join(HERE, "demo-upload.py"))
du = importlib.util.module_from_spec(spec)
spec.loader.exec_module(du)

NAME = "20270101-120000_turbine-x1000_mvm_decoy.dem"
STARTED = calendar.timegm((2027, 1, 1, 12, 0, 0))
ID = "0123456789abcdef01234567"
KEY = "gs_test"


class Site(BaseHTTPRequestHandler):
    """The API and the store in one."""

    def log_message(self, *args):
        pass

    def answer(self, status, body=b""):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def take(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self.server.calls.append((self.command, self.path, dict(self.headers), body))
        self.answer(*self.server.says[self.command + " " + self.path.partition("?")[0]])

    do_GET = do_POST = do_PUT = take


class UploadTest(unittest.TestCase):
    def setUp(self):
        self.tf = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tf)
        self.folder = os.path.join(self.tf, "demos")
        os.makedirs(self.folder)
        cfg = os.path.join(self.tf, du.API_CFG)
        os.makedirs(os.path.dirname(cfg))
        with open(cfg, "w") as f:
            f.write(f'"TitanAPI"\n{{\n\t"base_url"\t"https://site/api/game/v1"\n\t"token"\t"{KEY}"\n}}\n')
        self.site = HTTPServer(("127.0.0.1", 0), Site)
        self.site.calls = []
        self.site.says = {
            "GET /api/game/v1/demos/config": (200, {"enabled": True, "maxBytes": 1 << 28}),
            "POST /api/game/v1/demos": (200, {"enabled": True, "id": ID, "uploadUrl": "https://store/demos/a?sig=secret",
                                              "headers": {"x-ms-blob-type": "BlockBlob"}}),
            "PUT /demos/a": (201,),
            f"POST /api/game/v1/demos/{ID}/done": (200, {"ok": True}),
        }
        threading.Thread(target=self.site.serve_forever, daemon=True).start()
        self.addCleanup(self.site.server_close)
        self.addCleanup(self.site.shutdown)
        self.said, self.players = [], 0
        for name, value in (("connect", lambda host: http.client.HTTPConnection("127.0.0.1", self.site.server_port)),
                            ("humans", lambda: self.players), ("say", self.said.append), ("RATE", 1 << 40)):
            patch = mock.patch.object(du, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.up = du.Uploader(self.tf)

    def demo(self, name=NAME, data=b"HL2DEMO" * 1000, age=3600):
        path = os.path.join(self.folder, name)
        with open(path, "wb") as f:
            f.write(data)
        os.utime(path, (time.time() - age, time.time() - age))
        return path

    def files(self):
        return sorted(name for name in os.listdir(self.folder) if name != "uploader.ok")

    def paths(self):
        return [method + " " + path for method, path, _, _ in self.site.calls]

    def test_a_finished_demo_goes_up_compressed_and_is_deleted_after_done(self):
        path = self.demo()
        end = time.time() - 3600
        os.utime(path, (end, end))
        self.up.work()
        _, create, put, done = self.site.calls
        body = json.loads(create[3])
        self.assertEqual(body, {"file": NAME + ".gz", "map": "mvm_decoy", "startedAt": STARTED,
                                "endedAt": max(STARTED, int(end)), "sizeBytes": len(put[3])})
        self.assertEqual(gzip.decompress(put[3]), b"HL2DEMO" * 1000)
        self.assertEqual(put[1], "/demos/a?sig=secret")
        self.assertEqual(done[1], f"/api/game/v1/demos/{ID}/done")
        self.assertEqual(self.files(), [])

    def test_the_store_gets_the_headers_it_asked_for_and_never_the_key(self):
        self.demo()
        self.up.work()
        put = self.site.calls[2][2]
        self.assertEqual(put["x-ms-blob-type"], "BlockBlob")
        self.assertNotIn("Authorization", put)
        self.assertNotIn("Content-Type", put)
        self.assertNotIn("Transfer-Encoding", put)
        self.assertEqual(self.site.calls[1][2]["Authorization"], "Bearer " + KEY)
        self.assertNotIn(KEY, " ".join(self.said))
        self.assertNotIn("secret", " ".join(self.said))

    def test_nothing_while_somebody_plays_or_the_server_does_not_answer(self):
        self.demo()
        for self.players in (1, None):
            self.up.work()
        self.assertEqual((self.site.calls, self.files()), ([], [NAME]))

    def test_it_stops_in_the_middle_when_somebody_joins(self):
        self.demo()
        with mock.patch.object(du, "LOOK", 0):
            idle = du.Idle()
            idle(1)
            self.players = 1
            self.assertRaises(du.Busy, idle, 1)
            self.assertRaises(du.Busy, self.up.compress, NAME)
        self.assertIn(NAME, self.files())
        self.assertNotIn(NAME + ".gz", self.files())

    def test_a_recording_that_still_runs_and_other_files_stay(self):
        self.demo(age=10)
        self.demo("mine.dem")
        self.up.work()
        self.assertEqual((self.site.calls, len(self.files())), ([], 2))

    def test_off_on_the_site_keeps_the_files(self):
        self.demo()
        self.site.says["GET /api/game/v1/demos/config"] = (200, {"enabled": False})
        self.up.work()
        self.assertEqual(self.files(), [NAME])
        self.site.says["GET /api/game/v1/demos/config"] = (200, {"enabled": True})
        self.site.says["POST /api/game/v1/demos"] = (200, {"enabled": False})
        self.up.work()
        self.assertEqual(self.files(), [NAME + ".gz"])

    def test_after_a_failure_the_file_waits_and_the_next_one_goes_on(self):
        self.demo()
        self.site.says["PUT /demos/a"] = (503,)
        self.up.work()
        self.assertEqual(self.files(), [NAME + ".gz"])
        self.site.calls.clear()
        self.up.work()
        self.assertEqual(self.site.calls, [])
        self.site.says["PUT /demos/a"] = (201,)
        self.demo("20270101-130000_turbine-x1000_mvm_decoy.dem")
        self.up.work()
        self.assertEqual(self.files(), [NAME + ".gz"])
        self.up.waits = {stem: (n, 0) for stem, (n, _) in self.up.waits.items()}
        self.up.work()
        self.assertEqual((self.files(), self.up.waits), ([], {}))

    def test_not_deleted_before_done_is_confirmed(self):
        for answer in ((500, b"x"), (404, {}), (200, {"enabled": False}), (200, {"ok": False})):
            self.demo()
            self.up.waits.clear()
            self.site.says[f"POST /api/game/v1/demos/{ID}/done"] = answer
            self.up.work()
            self.assertEqual(self.files(), [NAME + ".gz"])

    def test_a_file_that_is_there_already(self):
        for status, code, left in ((409, b"BlobAlreadyExists", 0), (403, b"UnauthorizedBlobOverwrite", 0),
                                   (403, b"AuthenticationFailed", 1)):
            self.demo()
            self.up.waits.clear()
            self.site.says["PUT /demos/a"] = (status, b"<Error><Code>" + code + b"</Code></Error>")
            self.up.work()
            self.assertEqual(len(self.files()), left)
        os.remove(os.path.join(self.folder, NAME + ".gz"))
        self.site.calls.clear()
        self.demo()
        self.up.waits.clear()
        self.site.says["POST /api/game/v1/demos"] = (200, {"enabled": True, "id": ID, "uploaded": True})
        self.up.work()
        self.assertEqual((self.files(), len(self.paths())), ([], 2))

    def test_a_file_the_site_never_takes_is_deleted(self):
        for status in (400, 413):
            self.demo()
            self.site.says["POST /api/game/v1/demos"] = (status, {"error": "no"})
            self.up.work()
            self.assertEqual(self.files(), [])

    def test_only_https(self):
        self.assertRaises(du.Failed, du.request, "PUT", "http://store/demos/a", {})

    def test_the_folder_stays_small_and_the_running_file_stays(self):
        for hour in range(5):
            self.demo(f"20270101-1{hour}0000_a_b.dem", b"x" * 100, 10 if hour == 4 else 3600)
        with mock.patch.object(du, "FOLDER_MAX", 250):
            self.up.trim()
            self.assertEqual(self.files(), ["20270101-130000_a_b.dem", "20270101-140000_a_b.dem"])
        with mock.patch.object(du, "FOLDER_MAX", 0):
            self.up.trim()
            self.assertEqual(self.files(), ["20270101-140000_a_b.dem"])

    def test_the_sign_of_life_stops_on_a_full_disk(self):
        for free, files in ((du.FREE_MIN - 1, []), (du.FREE_MIN, ["uploader.ok"])):
            with mock.patch.object(du.shutil, "disk_usage", lambda path, free=free: SimpleNamespace(free=free)):
                self.up.alive()
            self.assertEqual(os.listdir(self.folder), files)


if __name__ == "__main__":
    unittest.main()
