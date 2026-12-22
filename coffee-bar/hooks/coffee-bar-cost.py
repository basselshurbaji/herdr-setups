#!/usr/bin/env python3
"""Coffee Bar (Herdr layout): notes what a Claude Code session has cost so far.

A Claude Code status line. Claude Code hands it the session's running total after each reply; it writes that one number to
<state>/<HC_TERMINAL_ID>.cost.json, readable only by you, and prints nothing. If you had a status line before, that one is
run as always and its output shown. No network.
"""
import json, os, re, subprocess, sys

STATE = os.environ.get("COFFEE_BAR_STATE") or os.path.expanduser("~/.local/state/coffee-bar")
YOURS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "coffee-bar-statusline.json")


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
    os.replace(tmp, path)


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
    sys.exit(subprocess.run(command, shell=True, input=text).returncode)


if __name__ == "__main__":
    main()
