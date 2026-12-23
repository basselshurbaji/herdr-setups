"""Claude Code sessions of a folder, or of a pull request. Run by a mod on the device they live on, as python3 -c <this file> ...

  list <folder>            the newest sessions, as JSON
  prs                      the newest session of each pull request, as JSON { link: session }
  close <pid> <session>    ends the program that has a session open, once sure it is that one
"""
import glob, json, mmap, os, re, signal, subprocess, sys, time

HOME = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
MOST = 30
PULL = re.compile(rb"https://[\w.-]+/[\w.-]+/[\w.-]+/pull/\d+")


def ps(pid, *what):
    r = subprocess.run(["ps", *what, "-p", str(pid)], capture_output=True, text=True, errors="replace", env=dict(os.environ, TZ="UTC", LC_ALL="C"))
    return " ".join(r.stdout.split())


def same(d):
    """Whether the program that has a session open still runs, and isn't another one with its number."""
    pid, began = int(d["pid"]), " ".join(str(d.get("procStart")).split())
    if pid < 2:
        return False
    if os.name == "nt":  # no telling since when, so by its name
        r = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], capture_output=True, text=True, errors="replace")
        return bool(re.match(r'"(claude|node|bun)[^"]*","%d"' % pid, r.stdout.strip(), re.I))
    if ps(pid, "-o", "lstart=") == began:
        return True
    try:  # Linux counts it in ticks since it started up
        with open(f"/proc/{pid}/stat") as f:
            return f.read().rsplit(")", 1)[1].split()[19] == began
    except (OSError, IndexError):
        return False


def terminal(d):
    """The Herdr terminal a session is in, from its program's environment. Windows doesn't show that, but the café's hook noted it."""
    if os.name != "nt":
        term = re.search(r"(?:^| )HC_TERMINAL_ID=(\w+)", ps(d["pid"], "eww", "-o", "command="))
        return term[1] if term else None
    for path in glob.glob(os.path.expanduser("~/.local/state/coffee-bar/*.json")):
        try:
            with open(path, encoding="utf-8") as f:
                if json.load(f).get("session") == d["sessionId"]:
                    return os.path.basename(path).split(".")[0]
        except (OSError, ValueError, AttributeError):
            continue
    return None


def running():
    """session id -> what has it open now. A file left by a crash, or a pid used again since, doesn't count."""
    out, folder = {}, os.path.join(HOME, "sessions")
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        if not re.fullmatch(r"\d+\.json", name):
            continue
        try:
            with open(os.path.join(folder, name)) as f:
                d = json.load(f)
            if same(d):
                out[d["sessionId"]] = d
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return out


def last(log, kind, field):
    mark, end = b'"type":"%s"' % kind.encode(), len(log)
    while (at := log.rfind(mark, 0, end)) >= 0:
        start, stop = log.rfind(b"\n", 0, at) + 1, log.find(b"\n", at)
        try:
            d = json.loads(log[start:stop if stop >= 0 else len(log)])
            if d.get("type") == kind and d.get(field):
                return " ".join(str(d[field]).split())[:120]
        except ValueError:
            pass
        end = start
    return ""


def line(log, at):
    stop = log.find(b"\n", at)
    return log[log.rfind(b"\n", 0, at) + 1:stop if stop >= 0 else len(log)]


def origin(log):
    via = re.search(rb'"entrypoint":"([\w-]+)"', log)
    return via[1].decode() if via else ""


def describe(path, log, when, live):
    sid = os.path.basename(path)[:-6]
    now = live.get(sid)
    s = dict(id=sid, when=int(when * 1000), app=(now or {}).get("entrypoint", origin(log)) == "claude-desktop",
             title=last(log, "custom-title", "customTitle") or last(log, "ai-title", "aiTitle") or (now or {}).get("name") or last(log, "last-prompt", "lastPrompt") or "Untitled")
    if now:
        s.update(pid=now["pid"], busy=now.get("status") == "busy", terminal=terminal(now))
    return s


