#!/usr/bin/env python3
"""Coffee Bar (Herdr layout): tells the café what a Claude Code agent is doing.

A Claude Code hook. Writes one small file per terminal, <state>/<HC_TERMINAL_ID>.json, readable only by you:
the kind of activity, the name of the file or site in hand, Claude's own one-line description of a command,
counts, timings, which kinds of tools were used, the link of the session's pull request, and of its task (Asana, Jira, Linear, a GitHub issue). Never prompts, code, full paths or commands.
Outside Herdr it does nothing. No network. Failures are silent, so it can't get in Claude's way.
"""
import fcntl, json, os, re, sys, time

STATE = os.environ.get("COFFEE_BAR_STATE") or os.path.expanduser("~/.local/state/coffee-bar")
READ = {"Read", "Grep", "Glob", "LS", "NotebookRead", "LSP", "WebSearch", "WebFetch", "ToolSearch"}
EDIT = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
# Commands count only at the start of a command, not inside quotes or heredocs.
AT = r"(?:^|[;&|(]\s*)(?:\w+=\S*\s+)*(?:(?:time|npx|bunx|uv run|poetry run|pnpm exec)\s+)?"
TEST = re.compile(AT + r"(?:(?:npm|pnpm|yarn|bun|deno)\s+(?:run\s+)?test|vitest|jest|pytest|python3?\s+-m\s+(?:pytest|unittest)|node\s+--test|playwright\s+test|cargo\s+(?:test|nextest)|go\s+test|rspec|phpunit|mix\s+test|make\s+test)\b", re.M)
BENCH = re.compile(AT + r"(?:hyperfine\b|k6\s+run\b|wrk\b|autocannon\b|pytest\b[^\n;|&]*--benchmark-only|go\s+test\b[^\n;|&]*\s-bench\b|cargo\s+bench\b|vitest\s+bench\b|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?bench)", re.M)
REVIEW = re.compile(AT + r"gh\s+pr\s+(?:diff|review|checkout)\b", re.M)
COMMIT = re.compile(AT + r"git\s+(?:-C\s+\S+\s+)?commit\b", re.M)
PR_TOOL = re.compile(r"github.*(?:pull_request|pr)_(?:read|review|diff|files)|github.*(?:get_pull_request|review)", re.I)
REVIEW_SKILL = re.compile(r"^/?(?:[\w-]+:)?(?:code-review|review|security-review)\b")
TASK = re.compile(r"https://(?:app\.asana\.com/(?:1/\d+/(?:[a-z]+/\d+/)*task/\d+|0/\d+/\d+)|[\w.-]+(?:/[\w-]+)*/browse/[A-Z][A-Z0-9_]+-\d+|linear\.app/[\w-]+/issue/[A-Z][A-Z0-9]*-\d+|github\.com/[\w.-]+/[\w.-]+/issues/\d+)")
NEW_TASK_TOOL = re.compile(r"^mcp__.*(?:asana|jira|atlassian|linear|github).*(?:create|save).*(?:task|issue|ticket)", re.I)
NEW_TASK = re.compile(AT + r"(?:gh\s+issue\s+create|acli\s+jira\b.*\bcreate|jira\s+issue\s+create)\b", re.M)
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


def linked_pr(path):
    """The pull request this session worked on last. Claude Code notes each one in the session's log.
    Not the folder's branch: another session may have left that checked out."""
    mark = b'"type":"pr-link"'
    try:
        with open(path, "rb") as f:
            log = f.read()
    except (OSError, TypeError):
        return None
    end = len(log)
    while (at := log.rfind(mark, 0, end)) >= 0:
        start, stop = log.rfind(b"\n", 0, at) + 1, log.find(b"\n", at)
        try:
            d = json.loads(log[start:stop if stop >= 0 else len(log)])
            url = str(d.get("prUrl") or "")
            if d.get("type") == "pr-link" and re.fullmatch(r"https://[\w.-]+/[\w.-]+/[\w.-]+/pull/\d+", url):
                return url
        except (ValueError, AttributeError):
            pass
        end = start
    return None


def pose(s):
    if s.get("act") == "knock":
        return "knock"
    return {"review": "cup", "bench": "dial"}.get(s.get("mode"), s.get("act"))


def update(s, ev, now):
    change(s, ev, now)
    if ev.get("agent_id"):
        return s
    now_doing = "idle" if ev.get("hook_event_name") in ("Stop", "SessionStart") else pose(s)
    hist = s.get("hist") or []
    if ev.get("hook_event_name") == "PostToolUseFailure" and s.get("errT") == now:
        hist += [[now, "fail"], [now + 4000, now_doing]]
    elif now_doing and (not hist or hist[-1][1] != now_doing):
        if hist and hist[-1][0] >= now:  # an error still showing: carry on after it
            hist[-1][1] = now_doing
        else:
            hist.append([now, now_doing])
    if hist:
        s["hist"] = [h for i, h in enumerate(hist) if i + 1 == len(hist) or hist[i + 1][0] > now - 1200_000][-200:]
    if ev.get("transcript_path") and now - s.get("ctxT", 0) > 20_000 or ev.get("hook_event_name") == "Stop":
        s["ctx"], s["ctxT"] = context(ev.get("transcript_path")) or s.get("ctx"), now
        s["pr"] = linked_pr(ev.get("transcript_path"))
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
        s["subs"] = s.get("subs", 0) + 1
    elif name == "SubagentStop":
        s["subs"] = max(0, s.get("subs", 0) - 1)
    elif ev.get("agent_id"):
        pass  # a helper's own tools don't move the main barista
    elif name in ("PostToolUse", "PostToolUseFailure"):
        finish(s, ev, now, cmd)
    elif name == "SessionStart":
        if ev.get("source") != "compact":
            s.clear()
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
        s["subs"] = 0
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


def main():
    term = os.environ.get("HC_TERMINAL_ID", "")
    if not re.fullmatch(r"[0-9A-Za-z]+", term):
        return
    ev = json.load(sys.stdin)
    os.umask(0o077)
    os.makedirs(STATE, mode=0o700, exist_ok=True)
    path = os.path.join(STATE, term + ".json")
    if ev.get("hook_event_name") == "SessionEnd":
        for p in (path, os.path.join(STATE, term + ".cost.json")):
            if os.path.exists(p):
                os.remove(p)
        return
    with open(os.path.join(STATE, ".lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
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
        os.replace(path + ".tmp", path)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
