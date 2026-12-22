"""Claude Code sessions of a folder, or of a pull request. Run by a mod on the device they live on, as python3 -c <this file> ...

  list <folder>            the newest sessions, as JSON
  prs                      the newest session of each pull request, as JSON { link: session }
  close <pid> <session>    ends the program that has a session open, once sure it is that one
"""
import json, mmap, os, re, signal, subprocess, sys, time

HOME = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
MOST = 30
PULL = re.compile(rb"https://[\w.-]+/[\w.-]+/[\w.-]+/pull/\d+")


def ps(pid, *what):
    r = subprocess.run(["ps", *what, "-p", str(pid)], capture_output=True, text=True, errors="replace", env=dict(os.environ, TZ="UTC", LC_ALL="C"))
    return " ".join(r.stdout.split())


def running():
    """session id -> what has it open now. A file left by a crash, or a pid used again since, doesn't count."""
    out, folder = {}, os.path.join(HOME, "sessions")
    for name in os.listdir(folder) if os.path.isdir(folder) else []:
        if not re.fullmatch(r"\d+\.json", name):
            continue
        try:
            with open(os.path.join(folder, name)) as f:
                d = json.load(f)
            pid = int(d["pid"])
            if pid > 1 and ps(pid, "-o", "lstart=") == " ".join(str(d["procStart"]).split()):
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
        term = re.search(r"(?:^| )HC_TERMINAL_ID=(\w+)", ps(now["pid"], "eww", "-o", "command="))
        s.update(pid=now["pid"], busy=now.get("status") == "busy", terminal=term[1] if term else None)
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
            return cwd if os.path.isdir(cwd) else None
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
    os.kill(pid, signal.SIGTERM)
    for _ in range(80):
        time.sleep(0.1)
        if sid not in running():
            return "closed"
    return "still open"


if __name__ == "__main__":
    a = sys.argv[1:]
    print(json.dumps(by_pull() if a[0] == "prs" else listing(a[1]) if a[0] == "list" else close(int(a[1]), a[2])))
