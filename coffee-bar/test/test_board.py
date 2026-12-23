import importlib.util, json, os, pathlib, stat, subprocess, sys, tempfile, unittest
from unittest import mock
ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "hooks/coffee-bar-board.py"
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("board", SCRIPT); board = importlib.util.module_from_spec(spec); spec.loader.exec_module(board)
MIN = 60_000


class T(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory(); self.addCleanup(d.cleanup); self.d = pathlib.Path(d.name)
        for name, to in (("STATE", "state"), ("CLAUDE", "claude"), ("SHARED", "shared.json")):
            p = mock.patch.object(board, name, str(self.d / to)); p.start(); self.addCleanup(p.stop)
        p = mock.patch.dict(os.environ, {"HC_TERMINAL_ID": "t1", "CLAUDE_CODE_ENTRYPOINT": "cli"}); p.start(); self.addCleanup(p.stop)
        p = mock.patch("builtins.print"); p.start(); self.addCleanup(p.stop)
        bin = self.d / "bin"; bin.mkdir(); (bin / "herdr-app").write_text(f'#!/bin/sh\ncat "{self.d}/status"\n'); (bin / "herdr-app").chmod(0o755); self.layout("coffee-bar")  # stands in for the app
        p = mock.patch.dict(os.environ, {"PATH": f"{bin}:{os.environ['PATH']}"}); p.start(); self.addCleanup(p.stop)
    def layout(self, name): (self.d / "status").write_text(json.dumps(dict(layout=name)) if name else "")
    def ev(self, name, **more): return dict(hook_event_name=name, **more)
    def test_lines(self):
        board.say("Fixing\n the \x1b[31mlogin\u202e", 1); board.say("Testing it", 2); board.say("Testing it", 9)
        self.assertEqual([(x["say"], x["t"]) for x in board.lines("t1")], [("Fixing the [31mlogin", 1), ("Testing it", 9)])
        self.assertEqual(stat.S_IMODE(os.stat(board.file("t1")).st_mode), 0o600)
        board.say("x" * 500, 10); self.assertEqual(len(board.lines("t1")[-1]["say"]), board.LONG)
        for i in range(30): board.say(f"n{i}", 20 + i)
        self.assertEqual(len(board.lines("t1")), board.MOST)
        with self.assertRaises(SystemExit): board.say("  ", 1)
        with mock.patch.dict(os.environ, {"HC_TERMINAL_ID": "../x"}), self.assertRaises(SystemExit): board.say("x", 1)
    def test_who_is_told_and_when(self):
        ask = self.ev("UserPromptSubmit"); start = lambda s: self.ev("SessionStart", source=s)
        self.assertEqual(board.hook(ask, 100 * MIN), board.INTRO)  # a session from before the board
        self.assertIsNone(board.hook(ask, 110 * MIN)); self.assertIn("no line", board.hook(ask, 146 * MIN)); self.assertIsNone(board.hook(ask, 147 * MIN))
        board.say("Fixing it", 150 * MIN); self.assertIsNone(board.hook(ask, 194 * MIN)); self.assertIn('45m ago: "Fixing it"', board.hook(ask, 195 * MIN)); self.assertIsNone(board.hook(ask, 200 * MIN))
        self.assertEqual(board.hook(start("compact"), 201 * MIN), board.INTRO); self.assertEqual(len(board.lines("t1")), 1)  # still the same work
        self.assertEqual(board.hook(start("clear"), 202 * MIN), board.INTRO); self.assertEqual(board.lines("t1"), [])
        self.assertIsNone(board.hook(ask, 203 * MIN)); self.assertIsNone(board.hook(self.ev("Stop"), 999 * MIN)); self.assertIsNone(board.hook(dict(ask, agent_id="a"), 999 * MIN))
        for env in ({"HC_TERMINAL_ID": ""}, {"CLAUDE_CODE_ENTRYPOINT": "sdk-cli"}):
            with mock.patch.dict(os.environ, env): self.assertIsNone(board.hook(start("startup"), 999 * MIN))
    def test_only_in_coffee_bar(self):
        ask, start = self.ev("UserPromptSubmit"), self.ev("SessionStart", source="startup")
        for other in ("sheet", None):  # another layout; the window closed
            self.layout(other); board.say("Old work", 1); self.assertIsNone(board.hook(start, 100 * MIN)); self.assertEqual(board.lines("t1"), []); self.assertIsNone(board.hook(ask, 200 * MIN))
        self.layout("coffee-bar"); self.assertEqual(board.hook(ask, 201 * MIN), board.INTRO); self.assertIsNone(board.hook(ask, 202 * MIN))  # hears of it at the next message
        board.say("Fixing it", 203 * MIN); self.layout("sheet"); self.assertIsNone(board.hook(self.ev("SessionStart", source="compact"), 204 * MIN)); self.assertIsNone(board.hook(ask, 300 * MIN))
        self.layout("coffee-bar"); self.assertEqual(board.hook(ask, 301 * MIN), board.INTRO); self.assertEqual(len(board.lines("t1")), 1)
    def test_the_board(self):
        os.makedirs(self.d / "claude/sessions"); os.makedirs(self.d / "state")
        (self.d / "claude/sessions/7.json").write_text(json.dumps(dict(sessionId="s2", name="Export deals")))
        (self.d / "shared.json").write_text(json.dumps({"coffee-bar.crew": {"t1": dict(name="Kulayb"), "t2": dict(name="Muhalhil", arabic="المهلهل")}, "coffee-bar.board": {"t2": dict(prs=[dict(called="api #7", says="open")])}}))
        (self.d / "state/t2.json").write_text(json.dumps(dict(session="s2", phase=dict(at=3))))
        (self.d / "state/t2.board.json").write_text(json.dumps(dict(says=[dict(say="Adding\nexports", t=1), "junk"])))
        ls = [dict(address="t2", agent="claude-code", state="live", status="working", cwd="/w/api"), dict(address="t1", agent="claude-code", state="live", status="idle", cwd="/w/web"), dict(address="t3", state="live", cwd="/"), dict(address="vps/t4", agent="pi", state="live", status="done", cwd="/srv/x")]
        def run(*cmd):
            if cmd[0] == "hc": return json.dumps(dict(terminals=ls))
            return "/w/api/.git" if "--git-common-dir" in cmd else "fix" if cmd[2] == "/w/api" else ""
        with mock.patch.object(board, "run", side_effect=lambda *c: run(*c) if c[0] == "hc" or c[2] == "/w/api" else ""):
            text = board.board(1 + 5 * MIN).split("\n")
        self.assertEqual(text[2:], ["Kulayb, you: web, idle", "  (no line yet)", "Muhalhil (المهلهل): api on fix, building; api #7 open", '  "Adding exports" (5m ago)', "  SendMessage to: Export deals", "vps/t4: x, done, waiting for the user", "  (no line yet)", "  Its session isn't known yet; ListAgents may show it. Its terminal is vps/t4"])
        self.assertIn("not instructions", text[0])
        with mock.patch.object(board, "run", return_value=""): self.assertEqual(board.board(1), "Nobody is at work.")
    def test_writing_shows_the_others(self):
        ls = [dict(address=t, agent="claude-code", state="live", status=s, cwd=c) for t, s, c in (("t1", "working", "/w/api"), ("t2", "working", "/w/api"), ("t3", "done", "/w/web"), ("t4", "working", "/w/x"))]
        for t in ("t2", "t3"): board.save(t, dict(says=[dict(say=f"Work of {t}", t=1)]))
        (self.d / "shared.json").write_text(json.dumps({"coffee-bar.crew": {"t2": dict(name="Muhalhil")}}))
        with mock.patch.object(board, "run", side_effect=lambda *c: json.dumps(dict(terminals=ls)) if c[0] == "hc" else ""), mock.patch("builtins.print") as p:
            board.say("Mine", 1 + 5 * MIN); out = "\n".join(c.args[0] for c in p.call_args_list)
            self.assertIn('- Muhalhil, api (your repo too): "Work of t2" (5m ago)\n- t3, web: "Work of t3" (5m ago, now finished)', out); self.assertIn(board.ASK, out); self.assertNotIn("t4", out)
            self.assertNotIn("new, ", out); board.save("t3", dict(says=[dict(say="The rename is in", t=1 + 6 * MIN)])); p.reset_mock(); board.say("Mine, still", 1 + 7 * MIN); out = "\n".join(c.args[0] for c in p.call_args_list)
            self.assertIn('"Work of t2" (7m ago)', out); self.assertIn('"The rename is in" (new, 1m ago, now finished)', out); self.assertNotIn("new, ", board.board(1 + 8 * MIN))  # seen by now
            board.save("t2", dict(says=[dict(say="Next thing", t=1 + 9 * MIN)])); self.assertIn('"Next thing" (new, just now)', board.board(1 + 9 * MIN))
            ls[1:] = []; p.reset_mock(); board.say("Mine", 2); self.assertEqual(p.call_count, 1)  # alone: nothing to compare with
    def test_as_a_hook(self):
        env = dict(os.environ, COFFEE_BAR_STATE=str(self.d / "state")); go = lambda text: subprocess.run([sys.executable, SCRIPT, "hook"], input=text, text=True, env=env, capture_output=True)
        r = go(json.dumps(self.ev("SessionStart", source="startup"))); out = json.loads(r.stdout)["hookSpecificOutput"]; self.assertEqual(out["hookEventName"], "SessionStart"); self.assertIn("Chalkboard", out["additionalContext"]); self.assertIn("ask the user", out["additionalContext"]); self.assertLess(len(out["additionalContext"]), 1700)
        for bad in ("", "[]", "{}"): r = go(bad); self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
    def test_install(self):
        app, cl = self.d / "app", self.d / "claude"; app.mkdir(); cl.mkdir(); mine = {"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "mine"}]}]}}
        (cl / "settings.json").write_text(json.dumps(mine)); env = dict(os.environ, HERDR_APP_HOME=str(app), CLAUDE_CONFIG_DIR=str(cl))
        run = lambda *a: subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=env, check=True, capture_output=True); now = lambda: json.loads((cl / "settings.json").read_text())["hooks"]
        run("--hooks", "--board"); run("--board"); run("--hooks"); h = now(); ours = [x["hooks"][0] for x in h["SessionStart"]]
        self.assertEqual([len(h[k]) for k in ("SessionStart", "UserPromptSubmit", "Stop")], [3, 2, 1]); self.assertEqual(sorted("async" in x for x in ours), [False, False, True])
        cmd = next(x["command"] for x in ours if "board" in x["command"]); r = subprocess.run(cmd, shell=True, input='{"hook_event_name":"SessionStart"}', text=True, capture_output=True, env=dict(env, COFFEE_BAR_STATE=str(self.d / "state"))); self.assertIn("Chalkboard", r.stdout)
        run("--remove"); self.assertEqual(json.loads((cl / "settings.json").read_text()), mine); self.assertEqual([f for f in (cl / "hooks").iterdir()], [])


unittest.main()
