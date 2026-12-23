#!/usr/bin/env python3
"""Coffee Bar (Herdr layout): tells the café what a Claude Code agent is doing.

A Claude Code hook. Writes one small file per terminal, <state>/<HC_TERMINAL_ID>.json, readable only by you:
the kind of activity, the name of the file or site in hand, Claude's own one-line description of a command,
counts, timings, the effort level, the session's id, which kinds of tools were used, which session it messaged and when, the links of the session's pull requests, and of its task (Asana, Jira, Linear, a GitHub issue). For each subagent, how far it is, what it was sent for and where Claude Code keeps its log, so you can open it. Never prompts, messages, code, other full paths or commands.
Outside Herdr it does nothing. No network. Failures are silent, so it can't get in Claude's way.
"""
import glob, json, os, re, sys, time
try:
    import fcntl
except ImportError:  # Windows
    import msvcrt

STATE = os.environ.get("COFFEE_BAR_STATE") or os.path.expanduser("~/.local/state/coffee-bar")
SESSIONS = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude"), "sessions")
READ = {"Read", "Grep", "Glob", "LS", "NotebookRead", "LSP", "WebSearch", "WebFetch", "ToolSearch"}
EDIT = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
# Commands count only at the start of a command, not inside quotes or heredocs.
AT = r"(?:^|[;&|(]\s*)(?:\w+=\S*\s+)*(?:(?:time|npx|bunx|uv run|poetry run|pnpm exec)\s+)?"
TEST = re.compile(AT + r"(?:(?:npm|pnpm|yarn|bun|deno)\s+(?:run\s+)?test|vitest|jest|pytest|python3?\s+-m\s+(?:pytest|unittest)|node\s+--test|playwright\s+test|cargo\s+(?:test|nextest)|go\s+test|rspec|phpunit|mix\s+test|make\s+test)\b", re.M)
BENCH = re.compile(AT + r"(?:hyperfine\b|k6\s+run\b|wrk\b|autocannon\b|pytest\b[^\n;|&]*--benchmark-only|go\s+test\b[^\n;|&]*\s-bench\b|cargo\s+bench\b|vitest\s+bench\b|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?bench)", re.M)
REVIEW = re.compile(AT + r"gh\s+pr\s+(?:diff|review|checkout)\b", re.M)
COMMIT = re.compile(AT + r"git\s+(?:-C\s+\S+\s+)?commit\b", re.M)
LINT = re.compile(AT + r"(?:(?:npm|pnpm|yarn|bun|deno|make|just)\s+(?:run\s+)?(?:lint|typecheck|type-check|check|format:check|validate)|eslint|tsc|biome\s+(?:check|ci|lint)|prettier\b[^\n;|&]*--check|ruff|mypy|pyright|flake8|pylint|cargo\s+(?:clippy|check)|go\s+vet|golangci-lint|rubocop|shellcheck|swiftlint|ktlint)\b", re.M)
SHIP = re.compile(AT + r"(?:git\s+(?:-C\s+\S+\s+)?(?:commit|push)|gh\s+pr\s+(?:create|merge|review|comment|ready|edit)|gh\s+release\s+create|npm\s+publish)\b", re.M)
# Commands that change a project's files. Scratch files, wherever they are, don't count.
WRITE = re.compile(AT + r"(?:sed\s+(?:-\w+\s+)*-i|perl\s+-\w*i|git\s+(?:apply|am)\b|patch\s|(?:cat|echo|printf|tee)\b[^\n;|&>]*>{1,2}\s*(?!/dev/|/tmp/|/private/|/var/|[$'\"&])[\w~./])", re.M)
SCRIPT = re.compile(AT + r"(?:python3?|node|ruby)\s+-(?:\s|$)", re.M)
SCRIPT_WRITES = re.compile(r"open\([^)\n]*,\s*['\"][wa]|\.write_text\(|writeFileSync\(|File\.write\(")
CD = re.compile(AT + r"cd\s+(\S+)", re.M)
ASIDE = re.compile(r"^(?:/private)?/(?:tmp|var)/|/\.claude/")
PR_DONE_TOOL = re.compile(r"github.*(?:create_pull_request|merge_pull_request|review_write|submit.*review|push_files|create_or_update_file)", re.I)
PR_TOOL = re.compile(r"github.*(?:pull_request|pr)_(?:read|review|diff|files)|github.*(?:get_pull_request|review)", re.I)
REVIEW_SKILL = re.compile(r"^/?(?:[\w-]+:)?(?:code-review|review|security-review)\b")
TASK = re.compile(r"https://(?:app\.asana\.com/(?:1/\d+/(?:[a-z]+/\d+/)*task/\d+|0/\d+/\d+)|[\w.-]+(?:/[\w-]+)*/browse/[A-Z][A-Z0-9_]+-\d+|linear\.app/[\w-]+/issue/[A-Z][A-Z0-9]*-\d+|github\.com/[\w.-]+/[\w.-]+/issues/\d+)")
NEW_TASK_TOOL = re.compile(r"^mcp__.*(?:asana|jira|atlassian|linear|github).*(?:create|save).*(?:task|issue|ticket)", re.I)
NEW_TASK = re.compile(AT + r"(?:gh\s+issue\s+create|acli\s+jira\b.*\bcreate|jira\s+issue\s+create)\b", re.M)
PRS = 12  # a long session can touch many: the ones worked on last
UNIT = {"ns": 1, "µs": 1e3, "μs": 1e3, "us": 1e3, "ms": 1e6, "s": 1e9}


