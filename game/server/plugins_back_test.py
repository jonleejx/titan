#!/usr/bin/env python3
"""plugins_back.py (titantf/titan#3251): the server goes to the named release and stays, and only that line changes.

    python3 game/server/plugins_back_test.py
"""
import contextlib, io, json, os, shutil, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plugin_github as github  # noqa: E402
import plugins_back as back  # noqa: E402

FILE = "# titan stable\nupdates on\ndelay 0\ntitan stable # ours\nMachine-Attacks stable\n"
OLD = "plugins-v3.2.5.1259"


class BackTest(unittest.TestCase):
    def setUp(self):
        self.etc = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.etc)
        self.path = os.path.join(self.etc, "mvm.sources")
        self.put(FILE)
        self.runs = []
        self.backup = os.path.join(self.etc, "sm", "plugin-pull-backup")
        os.makedirs(self.backup)
        os.makedirs(os.path.join(self.etc, "sm", "plugins"))
        with open(os.path.join(self.etc, "mvm.env"), "w") as f:
            f.write(f"PLUGIN_TARGET=github\nPLUGINS_DIR={os.path.join(self.etc, 'sm', 'plugins')}\n")

    def put(self, text):
        with open(self.path, "w") as f:
            f.write(text)

    def text(self):
        with open(self.path) as f:
            return f.read()

    def go(self, *args, found=True, ok=True, takes=True):
        out = io.StringIO()

        def run(name):
            self.runs.append(name)
            if takes:
                with open(os.path.join(self.backup, "installed.json"), "w") as f:
                    json.dump({"github/titan": args[1]}, f)
            return ok

        with contextlib.redirect_stdout(out):
            code = back.main(list(args), self.etc, lambda *a: found, run)
        return code, out.getvalue()

    def test_back_and_forward(self):
        self.assertEqual(self.go("titan", OLD)[0], 0)
        self.assertEqual(self.text(), FILE.replace("\ntitan stable #", f"\ntitan {OLD} #"))
        self.assertEqual(github.read_sources(self.path)[2], [("titan", OLD, None), ("Machine-Attacks", "stable", None)])
        self.assertEqual(self.runs, ["mvm"])
        self.assertTrue(os.path.exists(os.path.join(self.etc, "now")))
        self.assertEqual(self.go("titan", "stable")[0], 0)
        self.assertEqual(self.text(), FILE)

    def test_old_sha256_goes(self):
        self.put(f"updates on\ntitan plugins-v3.2.5.1260 sha256={'a' * 64}\n")
        self.assertEqual(self.go("titan", OLD)[0], 0)
        self.assertEqual(self.text(), f"updates on\ntitan {OLD}\n")

    def test_read_only(self):
        code, out = self.go()
        self.assertEqual((code, self.text(), self.runs, os.path.exists(os.path.join(self.etc, "now"))),
                         (0, FILE, [], False))
        self.assertIn("mvm: updates on, delay 0 min, titan stable (installed: None), Machine-Attacks", out)

    def test_refused(self):
        self.assertEqual(self.go("titan", OLD, found=False)[0], 1)
        self.assertEqual(self.go("nothing", OLD)[0], 2)
        self.assertEqual(self.go("titan", "a b")[0], 2)
        self.assertEqual(self.go("titan")[0], 2)
        self.assertEqual((self.text(), self.runs), (FILE, []))

    def test_no_line_for_the_repo(self):
        self.put("updates on\nMachine-Attacks stable\n")
        self.assertEqual(self.go("titan", OLD)[0], 1)
        self.assertEqual((self.text(), self.runs), ("updates on\nMachine-Attacks stable\n", []))

    def test_problems_are_said(self):
        self.assertEqual(self.go("titan", OLD, ok=False)[0], 1)
        code, out = self.go("titan", "plugins-v3.2.5.1258", takes=False)
        self.assertEqual(code, 1)
        self.assertIn("NOT on plugins-v3.2.5.1258 yet", out)
        self.put("updates off\ntitan stable\n")
        self.assertEqual(self.go("titan", OLD)[0], 1)
        self.put("updates on\nwhat is this\ntitan stable\n")
        self.assertEqual(self.go("titan", OLD)[0], 1)
        self.assertEqual(self.text(), "updates on\nwhat is this\ntitan stable\n")


if __name__ == "__main__":
    unittest.main()
