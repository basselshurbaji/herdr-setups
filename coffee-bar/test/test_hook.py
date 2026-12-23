import contextlib, importlib.util, io, json, os, pathlib, plistlib, re, shutil, subprocess, sys, tempfile, unittest, unittest.mock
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
    def test_who_was_written_to_but_not_what(self):
        with tempfile.TemporaryDirectory() as d:
            for pid, more in ((7, dict(sessionId="old", parkedJobId="x")), (8, dict(sessionId="s8")), (9, dict(sessionId="s9", name="Web"))):
                (pathlib.Path(d) / f"{pid}.json").write_text(json.dumps(dict(dict(name="Api", messagingSocketPath=f"/tmp/{pid}.sock"), **more)))
            (pathlib.Path(d) / "bad.json").write_text("[")
            def send(to, name="PostToolUse", ok=True, **i): return dict(hook_event_name=name, tool_name="SendMessage", tool_input=dict(dict(to=to, message="secret plan", summary="secret"), **i), tool_response=dict(success=ok))
            old, hook.SESSIONS = hook.SESSIONS, d
            try:
                for to, want in (("Api", "s8"), ("Api [07ab3f]", "s8"), ("uds:/tmp/9.sock", "s9"), ("Web", "s9")):
                    s = play(send(to)); self.assertEqual(s["notes"], [{"to": want, "t": 1}], to); self.assertNotIn("secret", json.dumps(s))
                self.assertEqual(play(dict(send("Web"), agent_id="h"))["notes"][0]["to"], "s9")  # a helper writes in its agent's name
                for ev in (send("main"), send(""), send("Web", ok=False), send("Web", message=""), send("Web", name="PreToolUse"), send("Web", name="PostToolUseFailure")): self.assertNotIn("notes", play(ev))
                self.assertEqual(len(play(*[send("Web")] * 9)["notes"]), 5)
            finally: hook.SESSIONS = old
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
    def test_a_workflows_helper(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            ev = dict(hook_event_name="SubagentStart", agent_id="a1", transcript_path=f"{d}/x.jsonl"); s = play(ev)
            self.assertEqual(s["helpers"]["a1"]["what"], "")  # nothing written yet
            w = f"{d}/x/subagents/workflows/wf_1"; os.makedirs(w); open(f"{w}/agent-a1.jsonl", "w").close()
            with open(f"{w}/agent-a1.meta.json", "w") as f: f.write('{"description": "test:walks"}')
            play(dict(pre("Read"), agent_id="a1"), s=s); self.assertEqual((s["helpers"]["a1"]["what"], s["helpers"]["a1"]["log"]), ("test:walks", f"{w}/agent-a1.jsonl"))

    def test_helpers_and_failures(self):
        on, off = (lambda i: dict(hook_event_name="SubagentStart", agent_id=i)), (lambda i: dict(hook_event_name="SubagentStop", agent_id=i))
        s = play(on("a"), dict(pre("Edit"), agent_id="a")); self.assertEqual((list(s), s["helpers"]["a"]["t"]), (["helpers"], 1))
        play(on("b"), dict(hook_event_name="Stop"), s=s); self.assertEqual(list(s["helpers"]), ["a", "b"])  # they go on in the background
        play(off("a"), dict(pre("Edit"), agent_id="a"), s=s); self.assertEqual([k for k, h in s["helpers"].items() if not h.get("end")], ["b"])  # done, still listed
        hook.update(s, dict(hook_event_name="Stop"), 1_000_000); self.assertEqual(s["helpers"], {})  # cut off, never said so
        self.assertEqual(play(dict(hook_event_name="PostToolUseFailure"))["errT"], 1)
    def test_a_helper_has_its_own_stage(self):
        ask, on = dict(hook_event_name="UserPromptSubmit", prompt="x"), (lambda i="h": dict(hook_event_name="SubagentStart", agent_id=i))
        by = lambda e, i="h", **k: dict(e, agent_id=i, **k); at = lambda s, i="h": s["helpers"][i].get("at")
        edit, read, tests = pre("Edit", file_path="/w/a.js"), pre("Read", file_path="/w/a.js"), pre("Bash", command="npm test")
        s = play(ask, read, on()); self.assertIsNone(at(s))  # nothing done yet: with its barista
        want = [(read, 2), (tests, 2), (edit, 3), (read, 3), (tests, 4), (read, 4), (pre("Bash", command="git push"), 4), (edit, 3)]
        for e, n in want: self.assertEqual(at(play(by(e), s=s)), n, e)
        self.assertEqual((s["phase"]["at"], s["phase"]["seen"]), (2, [1, 2, 3]))  # its barista stays where it is, but something was built
        self.assertEqual(play(tests, s=s)["phase"]["at"], 4)
        self.assertEqual(at(play(ask, edit, on(), by(tests))), 4)  # tests what its barista built
        self.assertEqual(at(play(ask, on(), by(edit, permission_mode="plan"))), 2)
        self.assertEqual(at(play(dict(ask, prompt="/code-review 12"), on(), by(read))), 4)  # reads for a review
        self.assertEqual(at(play(ask, on(), by(pre("Bash", command="gh pr diff 3")))), 4)
        self.assertIsNone(at(play(ask, on(), by(pre("Bash", command="git push")))))  # never at Serve
        self.assertIsNone(at(play(ask, on(), by(pre("StructuredOutput")))))
        self.assertEqual(at(play(on(), by(edit))), 3)  # its barista started before the hook was there
        cmd = "sed -i '' 's/a/b/' x.js && npm test"; s = play(ask, on(), by(pre("Bash", command=cmd))); self.assertEqual(at(s), 3); self.assertEqual(at(play(by(post(cmd)), s=s)), 4)
        s = play(ask, edit, dict(hook_event_name="Stop"), on(), by(edit)); self.assertTrue(s["phase"]["over"])  # it goes on alone: the next thing you ask is new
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
    def test_phases(self):
        ask, stop, sh = dict(hook_event_name="UserPromptSubmit", prompt="add it"), dict(hook_event_name="Stop"), lambda c: pre("Bash", command=c)
        at = lambda *e, s=None: play(*e, s=s)["phase"]
        self.assertEqual(at(ask), {"at": 1, "seen": [1]})
        self.assertEqual(at(ask, pre("Read"), sh("npm test"))["at"], 2)  # tests before a change are still finding out
        s = play(ask, pre("Read"), pre("Edit", file_path="/w/a.js")); self.assertEqual(s["phase"], {"at": 3, "seen": [1, 2, 3]})
        self.assertEqual(at(pre("Read"), sh("ls"), s=s)["at"], 3)  # one more look moves nobody back
        self.assertEqual(at(sh("npx eslint ."), s=s)["at"], 4)
        self.assertEqual(at(pre("Edit", file_path="/w/a.js"), s=s), {"at": 3, "seen": [1, 2, 3, 4], "round": 2})
        self.assertEqual(at(sh("npm test"), sh("git commit -m 'x'"), s=s)["at"], 5)
        self.assertEqual(at(ask, s=s)["at"], 5)  # said while it works: the same request
        self.assertEqual(at(stop, ask, s=s), {"at": 1, "seen": [1]})
        self.assertNotIn("phase", play(pre("Edit", file_path="/w/a.js")))  # started before the hook was there
    def test_a_waiting_message_is_a_new_request(self):
        ask, stop, new = dict(hook_event_name="UserPromptSubmit", prompt="x"), dict(hook_event_name="Stop"), {"at": 1, "seen": [1]}
        for order in [(stop, ask), (ask, stop)]:  # both within a moment, in either order
            s = play(ask, pre("Edit", file_path="/w/a.js"))
            for e in order: hook.update(s, e, 50_000)
            self.assertEqual(s["phase"], new)
        s = play(ask, pre("Edit", file_path="/w/a.js")); hook.update(s, ask, 50_000); hook.update(s, stop, 90_000)
        self.assertEqual((s["phase"]["at"], s["phase"]["over"]), (3, True))  # said while it worked
    def test_phases_of_one_command(self):
        ask, cmd = dict(hook_event_name="UserPromptSubmit", prompt="x"), "sed -i '' 's/a/b/' x.js && npm test && git commit -qm y"
        s = play(ask, pre("Bash", command=cmd)); self.assertEqual(s["phase"]["at"], 3)
        self.assertEqual(play(post(cmd), s=s)["phase"], {"at": 5, "seen": [1, 3, 4, 5]})
        for c, want in [("cat > /tmp/x <<'E'\nhi\nE", 2), ("cat > src/x.js <<'E'\nhi\nE", 3), ("cd /private/tmp/a && cat > x.py <<'E'\nhi\nE", 2), ("python3 - <<'E'\nopen('a','w').write('')\nE", 3), ("python3 - <<'E'\nprint(1)\nE", 2),
                        ("ls 2>/dev/null", 2), ("echo 'git push'", 2), ("git push", 5), ("gh pr diff 3", 4), ("cd ~/w && tsc", 2)]:
            self.assertEqual(play(ask, pre("Bash", command=c))["phase"]["at"], want, c)
        self.assertEqual(play(ask, pre("Edit", file_path="/private/tmp/a.py"))["phase"]["at"], 2)
        self.assertEqual(play(ask, dict(pre("Edit", file_path="/w/a.js"), permission_mode="plan"))["phase"]["at"], 2)
        self.assertEqual(play(dict(ask, prompt="/code-review 12"))["phase"]["at"], 4)
    def test_effort(self):
        lv = lambda l, **k: dict(pre("Read"), effort={"level": l}, **k)
        s = play(lv("high")); self.assertEqual((s["effort"], s["effortT"]), ("high", 1))
        play(lv("low", agent_id="a"), pre("Read"), lv("odd"), dict(pre("Read"), effort="max"), s=s); self.assertEqual(s["effort"], "high")
        play(dict(hook_event_name="SessionStart", source="clear"), s=s); self.assertEqual(s["effort"], "high")
        play(dict(hook_event_name="SessionStart", source="startup"), s=s); self.assertNotIn("effort", s)
    def test_context(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d, "x.jsonl"); u = lambda n, side: json.dumps(dict(isSidechain=side, message=dict(usage=dict(input_tokens=n, cache_read_input_tokens=5))))
            p.write_text("\n".join([u(10, False), u(99, True), "{broken"])); self.assertEqual(hook.context(str(p)), 15)
            self.assertIsNone(hook.context("/none"))
    def test_the_sessions_own_prs(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d, "x.jsonl"); url = "https://github.com/o/r/pull/%d"; link = lambda n: '{"type":"pr-link","prNumber":%d,"prUrl":"%s"}' % (n, url % n)
            of = lambda *l: (p.write_text("\n".join(l)), hook.linked_prs(str(p)))[1]
            self.assertEqual(of(link(1), link(2), json.dumps(dict(type="user", text=link(9))), '{"type":"pr-link","prUrl":"--web"}', '{"type":"pr-link",bro'), ([url % 1, url % 2], url % 2))
            self.assertEqual(of(link(1), link(2), link(1)), ([url % 1, url % 2], url % 1))  # back on the first: the order stays
            many = of(*(link(n) for n in range(1, 21)), link(1)); self.assertEqual((len(many[0]), many[0][0], many[0][1], many[1]), (hook.PRS, url % 1, url % 10, url % 1))
            self.assertEqual(of("{}"), ([], None)); self.assertEqual(hook.linked_prs(None), ([], None))
            of(link(1), link(2)); s = play(dict(hook_event_name="Stop", transcript_path=str(p))); self.assertEqual((s["prs"], s["pr"]), ([url % 1, url % 2], url % 2))
    def test_process(self):
        with tempfile.TemporaryDirectory() as d:
            def go(ev, term="t9", via="cli"):
                env = dict(os.environ, COFFEE_BAR_STATE=d, CLAUDE_CODE_ENTRYPOINT=via); env.pop("HC_TERMINAL_ID", None)
                if term: env["HC_TERMINAL_ID"] = term
                r = subprocess.run([sys.executable, HOOK], input=ev if isinstance(ev, str) else json.dumps(ev), text=True, env=env, capture_output=True)
                self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
            go(pre("Read"), None); go(pre("Read"), "../x"); self.assertEqual(os.listdir(d), [])
            go(pre("Bash", command="echo SECRET")); text = pathlib.Path(d, "t9.json").read_text(); self.assertNotIn("SECRET", text); self.assertEqual(json.loads(text)["act"], "grind")
            for ev in ("SessionStart", "SessionEnd"): go(dict(hook_event_name=ev), via="sdk-cli")  # a `claude -p` the agent runs in its terminal
            self.assertEqual(pathlib.Path(d, "t9.json").read_text(), text)
            go("not json"); go(dict(hook_event_name="SessionEnd")); self.assertNotIn("t9.json", os.listdir(d))
    def test_install_keeps_other_hooks(self):
        with tempfile.TemporaryDirectory() as d:
            app, cl = pathlib.Path(d, "app"), pathlib.Path(d, "claude"); app.mkdir(); cl.mkdir()
            mine = {"model": "x", "hooks": {"Stop": [{"hooks": [{"type": "command", "command": "mine"}]}]}}
            (cl / "settings.json").write_text(json.dumps(mine))
            env = dict(os.environ, HOME=d, COFFEE_BAR_STATE=str(pathlib.Path(d, "state")), HERDR_APP_HOME=str(app), CLAUDE_CONFIG_DIR=str(cl))
            run = lambda *a: subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=env, check=True, capture_output=True)
            run("--hooks"); run("--hooks"); s = json.loads((cl / "settings.json").read_text())
            self.assertEqual([len(s["hooks"][k]) for k in ("Stop", "PreToolUse")], [2, 1]); self.assertTrue((app / "layouts/coffee-bar.json").exists())
            run("--remove"); self.assertEqual(json.loads((cl / "settings.json").read_text()), mine); self.assertEqual(list((app / "mods").iterdir()), [])
    def test_cost(self):
        with tempfile.TemporaryDirectory() as d:
            app, cl, st = (pathlib.Path(d, n) for n in ("app", "claude", "state")); app.mkdir(); cl.mkdir()
            env = dict(os.environ, HOME=d, HERDR_APP_HOME=str(app), CLAUDE_CONFIG_DIR=str(cl), COFFEE_BAR_STATE=str(st), HC_TERMINAL_ID="t9")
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
    def fresh(self):
        """A stranger's Mac: a home with a space in its name, Herdr opened once, and a run(...) of the installer that says how it ended."""
        d = tempfile.TemporaryDirectory(); self.addCleanup(d.cleanup); home = pathlib.Path(d.name).resolve() / "my home"; app, cl = home / ".config/herdr-app", home / ".claude"; app.mkdir(parents=True)
        self.env = {"HOME": str(home), "PATH": "/usr/bin:/bin"}
        return home, app, cl, lambda *a: subprocess.run([sys.executable, ROOT / "tools/install.py", *a], env=self.env, capture_output=True, text=True)
    def test_install_with_one_command(self):
        home, app, cl, run = self.fresh(); cl.mkdir(); now = lambda: (cl / "settings.json").read_text(); board = cl / "hooks/coffee-bar-board.py"
        r = run(); self.assertEqual((r.returncode, r.stderr), (0, "")); self.assertIn("layout.switch", r.stdout)
        first = now(); self.assertIn("coffee-bar-activity.py", first); self.assertIn("coffee-bar-board.py", first); self.assertIn("coffee-bar-cost.py", first); self.assertIn("coffee-bar.next", (app / "keys.json").read_text())
        (app / "keys.json").write_text("{}"); board.write_text("old")  # an update: no shortcut comes back that you took out, no script stays old, nothing else moves
        self.assertIn("Updated", run().stdout); self.assertEqual((now(), (app / "keys.json").read_text()), (first, "{}")); self.assertGreater(len(board.read_text()), 100); self.assertEqual(list(cl.glob("*.before-*")), [])
        run("--remove"); run("--hooks"); run(); self.assertNotIn("coffee-bar-board.py", now())  # what you left out stays out
        board.write_text("old"); run("--layout"); self.assertGreater(len(board.read_text()), 100)
    def test_install_asks(self):
        import pty
        def talk(*says):
            """Answers the installer in a terminal, one line at a time."""
            home, app, cl, _ = self.fresh(); cl.mkdir(); (home / ".local/bin").mkdir(parents=True); do = home / ".local/bin/herdr-app"; do.write_text(f'#!/bin/sh\n[ "$1" = do ] && echo "$@" >> "{home}/did"\nexit 0\n'); do.chmod(0o755)
            a, b = pty.openpty(); p = subprocess.Popen([sys.executable, ROOT / "tools/install.py"], env=self.env, stdin=b, stdout=b, stderr=b); os.close(b); out, left = "", list(says)
            while True:
                try: got = os.read(a, 9999).decode()
                except OSError: got = ""
                if not got: break
                out += got
                if left and re.search(r"(café|no): $", out): os.write(a, (left.pop(0) + "\n").encode()); out += "\n"
            os.close(a); self.assertEqual((p.wait(), left), (0, []), out)
            s = (cl / "settings.json").read_text() if (cl / "settings.json").exists() else ""; keys = (app / "keys.json").exists()
            return [n for n, had in (("hooks", "activity.py" in s), ("board", "board.py" in s), ("keys", keys), ("cost", "cost.py" in s)) if had], (home / "did").exists(), out
        every = ["hooks", "board", "keys", "cost"]
        for said in ("", "all"): self.assertEqual(talk(said, "")[:2], (every, True))
        self.assertEqual(talk("1, 3", "n")[:2], (["hooks", "keys"], False)); self.assertEqual(talk("2", "n")[0], ["board"]); self.assertEqual(talk("0", "")[:2], ([], True))
        got, did, out = talk("5", "chalkboard", "0 1", "4", "n"); self.assertEqual(got, ["cost"]); self.assertEqual(out.count("Those are the numbers"), 3); self.assertIn("Settings > Look", out)
    def test_the_command_for_windows(self):
        spec = importlib.util.spec_from_file_location("install", ROOT / "tools/install.py"); I = importlib.util.module_from_spec(spec)
        with contextlib.suppress(SystemExit), unittest.mock.patch.object(sys, "argv", ["x", "--help"]), contextlib.redirect_stdout(io.TextIOWrapper(io.BytesIO())): spec.loader.exec_module(I)
        I.WINDOWS, I.python = True, lambda: "python3"
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d, "a b.py"); f.write_text("import sys\nif __name__ == '__main__': print(sys.argv[1:], __file__, sys.stdin.read()); sys.exit(3)"); shells = [["sh", "-c"]] + ([["pwsh", "-NoProfile", "-Command"]] if shutil.which("pwsh") else [])
            for sh in shells:
                go = lambda p: subprocess.run([*sh, I.call(p, " hook")], input="é", text=True, capture_output=True)
                r = go(f); self.assertEqual(r.stdout.strip(), f"['hook'] {f} é"); self.assertNotEqual(r.returncode, 0); r = go(f.with_name("gone.py")); self.assertEqual((r.returncode, r.stdout, r.stderr), (0, "", ""))
    def test_install_without_claude_code(self):
        home, app, cl, run = self.fresh(); r = run(); self.assertEqual(r.returncode, 0); self.assertIn("Claude Code isn't", r.stdout); self.assertFalse(cl.exists()); self.assertTrue((app / "layouts/coffee-bar.json").exists())
        self.assertEqual(run("--hooks").returncode, 0); self.assertTrue((cl / "settings.json").exists())  # asked for by name
    def test_install_says_what_to_do(self):
        home, app, cl, run = self.fresh(); cl.mkdir(); s = cl / "settings.json"
        def no(*a):
            r = run(*a); self.assertEqual(r.returncode, 1); self.assertNotIn("Traceback", r.stderr); return r.stderr
        for bad in ('{"a": 1, // mine\n}', "[]", '{"hooks": []' , '{"hooks": {"Stop": null}}'):
            s.write_text(bad)
            for a in ((), ("--hooks",), ("--remove",)): self.assertIn("Nothing was changed", no(*a))
            self.assertEqual((s.read_text(), list(app.iterdir())), (bad, []))
        self.assertEqual(run("--layout", "--keys").returncode, 0); self.assertEqual(s.read_text(), bad)
        for ok in ("", '{"hooks": null}'): s.write_text(ok); self.assertEqual(run().returncode, 0); run("--remove"); self.assertNotIn("coffee-bar", s.read_text())
        self.assertIn("--hoks", no("--hoks")); self.assertIn("alone", no("--remove", "--hooks")); self.assertEqual(run("--help").returncode, 0)
        (app / "keys.json").write_text("{ // mine\n}"); r = run("--keys"); self.assertIn("by hand", r.stdout); self.assertNotIn("Shortcuts added", r.stdout)
        shutil.rmtree(app / "mods"); app.chmod(0o500); err = no(); self.assertIn("run the same command again", err)
        app.chmod(0o700); app.rename(home / "gone"); self.assertIn("open it once", no())
    def test_install_an_older_herdr(self):
        home, app, cl, run = self.fresh(); at = home / "Herdr.app/Contents"; (at / "MacOS").mkdir(parents=True); (at / "MacOS/Herdr").touch(mode=0o755); (home / ".local/bin").mkdir(parents=True); (home / ".local/bin/herdr-app").symlink_to(at / "MacOS/Herdr")
        for v, old in (("0.1.9", True), ("0.1.21", False), ("0.2.0", False)):
            (at / "Info.plist").write_bytes(plistlib.dumps({"CFBundleShortVersionString": v}))
            if sys.platform != "darwin": (at / "MacOS/Herdr").write_text(f"#!/bin/sh\necho herdr-app {v}\n")  # elsewhere it's asked
            r = run(); self.assertEqual((r.returncode, f"You have Herdr {v}" in r.stdout), (0, old), v)
        self.assertIn(f"{home}/.local/bin/herdr-app", r.stdout)  # this terminal doesn't find it by its name
    def test_remove_gives_everything_back(self):
        home, app, cl, run = self.fresh(); (home / "dots").mkdir(); cl.mkdir(); real, link = home / "dots/claude.json", cl / "settings.json"
        mine, keys = '{"env": {"KEY": "é"},\n "hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "mine"}]}]}}', '{"global": {"ctrl-1":   "x"}}'
        real.write_text(mine); real.chmod(0o600); link.symlink_to(real); (app / "keys.json").write_text(keys); (home / ".config/coffee-bar").mkdir(); (home / ".config/coffee-bar/settings.json").write_text("{}")
        state = home / ".local/state/coffee-bar"; state.mkdir(parents=True); (state / "t1.json").write_text("{}"); (state / ".lock").touch(); (app / "data/coffee-bar").mkdir(parents=True); (app / "data/files").mkdir(); shared = '{"theirs": 1, "coffee-bar.board": {}}'; (app / "shared.json").write_text(shared)
        run("--cost"); run("--hooks", "--board", "--keys"); self.assertTrue(link.is_symlink()); self.assertEqual(real.stat().st_mode & 0o777, 0o600)
        for f in cl.glob("*.before-*"): self.assertEqual(f.stat().st_mode & 0o777, 0o600)
        self.assertEqual(len(list(cl.glob("*.before-*"))), 2)  # one for each time it changed
        r = run("--remove"); self.assertEqual((r.returncode, real.read_text(), (app / "keys.json").read_text()), (0, mine, keys)); self.assertTrue(link.is_symlink()); self.assertIn(".config/coffee-bar", r.stdout); self.assertIn("shared.json", r.stdout); self.assertEqual((app / "shared.json").read_text(), shared)
        left = [f for at in (app, cl, home / ".local") for f in at.rglob("*coffee-bar*") if ".before-" not in f.name]; self.assertEqual(left, []); self.assertTrue((app / "data/files").exists())
        run("--hooks"); shutil.rmtree(app); self.assertEqual(run("--remove").returncode, 0); self.assertEqual(real.read_text(), mine)  # also once Herdr itself is gone
    def test_the_board_leaves_nothing_behind(self):
        home, app, cl, run = self.fresh(); run("--board"); st, bin = home / ".local/state/coffee-bar", home / ".local/bin"; st.mkdir(parents=True); bin.mkdir()
        go = lambda *a, i="", **e: subprocess.run([sys.executable, cl / "hooks/coffee-bar-board.py", *a], env=dict(self.env, HC_TERMINAL_ID="t1", **e), input=i, text=True, capture_output=True)
        def hc(says, code=0): (bin / "hc").write_text(f"#!/bin/sh\ncat <<'E'\n{says}\nE\nexit {code}\n"); (bin / "hc").chmod(0o755)
        ls = lambda *t: json.dumps(dict(terminals=[dict(address=a, state=s) for a, s in t]))
        for t in ("t1", "t2", "t3", "t4", "t5"):
            for end in (".json", ".cost.json", ".board.json"): (st / (t + end)).write_text("{}"); t != "t4" and os.utime(st / (t + end), (1, 1))
        there = lambda: sorted({f.name.split(".")[0] for f in st.glob("t*")}); every = ["t1", "t2", "t3", "t4", "t5"]
        for says, code in (("", 1), ("not json", 0), ("[]", 0), ("{}", 0), (ls(), 0), (ls(("t3", "finished")), 1)): hc(says, code); go(); self.assertEqual(there(), every, says)  # hc failed, or doesn't know
        hc(ls(("t1", "live"), ("t2", "live"), ("t3", "finished"), ("t4", "finished"), ("mac/t5", "finished"))); go("say", "hi"); self.assertEqual(there(), ["t1", "t2", "t4", "t5"])  # t4 is from today, t5 not listed here
        end = '{"hook_event_name":"SessionEnd"}'; go("hook", i=end, CLAUDE_CODE_ENTRYPOINT="sdk-cli"); self.assertTrue((st / "t1.board.json").exists())
        self.assertIn("SessionEnd", json.loads((cl / "settings.json").read_text())["hooks"]); go("hook", i=end); self.assertFalse((st / "t1.board.json").exists()); self.assertTrue((st / "t2.board.json").exists())
    def test_a_missing_script_stops_nobody(self):
        home, app, cl, run = self.fresh(); run("--hooks", "--board"); table = json.loads((cl / "settings.json").read_text())["hooks"]; shutil.rmtree(cl / "hooks")
        for h in [h for groups in table.values() for g in groups for h in g["hooks"]]: self.assertEqual(subprocess.run(h["command"], shell=True, env=self.env, input="{}", text=True, capture_output=True).returncode, 0)
    def test_the_board_finds_herdr_with_a_bare_path(self):
        home, app, cl, run = self.fresh(); run("--board"); bin = home / ".local/bin"; bin.mkdir(parents=True); (bin / "herdr-app").write_text('#!/bin/sh\necho \'{"layout":"coffee-bar"}\'\n'); (bin / "herdr-app").chmod(0o755)
        cmd = json.loads((cl / "settings.json").read_text())["hooks"]["SessionStart"][0]["hooks"][0]["command"]
        r = subprocess.run(cmd, shell=True, env=dict(self.env, HC_TERMINAL_ID="t9"), input='{"hook_event_name":"SessionStart"}', text=True, capture_output=True); self.assertIn("Chalkboard", r.stdout)
unittest.main()