RUNS = [("browser", re.compile(AT + r"(?:playwright|puppeteer|cypress|playwright-cli|agent-browser)\b", re.M)), ("github", re.compile(AT + r"gh\b", re.M)), ("git", re.compile(AT + r"git\b", re.M)),
        ("docker", re.compile(AT + r"(?:docker|docker-compose|podman)\b", re.M)), ("kubernetes", re.compile(AT + r"(?:kubectl|helm|k9s)\b", re.M))]
SERVERS = ["github", "slack", "asana", "notion", "figma", "linear", "datadog", "sentry"]


def kind(tool, cmd):
    """Which tool this is, for its icon. None for Claude's own housekeeping."""
    if tool == "Bash":
        return next((k for k, r in RUNS if r.search(cmd)), "terminal")
    if tool.startswith("mcp__"):
        server = tool.split("__")[1].lower()
        if "claude-in-chrome" in server:
            return "chrome"
        if re.search(r"browser|playwright|puppeteer|chrome", server):
            return "browser"
        return next((k for k in SERVERS if k in server), "plug")
    if tool in EDIT:
        return "edit"
    return {"Read": "file", "NotebookRead": "file", "Grep": "search", "Glob": "search", "LS": "search", "LSP": "search",
            "WebSearch": "web", "WebFetch": "web", "Agent": "helper", "Task": "helper"}.get(tool)


def bare(cmd):
    cmd = re.sub(r"<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n.*?\n\s*\1\b", " ", cmd, flags=re.S)
    return re.sub(r"'[^']*'|\"(?:\\.|[^\"\\])*\"", "''", cmd)


def timing(out):
    """First result of hyperfine or `go test -bench`, as (name, nanoseconds). Lower is better in both."""
    out = re.sub(r"\x1b\[[0-9;]*m", "", out)
    m = re.search(r"Time \(mean ± σ\):\s+([\d.]+)\s*(ns|[µμu]s|ms|s)\b", out) or re.search(r"Time \(abs ≡\):\s+([\d.]+)\s*(ns|[µμu]s|ms|s)\b", out)
    if m:
        return "hyperfine", float(m[1]) * UNIT[m[2]]
    m = re.search(r"^(Benchmark\S+?)(?:-\d+)?\s+\d+\s+([\d.]+) ns/op", out, re.M)
    return (m[1], float(m[2])) if m else None


def about(tool, inp):
    """What is in hand, in a few words."""
    text = ""
    if tool in ("Read", "NotebookRead", "LSP") or tool in EDIT:
        text = os.path.basename(str(inp.get("file_path") or inp.get("notebook_path") or ""))
    elif tool in ("Grep", "Glob", "LS", "ToolSearch"):
        text = "searching the code" if tool != "ToolSearch" else "looking for tools"
    elif tool == "WebSearch":
        text = "searching the web"
    elif tool == "WebFetch":
        text = re.sub(r"^\w+://(?:[^/@]*@)?([^/:?#]+).*", r"\1", str(inp.get("url") or ""), flags=re.S)
    elif tool in ("Bash", "Agent", "Task"):
        text = str(inp.get("description") or "")
    elif tool == "Skill":
        text = str(inp.get("skill") or "")
    elif tool.startswith("mcp__"):
        text = tool.split("__")[1].replace("plugin_", "").replace("claude_ai_", "").replace("_", " ").strip()
    return " ".join(text.split())[:80]