def pulls(log):
    """The pull requests a session worked on, as Claude Code noted them, or was started for: { link: when }."""
    out, at = {}, log.find(b'"type":"pr-link"')
    while at >= 0:
        try:
            d = json.loads(line(log, at))
            if d.get("type") == "pr-link" and PULL.fullmatch(str(d.get("prUrl")).encode()):
                out[d["prUrl"]] = str(d.get("timestamp") or "")
        except (ValueError, AttributeError):
            pass
        at = log.find(b'"type":"pr-link"', at + 1)
    first = log.find(b'"type":"user"')
    if first >= 0:
        said = line(log, first)
        when = re.search(rb'"timestamp":"([^"]+)"', said)
        for url in PULL.findall(said):
            out.setdefault(url.decode(), when[1].decode() if when else "")
    return out


def home_of(log, name):
    """The folder a session can be resumed from: the one its log is filed under."""
    for m in re.finditer(rb'"cwd":("(?:[^"\\]|\\.)*")', log):
        cwd = json.loads(m[1])
        if re.sub(r"[^A-Za-z0-9]", "-", cwd) == name:
            return (cwd.replace("\\", "/") if os.name == "nt" else cwd) if os.path.isdir(cwd) else None  # as the café writes folders
    return None


def by_pull():
    best, root = {}, os.path.join(HOME, "projects")
    for d in os.scandir(root) if os.path.isdir(root) else []:
        for f in os.scandir(d.path) if d.is_dir() else []:
            if not f.name.endswith(".jsonl") or not f.stat().st_size:
                continue
            try:
                with open(f.path, "rb") as h, mmap.mmap(h.fileno(), 0, access=mmap.ACCESS_READ) as log:
                    found = {u: t for u, t in pulls(log).items() if u not in best or t > best[u][0]}
                    folder = found and not origin(log).startswith("sdk") and home_of(log, d.name)
                    for u, t in found.items() if folder else []:
                        best[u] = (t, f.path, folder)
            except (OSError, ValueError):
                continue
    live, seen, out = running(), {}, {}
    for u, (_, path, folder) in best.items():
        if path not in seen:
            with open(path, "rb") as h, mmap.mmap(h.fileno(), 0, access=mmap.ACCESS_READ) as log:
                seen[path] = dict(describe(path, log, os.path.getmtime(path), live), folder=folder)
        out[u] = seen[path]
    return out


def listing(folder):
    live, found, seen = running(), [], set()
    for path in {folder, os.path.realpath(folder)}:
        d = os.path.join(HOME, "projects", re.sub(r"[^A-Za-z0-9]", "-", path))
        for name in os.listdir(d) if os.path.isdir(d) else []:
            if name.endswith(".jsonl") and name not in seen:
                seen.add(name)
                found.append((os.path.getmtime(os.path.join(d, name)), os.path.join(d, name)))
    out = []
    for when, path in sorted(found, reverse=True):
        if len(out) >= MOST:
            break
        with open(path, "rb") as f:
            log = f.read()
        if b'"type":"user"' not in log or origin(log).startswith("sdk"):  # nothing said yet, or a script's
            continue
        out.append(describe(path, log, when, live))
    return out


def close(pid, sid):
    d = running().get(sid)
    if not d:
        return "closed"  # it ended by itself
    if d["pid"] != pid:
        return "moved"
    if os.name == "nt":  # it can't be asked to end there, only cut off
        return "still open"
    os.kill(pid, signal.SIGTERM)
    for _ in range(80):
        time.sleep(0.1)
        if sid not in running():
            return "closed"
    return "still open"


if __name__ == "__main__":
    a = sys.argv[1:]
    print(json.dumps(by_pull() if a[0] == "prs" else listing(a[1]) if a[0] == "list" else close(int(a[1]), a[2])))
