"""What only a real Windows can tell: the installer, and the commands it registers, run the way Claude Code does: in Git Bash and in PowerShell. Elsewhere it does nothing."""
import concurrent.futures, importlib.util, json, os, pathlib, re, shutil, subprocess, sys, tempfile, time, unittest
ROOT = pathlib.Path(__file__).resolve().parent.parent
if os.name != "nt":
    sys.exit(print("Only for Windows."))
sys.stdout.reconfigure(encoding="utf-8", errors="replace"); sys.stderr.reconfigure(encoding="utf-8", errors="replace")
GIT = pathlib.Path(re.sub(r"/(\w+/)?libexec/git-core$", "", subprocess.run(["git", "--exec-path"], capture_output=True, text=True).stdout.strip().replace("\\", "/")))
SHELLS = {"bash": [str(GIT / "bin/bash.exe"), "-c"], "powershell": ["powershell", "-NoProfile", "-Command"], "pwsh": ["pwsh", "-NoProfile", "-Command"]}


class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        """A stand-in for herdr-app: Windows only starts a real .exe by its bare name."""
        cls.programs = tempfile.mkdtemp(); exe = pathlib.Path(cls.programs, "Programs/herdr-app/herdr-app.exe"); exe.parent.mkdir(parents=True)
        code = 'using System; class P { static void Main(string[] a) { Console.WriteLine(a[0] == "--version" ? "herdr-app 0.1.21" : "{\\"layout\\": \\"coffee-bar\\"}"); } }'
        subprocess.run(["powershell", "-NoProfile", "-Command", f"Add-Type -OutputType ConsoleApplication -OutputAssembly '{exe}' -TypeDefinition '{code}'"], check=True)

    def setUp(self):
        t = tempfile.TemporaryDirectory(ignore_cleanup_errors=True); self.addCleanup(t.cleanup); self.home = pathlib.Path(t.name).resolve() / "Zoë O'Dea"
        self.app, self.cl, self.st = self.home / ".config/herdr-app", self.home / ".claude", self.home / ".local/state/coffee-bar"; self.app.mkdir(parents=True); self.cl.mkdir()
        self.env = {**os.environ, "USERPROFILE": str(self.home), "LOCALAPPDATA": self.programs, "HC_TERMINAL_ID": "t1", "CLAUDE_CODE_ENTRYPOINT": "cli"}
        for k in ("HOME", "PYTHONUTF8", "PYTHONIOENCODING", "HERDR_APP_HOME", "CLAUDE_CONFIG_DIR"): self.env.pop(k, None)

    def install(self, *a, code=0):
        r = subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=self.env, stdin=subprocess.DEVNULL, capture_output=True); out = (r.stdout + r.stderr).decode(errors="replace")
        self.assertEqual(r.returncode, code, out); return out

    def settings(self): return json.loads((self.cl / "settings.json").read_text(encoding="utf-8"))
    def command(self, event, script): return next(h["command"] for g in self.settings()["hooks"][event] for h in g["hooks"] if script in h["command"])
    def run_in(self, shell, command, said="", **env): return subprocess.run([*SHELLS[shell], command], input=said if isinstance(said, bytes) else str(said).encode(), env={**self.env, **env}, capture_output=True, timeout=60)
    def state(self, name="t1.json"): return json.loads((self.st / name).read_text(encoding="utf-8"))

    def test_install_update_remove(self):
        mine = '{"env": {"KEY": "é"}}'; (self.cl / "settings.json").write_text(mine, encoding="utf-8")
        out = self.install(); self.assertNotIn("You have Herdr", out); self.assertTrue((self.app / "layouts/coffee-bar.json").exists()); self.assertIn("alt-shift-n", (self.app / "keys.json").read_text())
        self.assertIn("coffee-bar-cost.py", self.settings()["statusLine"]["command"]); self.assertIn("Updated", self.install())
        self.install("--remove"); self.assertEqual((self.cl / "settings.json").read_text(encoding="utf-8"), mine); self.assertEqual(list((self.app / "mods").iterdir()), [])

    def test_hooks_in_every_shell(self):
        self.install("--hooks", "--board")
        for shell in SHELLS:
            with self.subTest(shell):
                r = self.run_in(shell, self.command("PreToolUse", "activity"), json.dumps(dict(hook_event_name="PreToolUse", tool_name="Read", session_id="s1", tool_input=dict(file_path="C:\\code\\é b.py")), ensure_ascii=False)); self.assertEqual((r.returncode, r.stdout, r.stderr), (0, b"", b""))
                self.assertIn("é b.py", json.dumps(self.state(), ensure_ascii=False)); (self.st / "t1.json").unlink()
                r = self.run_in(shell, self.command("SessionStart", "board"), '{"hook_event_name": "SessionStart", "source": "startup"}'); self.assertEqual((r.returncode, r.stderr), (0, b""))
                told = json.loads(r.stdout)["hookSpecificOutput"]["additionalContext"]; self.assertIn("Chalkboard", told)
                me = re.search(r"plain words, without secrets: (.+) say ", told)[1]; r = self.run_in(shell, me + ' say "Fixing the café"'); self.assertEqual(r.returncode, 0, r.stderr); self.assertEqual(self.state("t1.board.json")["says"][-1]["say"], "Fixing the café")
                r = self.run_in(shell, me); self.assertEqual(r.returncode, 0, r.stderr)

    def test_without_its_file_a_hook_does_nothing(self):
        self.install("--hooks", "--board"); c = [self.command("PreToolUse", "activity"), self.command("SessionStart", "board")]
        for f in (self.cl / "hooks").glob("*.py"): f.unlink()
        for shell in SHELLS:
            for x in c: r = self.run_in(shell, x, "{}"); self.assertEqual((r.returncode, r.stdout, r.stderr), (0, b"", b""), shell)

    def test_many_hooks_at_once(self):
        self.install("--hooks"); script = self.cl / "hooks/coffee-bar-activity.py"
        def one(n): return subprocess.run([sys.executable, script], input=json.dumps(dict(hook_event_name="SubagentStart", agent_id=f"a{n}", transcript_path="C:\\x\\s.jsonl")), text=True, env=self.env, capture_output=True).returncode
        with concurrent.futures.ThreadPoolExecutor(6) as pool: self.assertEqual(set(pool.map(one, range(18))), {0})
        h = self.state()["helpers"]; self.assertEqual(len(h), 18); self.assertEqual(h["a1"]["log"], "C:/x/s/subagents/agent-a1.jsonl")

    def test_cost_keeps_your_status_line(self):
        event = json.dumps({"cost": {"total_cost_usd": 1.5}})
        (self.cl / "settings.json").write_text(json.dumps({"statusLine": {"type": "command", "command": "cat | tr a-z A-Z; exit 3"}})); self.install("--cost")
        for shell in SHELLS: r = self.run_in(shell, self.settings()["statusLine"]["command"], event); self.assertEqual(r.stdout.decode().strip(), event.upper(), (shell, r.stderr)); self.assertEqual(self.state("t1.cost.json"), {"usd": 1.5})

    def test_sessions(self):
        spec = importlib.util.spec_from_file_location("sessions", ROOT / "mods/coffee-bar-new/sessions.py"); S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S); S.HOME = str(self.cl)
        code = self.home / "my shop"; code.mkdir(); d = self.cl / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(code)); d.mkdir(parents=True); (self.cl / "sessions").mkdir()
        (d / "a.jsonl").write_text("\n".join(json.dumps(x, separators=(",", ":")) for x in [dict(type="user", entrypoint="cli", cwd=str(code)), dict(type="pr-link", prUrl="https://github.com/a/b/pull/1", timestamp="2026")]))
        p = subprocess.Popen(["node", "-e", "setTimeout(() => {}, 60000)"]); self.addCleanup(p.wait); self.addCleanup(p.kill); (self.cl / "sessions" / f"{p.pid}.json").write_text(json.dumps(dict(pid=p.pid, sessionId="a", name="Mine")))
        got = S.listing(code.as_posix()); self.assertEqual([(s["id"], s["pid"], s["title"]) for s in got], [("a", p.pid, "Mine")])
        self.assertEqual([v["folder"] for v in S.by_pull().values()], [code.as_posix()]); self.assertEqual(S.close(p.pid, "a"), "still open"); self.assertIsNone(p.poll())
        p.kill(); p.wait(); time.sleep(0.5); self.assertEqual(S.running(), {})


unittest.main()