def errand(log):
    """What a subagent was sent for, in the few words Claude gave it."""
    try:
        with open(re.sub(r"\.jsonl$", ".meta.json", log)) as f:
            return " ".join(str(json.load(f).get("description") or "").split())[:80]
    except (OSError, ValueError, AttributeError):
        return ""


def meet(h):
    """Finds a subagent's log, which may only appear a moment after it starts, and what it was sent for. A workflow keeps its own folder."""
    if not os.path.exists(h["log"]):
        folder, name = os.path.split(h["log"])
        found = glob.glob(os.path.join(glob.escape(folder), "workflows", "*", name))
        h["log"] = found[0] if found else h["log"]
    h["what"] = h["what"] or errand(h["log"])


def steps(s, tool, inp):
    """Claude's own to-do list, as done / total."""
    if tool == "TodoWrite" and isinstance(inp.get("todos"), list):
        s["steps"] = [sum(t.get("status") == "completed" for t in inp["todos"]), len(inp["todos"])]
    elif tool == "TaskCreate":
        done, total = s.get("steps") or [0, 0]
        s["steps"] = [0, 1] if total and done >= total else [done, total + 1]
    elif tool == "TaskUpdate" and inp.get("status") in ("completed", "deleted") and s.get("steps"):
        done, total = s["steps"]
        s["steps"] = [min(done + 1, total), total] if inp["status"] == "completed" else [min(done, total - 1), max(total - 1, 0)]


