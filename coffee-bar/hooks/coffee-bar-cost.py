#!/usr/bin/env python3
"""Coffee Bar (Herdr layout): notes what a Claude Code session has cost so far.

A Claude Code status line. Claude Code hands it the session's running total after each reply; it writes that one number to
<state>/<HC_TERMINAL_ID>.cost.json, readable only by you, and prints nothing. If you had a status line before, that one is
run as always and its output shown. No network.
"""
import json, os, re, subprocess, sys, time

STATE = os.environ.get("COFFEE_BAR_STATE") or os.path.expanduser("~/.local/state/coffee-bar")
YOURS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "coffee-bar-statusline.json")


def swap(tmp, path):
    """Puts a finished file in its place. Windows refuses while somebody reads the old one, so there it tries again."""
    for n in range(20):
        try:
            return os.replace(tmp, path)
        except PermissionError:
            if os.name != "nt" or n == 19:
                raise
            time.sleep(0.02)


def shell(command):
    """The status line you had, in the shell Claude Code uses for it: sh, or on Windows Git Bash and else PowerShell."""
    if os.name != "nt":
        return dict(args=command, shell=True)
    bash = os.environ.get("CLAUDE_CODE_GIT_BASH_PATH")
    if not bash:
        try:
            core = subprocess.run(["git", "--exec-path"], capture_output=True, text=True, timeout=5).stdout.strip().replace("\\", "/")
            bash = re.sub(r"/((mingw|clang|ucrt)\w*/|usr/)?libexec/git-core$", "", core) + "/bin/bash.exe"
        except (OSError, subprocess.SubprocessError):
            bash = ""
    return dict(args=[bash, "-c", command] if os.path.exists(bash) else ["powershell", "-NoProfile", "-Command", command])


def note(text):
    term = os.environ.get("HC_TERMINAL_ID", "")
    usd = json.loads(text)["cost"]["total_cost_usd"]
    if not re.fullmatch(r"[0-9A-Za-z]+", term) or isinstance(usd, bool) or not isinstance(usd, (int, float)):
        return
    os.umask(0o077)
    os.makedirs(STATE, mode=0o700, exist_ok=True)
    path = os.path.join(STATE, term + ".cost.json")
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w") as f:
        json.dump({"usd": round(usd, 4)}, f)
    swap(tmp, path)


def main():
    text, mask = sys.stdin.buffer.read(), os.umask(0o077)
    try:
        note(text)
    except Exception:
        pass
    os.umask(mask)
    try:
        with open(YOURS) as f:
            command = json.load(f)["command"]
    except (OSError, ValueError, KeyError, TypeError):
        return
    sys.exit(subprocess.run(**shell(command), input=text).returncode)


if __name__ == "__main__":
    main()
