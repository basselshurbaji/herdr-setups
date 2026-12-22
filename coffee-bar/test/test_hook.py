import importlib.util, json, os, pathlib, subprocess, sys, tempfile, unittest
ROOT = pathlib.Path(__file__).resolve().parent.parent
HOOK = ROOT / "hooks/coffee-bar-activity.py"
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("hook", HOOK); hook = importlib.util.module_from_spec(spec); spec.loader.exec_module(hook)
def pre(tool, **i): return dict(hook_event_name="PreToolUse", tool_name=tool, tool_input=i)
def post(cmd, out=""): return dict(hook_event_name="PostToolUse", tool_name="Bash", tool_input=dict(command=cmd), tool_response=dict(stdout=out))
def play(*evs, s=None):
    s = {} if s is None else s
    for e in evs: hook.update(s, e, 1)
    return s
class T(unittest.TestCase):
    def test_stages(self):
        for ev, act in [(pre("Read"), "weigh"), (pre("Edit"), "brew"), (pre("Bash", command="ls -la"), "grind"), (pre("Bash", command="cd x && npm test"), "measure"),
                        (pre("Bash", command='echo "npm test"'), "grind"), (pre("Bash", command="go test ./..."), "measure"), (pre("Bash", command="CI=1 npx vitest"), "measure")]:
            self.assertEqual(play(ev)["act"], act, ev)
    def test_review_lasts_until_edit_or_stop(self):
        s = play(pre("Bash", command="gh pr diff 12"), pre("Read"))
        self.assertEqual(s["mode"], "review")
        play(post("gh pr review 12 --approve -b 'ok'"), s=s); self.assertEqual(s["verdict"], "approved")
        self.assertNotIn("mode", play(pre("Edit"), s=s))
        self.assertNotIn("mode", play(pre("Bash", command="gh pr view 12")))
        self.assertEqual(play(pre("Skill", skill="code-review"))["mode"], "review")
        self.assertEqual(play(pre("mcp__plugin_github_github__pull_request_read"))["mode"], "review")
        self.assertEqual(play(dict(hook_event_name="UserPromptSubmit", prompt="/code-review 12"))["mode"], "review")
        self.assertNotIn("mode", play(dict(hook_event_name="UserPromptSubmit", prompt="review this")))
        self.assertNotIn("mode", play(pre("Bash", command="gh pr diff"), dict(hook_event_name="Stop")))
    def test_bench_survives_edits_and_compares(self):
        out = "Benchmark 1: ./a\n  Time (mean ± σ):     %s ms ±   2.1 ms    [User: 1 ms]\n"
        s = play(pre("Bash", command="hyperfine ./a"), post("hyperfine ./a", out % "420.0"), pre("Edit"))
        self.assertEqual((s["mode"], s["act"], s["bench"]["verdict"]), ("bench", "brew", "baseline"))
        play(post("hyperfine ./a", out % "310.0"), s=s); self.assertEqual(s["bench"]["verdict"], "better")
        play(post("hyperfine ./a", out % "350.0"), s=s); self.assertEqual((s["bench"]["verdict"], s["bench"]["best"], s["bench"]["runs"]), ("worse", 310e6, 3))
    def test_go_bench(self):
        self.assertEqual(hook.timing("goos: darwin\nBenchmarkParse-10   \t  1000\t   1234.5 ns/op\t 3 B/op\n"), ("BenchmarkParse", 1234.5))
        self.assertEqual(play(pre("Bash", command="go test -bench . ./x"))["act"], "pull")
    def test_helpers_and_failures(self):
        s = play(dict(hook_event_name="SubagentStart"), dict(pre("Edit"), agent_id="a")); self.assertEqual(s, {"subs": 1})
        self.assertEqual(play(dict(hook_event_name="PostToolUseFailure"))["errT"], 1)
    def test_tools_in_use(self):
        use = lambda tool, i, **k: dict(pre(tool, **k), tool_use_id=i)
        off = lambda i: dict(hook_event_name="PostToolUse", tool_name="Bash", tool_input={}, tool_use_id=i)
        s = play(use("Bash", "a", command="npx playwright test"), use("Bash", "b", command="git log"))
        self.assertEqual({k: v[0] for k, v in s["open"].items()}, {"a": "browser", "b": "git"})
        play(off("b"), s=s); self.assertNotIn("doneT", s)  # one is still running: not thinking yet
        play(off("a"), s=s); self.assertEqual((s["doneT"], s["open"]), (1, {}))
        play(off("c"), use("Bash", "c", command="ls"), s=s); self.assertEqual(s["open"], {})  # the end landed first
        self.assertNotIn("open", play(use("Read", "d"), dict(hook_event_name="Stop")))
        for tool, cmd, want in [("mcp__claude-in-chrome__computer", "", "chrome"), ("mcp__plugin_playwright__click", "", "browser"), ("mcp__plugin_slack_slack__send", "", "slack"), ("mcp__xyz__go", "", "plug"), ("Edit", "", "edit"),
                                ("Bash", "cd x && gh pr view", "github"), ("Bash", "echo gh", "terminal"), ("ToolSearch", "", None), ("TodoWrite", "", None)]:
            self.assertEqual(hook.kind(tool, cmd), want, tool + cmd)
    def test_what_is_in_hand(self):
        for ev, what in [(pre("Read", file_path="/a/secret-dir/main.js"), "main.js"), (pre("WebFetch", url="https://u:pw@docs.x.io/a?token=1"), "docs.x.io"),
                         (pre("Bash", command="echo SECRET", description="Say hi"), "Say hi"), (pre("Grep", pattern="SECRET"), "searching the code")]:
            self.assertEqual(play(ev)["what"], what)
    def test_steps(self):
        s = play(pre("TaskCreate"), pre("TaskCreate"), pre("TaskUpdate", status="completed")); self.assertEqual(s["steps"], [1, 2]); self.assertNotIn("act", s)
        self.assertEqual(play(pre("TodoWrite", todos=[dict(status="completed"), dict(status="pending")]))["steps"], [1, 2])
    def test_new_tasks(self):
        url = "https://acme.atlassian.net/browse/PAY-12"
        done = lambda tool, res, **i: dict(hook_event_name="PostToolUse", tool_name=tool, tool_input=i, tool_response=res)
        self.assertEqual(play(done("mcp__atlassian__createJiraIssue", {"url": url}))["task"], url)
        self.assertEqual(play(done("mcp__claude_ai_Asana__create_tasks", [{"text": '{"permalink_url":"https:\\/\\/app.asana.com\\/0\\/12\\/345"}'}]))["task"], "https://app.asana.com/0/12/345")
        self.assertEqual(play(done("Bash", dict(stdout="https://github.com/a/b/issues/7\n"), command="gh issue create -t x"))["task"], "https://github.com/a/b/issues/7")
        self.assertNotIn("task", play(done("mcp__claude_ai_Asana__get_task", {"url": "https://app.asana.com/0/12/345"})))
        stop = lambda text: dict(hook_event_name="Stop", last_assistant_message=text)
        self.assertEqual(play(stop(f"Here it is: {url}."))["task"], url)
        self.assertNotIn("task", play(stop(f"{url} and https://linear.app/acme/issue/ENG-3/x")))
        self.assertEqual(play(stop("see https://linear.app/acme/issue/ENG-3"), s={"task": url})["task"], url)
    def test_asana_link(self):
        for url in ("https://app.asana.com/1/88/project/12/task/345?focus=true", "https://app.asana.com/0/12/345/f"):
            self.assertEqual(play(dict(hook_event_name="UserPromptSubmit", prompt="do " + url))["task"].rsplit("/", 1)[1], "345")
    def test_history(self):
        s = {}
        for t, ev in [(0, pre("Read")), (5000, pre("Read")), (9000, pre("Edit")), (12000, dict(hook_event_name="PostToolUseFailure")), (13000, pre("Read")), (20000, dict(hook_event_name="Stop"))]: hook.update(s, ev, t)
        self.assertEqual(s["hist"], [[0, "weigh"], [9000, "brew"], [12000, "fail"], [16000, "weigh"], [20000, "idle"]])
        self.assertLess(len(play(pre("Read"), s=dict(hist=[[0, "brew"]] * 500))["hist"]), 201)
    def test_context(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d, "x.jsonl"); u = lambda n, side: json.dumps(dict(isSidechain=side, message=dict(usage=dict(input_tokens=n, cache_read_input_tokens=5))))
            p.write_text("\n".join([u(10, False), u(99, True), "{broken"])); self.assertEqual(hook.context(str(p)), 15)
            self.assertIsNone(hook.context("/none"))
    def test_the_sessions_own_pr(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d, "x.jsonl"); link = lambda n: '{"type":"pr-link","prNumber":%d,"prUrl":"https://github.com/o/r/pull/%d"}' % (n, n)
            p.write_text("\n".join([link(1), link(2), json.dumps(dict(type="user", text=link(9))), '{"type":"pr-link","prUrl":"--web"}', '{"type":"pr-link",bro'])); self.assertEqual(hook.linked_pr(str(p)), "https://github.com/o/r/pull/2")
            p.write_text("{}\n"); self.assertIsNone(hook.linked_pr(str(p))); self.assertIsNone(hook.linked_pr(None))
    def test_process(self):
        with tempfile.TemporaryDirectory() as d:
            def go(ev, term="t9"):
                env = dict(os.environ, COFFEE_BAR_STATE=d); env.pop("HC_TERMINAL_ID", None)
                if term: env["HC_TERMINAL_ID"] = term
                r = subprocess.run([sys.executable, HOOK], input=ev if isinstance(ev, str) else json.dumps(ev), text=True, env=env, capture_output=True)
                self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
            go(pre("Read"), None); go(pre("Read"), "../x"); self.assertEqual(os.listdir(d), [])
            go(pre("Bash", command="echo SECRET")); text = pathlib.Path(d, "t9.json").read_text(); self.assertNotIn("SECRET", text); self.assertEqual(json.loads(text)["act"], "grind")
            go("not json"); go(dict(hook_event_name="SessionEnd")); self.assertNotIn("t9.json", os.listdir(d))
    def test_install_keeps_other_hooks(self):
        with tempfile.TemporaryDirectory() as d:
            app, cl = pathlib.Path(d, "app"), pathlib.Path(d, "claude"); app.mkdir(); cl.mkdir()
            mine = {"model": "x", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "mine"}]}]}}
            (cl / "settings.json").write_text(json.dumps(mine))
            env = dict(os.environ, HERDR_APP_HOME=str(app), CLAUDE_CONFIG_DIR=str(cl))
            run = lambda *a: subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=env, check=True, capture_output=True)
            run("--hooks"); run("--hooks"); s = json.loads((cl / "settings.json").read_text())
            self.assertEqual([len(s["hooks"][k]) for k in ("Stop", "PreToolUse")], [2, 1]); self.assertTrue((app / "layouts/coffee-bar.json").exists())
            run("--remove"); self.assertEqual(json.loads((cl / "settings.json").read_text()), mine); self.assertEqual(list((app / "mods").iterdir()), [])
    def test_cost(self):
        with tempfile.TemporaryDirectory() as d:
            app, cl, st = (pathlib.Path(d, n) for n in ("app", "claude", "state")); app.mkdir(); cl.mkdir()
            env = dict(os.environ, HERDR_APP_HOME=str(app), CLAUDE_CONFIG_DIR=str(cl), COFFEE_BAR_STATE=str(st), HC_TERMINAL_ID="t9")
            run = lambda *a: subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=env, check=True, capture_output=True)
            now = lambda: json.loads((cl / "settings.json").read_text())
            say = lambda text, **e: subprocess.run(now()["statusLine"]["command"], shell=True, input=text, env={**env, **e}, capture_output=True, text=True)
            event = json.dumps({"cost": {"total_cost_usd": 1.23456}, "model": {"display_name": "M"}})
            for mine in ({"model": "x"}, {"model": "x", "statusLine": {"type": "command", "command": "cat; exit 3", "padding": 0}}):
                (cl / "settings.json").write_text(json.dumps(mine)); run("--cost"); run("--cost")
                got = say(event); had = "statusLine" in mine
                self.assertEqual((got.stdout, got.returncode), (event, 3) if had else ("", 0)); self.assertEqual(now()["statusLine"].get("padding"), 0 if had else None)
                self.assertEqual(json.loads((st / "t9.cost.json").read_text()), {"usd": 1.2346}); self.assertEqual((st / "t9.cost.json").stat().st_mode & 0o777, 0o600)
                self.assertEqual(say("not json").stdout, "not json" if had else ""); self.assertEqual(json.loads((st / "t9.cost.json").read_text()), {"usd": 1.2346})
                run("--remove"); self.assertEqual(now(), mine); self.assertEqual([f for f in cl.rglob("coffee-bar*")], [])
            (cl / "settings.json").write_text("{}"); run("--cost"); other = {"statusLine": {"type": "command", "command": "new"}}
            (cl / "settings.json").write_text(json.dumps(other)); run("--remove"); self.assertEqual(now(), other)  # changed since: left alone
            subprocess.run([sys.executable, HOOK], input='{"hook_event_name":"SessionEnd"}', env=env, text=True, check=True); self.assertFalse((st / "t9.cost.json").exists())
unittest.main()