def context(path):
    """Tokens in the last request, from the end of the session's own log."""
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 400_000))
            lines = f.read().decode("utf-8", "replace").splitlines()
    except (OSError, TypeError):
        return None
    for line in reversed(lines):
        if '"usage"' not in line:
            continue
        try:
            d = json.loads(line)
            u = d["message"]["usage"]
            if not d.get("isSidechain"):
                return sum(int(u.get(k) or 0) for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")) or None
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return None


def linked_prs(path):
    """The pull requests this session worked on, in the order it came to them, and the one it worked on last. Claude Code notes each one in the session's log.
    Not the folder's branch: another session may have left that checked out."""
    mark, last = b'"type":"pr-link"', {}
    try:
        with open(path, "rb") as f:
            log = f.read()
    except (OSError, TypeError):
        return [], None
    at = log.find(mark)
    while at >= 0:
        start, stop = log.rfind(b"\n", 0, at) + 1, log.find(b"\n", at)
        stop = stop if stop >= 0 else len(log)
        try:
            d = json.loads(log[start:stop])
            url = str(d.get("prUrl") or "")
            if d.get("type") == "pr-link" and re.fullmatch(r"https://[\w.-]+/[\w.-]+/[\w.-]+/pull/\d+", url):
                last[url] = at  # a link seen before keeps its place
        except (ValueError, AttributeError):
            pass
        at = log.find(mark, stop)
    recent = sorted(last, key=last.get)[-PRS:]
    return [u for u in last if u in recent], recent[-1] if recent else None


# How far along the request is. Unlike the activity, which changes with every tool, this only moves for a reason.
ORDER, GATHER, BUILD, CHECK, SERVE = 1, 2, 3, 4, 5


def aside(before):
    """Whether a command has gone to a scratch folder, or one we can't tell, by then."""
    went = CD.findall(before)
    return bool(went) and bool(re.match(r"(?:/private)?/(?:tmp|var)/|\$", went[-1]))


def aims(tool, inp, raw, cmd):
    """The phases a tool belongs to, in the order they happen. One command can edit, test and commit."""
    if tool in EDIT:
        return [GATHER] if ASIDE.search(str(inp.get("file_path") or inp.get("notebook_path") or "")) else [BUILD]
    if tool in ("TodoWrite", "TaskCreate", "EnterPlanMode", "ExitPlanMode"):
        return [GATHER]
    if tool == "Skill":
        return [CHECK] if REVIEW_SKILL.match(str(inp.get("skill") or "")) else [GATHER]
    if tool.startswith("mcp__"):
        return [SERVE] if PR_DONE_TOOL.search(tool) else [CHECK] if PR_TOOL.search(tool) else [GATHER]
    if tool != "Bash":
        return [GATHER] if tool in READ or tool in ("Agent", "Task") else []
    found = [(m.start(), p) for p, r in ((BUILD, WRITE), (CHECK, TEST), (CHECK, LINT), (CHECK, BENCH), (CHECK, REVIEW), (SERVE, SHIP)) for m in r.finditer(cmd) if p != BUILD or not aside(cmd[:m.start() + 1])]
    script = SCRIPT.search(cmd)
    if script and SCRIPT_WRITES.search(raw) and not aside(cmd[:script.start() + 1]):
        found.append((script.start(), BUILD))
    return [p for _, p in sorted(found)] or [GATHER]


def move(ph, to):
    if to == GATHER and ph["at"] > GATHER:
        return  # reading a file while building is still building
    if to == CHECK and BUILD not in ph["seen"] and not ph.get("review"):
        return move(ph, GATHER)  # tests before any change are part of finding out
    if to == BUILD and ph["at"] == CHECK and BUILD in ph["seen"]:
        ph["round"] = ph.get("round", 1) + 1
    ph["at"] = to
    if to not in ph["seen"]:
        ph["seen"] = sorted(ph["seen"] + [to])


def lend(s, ev, to, review):
    """Keeps a helper's own "at": grinding, brewing or tasting, by the same rules. What it builds counts for the request, without moving its barista."""
    ph, h = s.get("phase") or {}, (s.get("helpers") or {}).get(ev["agent_id"])
    if BUILD in to and BUILD not in ph.get("seen", [BUILD]):
        ph["seen"] = sorted(ph["seen"] + [BUILD])
    if not h or h.get("end") or not to:
        return
    # Testing what its barista built is testing, and reading for a review is reviewing.
    built = h.get("built") or BUILD in to or BUILD in ph.get("seen", [])
    own = {"at": h.get("at") or (CHECK if ph.get("review") else ORDER), "seen": [BUILD] if built else [], "review": review or ph.get("review")}
    for p in to:
        if p != SERVE:  # handing over is for its barista
            move(own, p)
    if BUILD in to:
        h["built"] = True
    if own["at"] > ORDER:
        h["at"] = own["at"]


def progress(s, ev, now):
    """Keeps s["phase"]: where the request is, which phases it went through, and how often it went back to building."""
    name, tool, inp = ev.get("hook_event_name", ""), ev.get("tool_name") or "", ev.get("tool_input") or {}
    ph = s.get("phase")
    if name == "UserPromptSubmit":
        # Something said while it works, or after stopping it halfway, belongs to the same request.
        if not ph or ph.get("over"):
            ph = s["phase"] = {"at": ORDER, "seen": [ORDER]}
        else:
            s["askT"] = now
        if s.get("mode") == "review":
            ph["review"] = True
            move(ph, CHECK)
        return
    if not ph and not ev.get("agent_id"):
        return
    if name == "Stop":
        if now - s.pop("askT", now - 9999) < 2000:  # a message that was waiting: it starts the moment this one ends, and its news came first
            s["phase"] = {"at": ORDER, "seen": [ORDER]}
        else:
            ph["over"] = True
        return
    if name not in ("PreToolUse", "PostToolUse"):
        return
    raw = str(inp.get("command") or "") if tool == "Bash" else ""
    cmd = bare(raw)
    to = aims(tool, inp, raw, cmd)
    review = bool(REVIEW.search(cmd) or PR_TOOL.search(tool) or tool == "Skill" and CHECK in to)
    if not ev.get("agent_id"):
        if to and max(to) > GATHER:
            ph.pop("over", None)  # woken by something in the background, and back to work
        if review:
            ph["review"] = True
    if ev.get("permission_mode") == "plan" and to:
        to = [GATHER]
    if name == "PreToolUse":
        to = to[:1]  # the rest of the command hasn't happened yet
    elif len(to) < 2:
        return
    if ev.get("agent_id"):  # it has a stage of its own, and leaves its barista's alone
        return lend(s, ev, to, review)
    for p in to:
        move(ph, p)


def reached(to):
    """The id of the session a message went to, by its name or its socket. None if it isn't one on this computer."""
    to, found = re.sub(r"\s*\[\w+\]$", "", str(to or "")), None
    for path in glob.glob(os.path.join(SESSIONS, "*.json")):
        try:
            with open(path) as f:
                d = json.load(f)
        except (OSError, ValueError):
            continue
        if to and isinstance(d, dict) and d.get("sessionId") and to in (d.get("name"), f"uds:{d.get('messagingSocketPath')}"):
            found = d["sessionId"]
            if not d.get("parkedJobId"):  # one that went on elsewhere keeps its name
                break
    return found


def wrote(s, ev, now):
    """A message to another session, sent by the agent or by a helper in its name. Never what it says."""
    inp, res = ev.get("tool_input") or {}, ev.get("tool_response")
    if ev.get("hook_event_name") == "PostToolUse" and ev.get("tool_name") == "SendMessage" and inp.get("message") and not (isinstance(res, dict) and res.get("success") is False):
        to = reached(inp.get("to"))
        if to:
            s["notes"] = (s.get("notes") or [])[-4:] + [{"to": to, "t": now}]


def update(s, ev, now):
    change(s, ev, now)
    wrote(s, ev, now)
    progress(s, ev, now)
    level = (ev.get("effort") or {}).get("level") if isinstance(ev.get("effort"), dict) else None
    if not ev.get("agent_id") and ev.get("session_id"):
        s["session"] = str(ev["session_id"])[:64]
    if not ev.get("agent_id") and level in ("low", "medium", "high", "xhigh", "max"):
        s["effort"], s["effortT"] = level, now
    if not ev.get("agent_id") and (ev.get("transcript_path") and now - s.get("ctxT", 0) > 20_000 or ev.get("hook_event_name") == "Stop"):
        s["ctx"], s["ctxT"] = context(ev.get("transcript_path")) or s.get("ctx"), now
        s["prs"], s["pr"] = linked_prs(ev.get("transcript_path"))
    return s


def finish(s, ev, now, cmd):
    """A tool ended. The agent only starts thinking once none is left running."""
    use, name = ev.get("tool_use_id"), ev.get("hook_event_name")
    if use:
        done = (s.get("open") or {}).pop(use, None)
        if done:
            s.setdefault("tools", {})[done[0]] = now
        s["ended"] = (s.get("ended") or [])[-19:] + [use]
        s["last"] = use
    if not s.get("open"):
        s["doneT"] = now
    if name == "PostToolUseFailure":
        if not ev.get("is_interrupt"):
            s["errT"] = now
        return
    if NEW_TASK.search(cmd) or NEW_TASK_TOOL.search(ev.get("tool_name") or ""):
        link = TASK.search(json.dumps(ev.get("tool_response"), ensure_ascii=False).replace("\\", ""))
        if link:
            s["task"] = link[0]
    if COMMIT.search(cmd):
        s["commitT"] = now
    if re.search(r"gh\s+pr\s+review\b", cmd):
        s["verdict"] = "approved" if re.search(r"\s(?:--approve|-a)\b", cmd) else "changes" if re.search(r"\s(?:--request-changes|-r)\b", cmd) else "comment"
    if BENCH.search(cmd):
        res = ev.get("tool_response")
        got = timing(res if isinstance(res, str) else str((res or {}).get("stdout") or ""))
        if got:
            label, ns = got
            b = s.get("bench")
            if not b or b["label"] != label:
                s["bench"] = dict(label=label, first=ns, best=ns, last=ns, runs=1, verdict="baseline")
            else:
                b.update(verdict="better" if ns < b["best"] else "worse", last=ns, best=min(ns, b["best"]), runs=b["runs"] + 1)


def change(s, ev, now):
    name, tool, inp = ev.get("hook_event_name", ""), ev.get("tool_name") or "", ev.get("tool_input") or {}
    raw = str(inp.get("command") or "") if tool == "Bash" else ""
    cmd = bare(raw)

    if name == "SubagentStart":
        if re.fullmatch(r"[\w-]+", str(ev.get("agent_id"))):
            log = re.sub(r"\.jsonl$", "", str(ev.get("transcript_path") or "")) + f"/subagents/agent-{ev['agent_id']}.jsonl"
            h = s.setdefault("helpers", {})[ev["agent_id"]] = {"from": now, "t": now, "what": "", "log": log}
            meet(h)
            if os.name == "nt":
                h["log"] = h["log"].replace("\\", "/")  # as the café writes folders
    elif name == "SubagentStop":
        if ev.get("agent_id") in s.get("helpers", {}):
            h = s["helpers"][ev["agent_id"]]
            h.update(t=now, end=now)
            meet(h)
    elif ev.get("agent_id"):  # a helper's own tools don't move the main barista, only show it's still there
        if ev["agent_id"] in s.get("helpers", {}):
            h = s["helpers"][ev["agent_id"]]
            h["t"] = now
            meet(h)
    elif name in ("PostToolUse", "PostToolUseFailure"):
        finish(s, ev, now, cmd)
    elif name == "SessionStart":
        if ev.get("source") != "compact":
            kept = {k: s[k] for k in ("effort", "effortT") if k in s and ev.get("source") == "clear"}  # /clear doesn't change them
            s.clear()
            s.update(kept)
        s["act"] = "order"
    elif name == "UserPromptSubmit":
        for k in ("mode", "verdict", "bench", "errT", "doneT", "what", "open", "ended"):
            s.pop(k, None)
        s["act"] = "order"
        link = TASK.search(str(ev.get("prompt") or ""))
        if link:
            s["task"] = link[0]
        if s.get("steps") and s["steps"][0] >= s["steps"][1]:
            s.pop("steps")
        if REVIEW_SKILL.match(str(ev.get("prompt") or "").strip()) and str(ev.get("prompt")).lstrip().startswith("/"):
            s["mode"] = "review"
    elif name == "PreCompact":
        s["act"] = "knock"
        s.pop("doneT", None)
        s.pop("what", None)
    elif name == "Stop":
        links = set(TASK.findall(str(ev.get("last_assistant_message") or "")))
        if not s.get("task") and len(links) == 1:  # it was asked for a task, and answers with the link
            s["task"] = links.pop()
        for k in ("mode", "verdict", "errT", "doneT", "what", "open", "ended"):
            s.pop(k, None)
        # Helpers can go on in the background after this. One that was cut off never says so: it goes after a while.
        s["helpers"] = {k: t for k, t in s.get("helpers", {}).items() if now - t["t"] < 900_000}
    elif name == "PreToolUse":
        s.pop("errT", None)
        steps(s, tool, inp)
        k, use = kind(tool, cmd), ev.get("tool_use_id")
        if k:
            s.setdefault("tools", {})[k] = now
            if use and use not in s.get("ended", []):  # several can run at once
                s.setdefault("open", {})[use] = [k, now]
        if tool in ("TodoWrite", "TaskCreate", "TaskUpdate", "TaskList", "TaskGet"):
            return s
        if not ev.get("tool_use_id") or ev["tool_use_id"] != s.get("last"):  # hooks run side by side: its end may land first
            s.pop("doneT", None)
        s["what"] = about(tool, inp)
        if tool in EDIT:
            s["act"] = "brew"
            if s.get("mode") == "review":  # now fixing things: back to the machine
                s.pop("mode"); s.pop("verdict", None)
        elif BENCH.search(cmd):
            s.update(act="pull", mode="bench")
            s.pop("verdict", None)
        elif REVIEW.search(cmd) or PR_TOOL.search(tool) or (tool == "Skill" and REVIEW_SKILL.match(str(inp.get("skill") or ""))):
            s.update(act="cup", mode="review")
        elif TEST.search(cmd):
            s["act"] = "measure"
        elif tool in READ:
            s["act"] = "weigh"
        elif tool:
            s["act"] = "grind"
    return s


def alone(lock):
    """Waits until no other hook is writing. It ends when the file is closed."""
    if os.name != "nt":
        return fcntl.flock(lock, fcntl.LOCK_EX)
    msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)


