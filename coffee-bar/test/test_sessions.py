import importlib.util, json, os, pathlib, subprocess, sys, tempfile, unittest
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("sessions", pathlib.Path(__file__).resolve().parent.parent / "mods/coffee-bar-new/sessions.py"); S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
class T(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); S.HOME = t.name
        self.dir = pathlib.Path(t.name, "projects/-w-my-shop"); self.dir.mkdir(parents=True); self.live = pathlib.Path(t.name, "sessions"); self.live.mkdir()
    def log(self, sid, *lines, via="cli", when=1000):
        p = self.dir / (sid + ".jsonl"); p.write_text("\n".join(json.dumps(x, separators=(",", ":")) for x in [dict(type="user", entrypoint=via), *lines])); os.utime(p, (when, when))
    def run_one(self, sid):
        p = subprocess.Popen(["sleep", "30"], env=dict(os.environ, HC_TERMINAL_ID="t77")); self.addCleanup(p.wait); self.addCleanup(p.kill)
        (self.live / f"{p.pid}.json").write_text(json.dumps(dict(pid=p.pid, sessionId=sid, procStart=S.ps(p.pid, "-o", "lstart="), entrypoint="claude-desktop", status="busy", name="Live name"))); return p
    def test_list(self):
        self.log("a", dict(type="ai-title", aiTitle="Old"), dict(type="custom-title", customTitle="Mine")); self.log("b", dict(type="last-prompt", lastPrompt="fix\nit"), via="claude-desktop", when=2000)
        self.log("c", via="sdk-cli"); (self.dir / "d.jsonl").write_text("{}")
        got = S.listing("/w/my.shop"); self.assertEqual([(s["id"], s["title"], s["app"]) for s in got], [("b", "fix it", True), ("a", "Mine", False)]); self.assertNotIn("pid", got[0])
        self.assertEqual(S.listing("/nowhere"), [])
    def test_by_pull(self):
        w = os.path.join(S.HOME, "my.shop"); os.mkdir(w); self.dir = pathlib.Path(S.HOME, "projects", S.re.sub(r"[^A-Za-z0-9]", "-", w)); self.dir.mkdir()
        pr, at = "https://github.com/a/b/pull/%d", lambda n, t: {"type": "pr-link", "prUrl": pr % n, "timestamp": t}
        cwd = {"type": "x", "cwd": w}
        self.log("old", cwd, at(1, "2026-01-01"), at(2, "2026-01-05"), when=9000); self.log("new", cwd, at(1, "2026-01-03"), {"type": "ai-title", "aiTitle": "New"})
        self.log("script", cwd, at(1, "2026-02-01"), via="sdk-cli"); self.log("gone", {"type": "x", "cwd": w + "/gone"}, at(3, "2026-01-01")); self.log("bad", cwd, at(4, "x") | {"prUrl": "javascript:x"})
        (self.dir / "asked.jsonl").write_text(json.dumps({"type": "user", "cwd": w, "timestamp": "2026-01-02", "message": {"content": f"about {pr % 5}. Read"}}, separators=(",", ":")) + "\n" + json.dumps({"type": "user", "message": {"content": pr % 6}}, separators=(",", ":")))
        got = S.by_pull(); self.assertEqual({k.rsplit("/", 1)[1]: v["id"] for k, v in got.items()}, {"1": "new", "2": "old", "5": "asked"})
        self.assertEqual((got[pr % 1]["title"], got[pr % 1]["folder"]), ("New", w)); self.assertNotIn("pid", got[pr % 1])
        p = self.run_one("new"); self.assertEqual(S.by_pull()[pr % 1]["pid"], p.pid)
    def test_running_and_close(self):
        self.log("a"); p = self.run_one("a"); s = S.listing("/w/my.shop")[0]
        self.assertEqual((s["pid"], s["busy"], s["app"], s["title"]), (p.pid, True, True, "Live name"))
        self.assertEqual(S.close(p.pid + 1, "a"), "moved"); self.assertIsNone(p.poll()); self.assertEqual(S.close(p.pid, "zzz"), "closed"); self.assertIsNone(p.poll())
    def test_a_reused_pid_is_left_alone(self):
        p = self.run_one("a"); f = self.live / f"{p.pid}.json"; f.write_text(f.read_text().replace('"procStart": "', '"procStart": "Mon '))
        self.assertEqual(S.running(), {}); S.close(p.pid, "a"); self.assertIsNone(p.poll())
unittest.main()