def swap(tmp, path):
    """Puts a finished file in its place. Windows refuses while somebody reads the old one, so there it tries again."""
    for n in range(20):
        try:
            return os.replace(tmp, path)
        except PermissionError:
            if os.name != "nt" or n == 19:
                raise
            time.sleep(0.02)


def main():
    term = os.environ.get("HC_TERMINAL_ID", "")
    if not re.fullmatch(r"[0-9A-Za-z]+", term) or os.environ.get("CLAUDE_CODE_ENTRYPOINT", "").startswith("sdk"):  # a `claude -p` that an agent runs in its own terminal would take its place
        return
    ev = json.load(sys.stdin)
    if ev.get("tool_name") == "PowerShell":  # what Claude Code uses on Windows without Git Bash
        ev["tool_name"] = "Bash"
    if not ev.get("effort") and os.environ.get("CLAUDE_EFFORT"):
        ev["effort"] = {"level": os.environ["CLAUDE_EFFORT"]}
    os.umask(0o077)
    os.makedirs(STATE, mode=0o700, exist_ok=True)
    path = os.path.join(STATE, term + ".json")
    if ev.get("hook_event_name") == "SessionEnd":
        for p in (path, os.path.join(STATE, term + ".cost.json"), os.path.join(STATE, term + ".board.json")):
            if os.path.exists(p):
                os.remove(p)
        return
    with open(os.path.join(STATE, ".lock"), "w") as lock:
        alone(lock)
        try:
            with open(path) as f:
                s = json.load(f)
        except (OSError, ValueError):
            s = {}
        now = int(time.time() * 1000)
        s = update(s, ev, now)
        s["t"] = now
        with open(path + ".tmp", "w") as f:
            json.dump(s, f)
        swap(path + ".tmp", path)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
