#!/usr/bin/env python3
"""Installs Coffee Bar into the Herdr app. Run again to update.

  tools/install.py            copy the layout, theme and mod
  tools/install.py --hooks    also register the Claude Code hook (the brewing stages need it)
  tools/install.py --board    also let Claude Code sessions use the Chalkboard, and tell them it's there (a few lines of context each)
  tools/install.py --cost     also note what each Claude Code session costs (uses its status line; one you have keeps working)
  tools/install.py --keys     also add its shortcuts to keys.json (yours are kept)
  tools/install.py --remove   take out everything it added
"""
import json, os, shutil, sys, time
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
APP = Path(os.environ.get("HERDR_APP_HOME") or Path.home() / ".config/herdr-app")
CLAUDE = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
SETTINGS, HOOK = CLAUDE / "settings.json", CLAUDE / "hooks/coffee-bar-activity.py"
BOARD = CLAUDE / "hooks/coffee-bar-board.py"
COST, YOURS = CLAUDE / "hooks/coffee-bar-cost.py", CLAUDE / "hooks/coffee-bar-statusline.json"  # YOURS: the status line you had
FILES = ["themes/coffee-bar.json", "layouts/coffee-bar.svg", "layouts/coffee-bar.json"]
MODS = ["mods/coffee-bar-find", "mods/coffee-bar-work", "mods/coffee-bar-prs", "mods/coffee-bar-reply", "mods/coffee-bar-tidy", "mods/coffee-bar-toast", "mods/coffee-bar-new", "mods/coffee-bar-menu", "mods/coffee-bar-effort", "mods/coffee-bar"]
GONE = ["mods/coffee-bar-tasks"]  # parts of earlier versions
BOARD_EVENTS = ["SessionStart", "UserPromptSubmit"]
EVENTS = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
          "PreCompact", "SubagentStart", "SubagentStop", "Stop", "SessionEnd"]


def put(src, dst):
    """Copies a file in one step, so a running Herdr never reads half of it. Leaves an unchanged one alone."""
    if dst.exists() and dst.read_bytes() == Path(src).read_bytes():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f".{dst.name}.coffee-bar-tmp")
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)


def save(data, text):
    """Writes Claude Code's settings if they changed, with a backup of what was there."""
    if data == json.loads(text):
        return
    if SETTINGS.exists():
        shutil.copy2(SETTINGS, SETTINGS.with_name(f"settings.json.before-coffee-bar-{time.time_ns() // 1000000}"))
    SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    tmp = SETTINGS.with_name("settings.json.coffee-bar-tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, SETTINGS.resolve())


def cost(add):
    """Puts ours in as the status line and keeps the one that was there, or puts that one back."""
    text = SETTINGS.read_text() if SETTINGS.exists() else "{}"
    data = json.loads(text)
    now = data.get("statusLine")
    ours = COST.name in str((now or {}).get("command", ""))
    if add and not ours:
        if now:
            YOURS.write_text(json.dumps(now, indent=2, ensure_ascii=False) + "\n")
        else:
            YOURS.unlink(missing_ok=True)
        data["statusLine"] = {**(now or {}), "type": "command", "command": f'python3 "{COST}"'}
    elif not add and ours:
        if YOURS.exists():
            data["statusLine"] = json.loads(YOURS.read_text())
        else:
            del data["statusLine"]
    save(data, text)
    if not add:
        YOURS.unlink(missing_ok=True)
        COST.unlink(missing_ok=True)


def hooks(add, script=HOOK, events=EVENTS, args="", **how):
    """Registers one of our scripts for these events, or takes it out. `how` is the rest of its entry."""
    if not add and not SETTINGS.exists():
        return
    text = SETTINGS.read_text() if SETTINGS.exists() else "{}"
    data = json.loads(text)
    table = data.setdefault("hooks", {})
    for ev in list(table):  # drop our own entries, leave everyone else's
        for group in table[ev]:
            group["hooks"] = [h for h in group.get("hooks", []) if script.name not in h.get("command", "")]
        table[ev] = [g for g in table[ev] if g["hooks"]]
        if not table[ev]:
            del table[ev]
    if add:
        for ev in events:
            table.setdefault(ev, []).append({"hooks": [{"type": "command", "command": f'python3 "{script}"{args}', **how, "timeout": 5}]})
    if not table:
        del data["hooks"]
    save(data, text)


def keys(add):
    """Adds the shortcuts that aren't taken, or takes out those still as we added them."""
    path, ours = APP / "keys.json", json.loads((SRC / "mods/coffee-bar/KEYS.json").read_text())
    if not add and not path.exists():
        return
    text = path.read_text() if path.exists() else "{}"
    try:
        data = json.loads(text)
    except ValueError:
        return print(f"{path} isn't plain JSON, so its shortcuts were left alone. They are in mods/coffee-bar/KEYS.json.")
    for scope, table in ours.items():
        mine = data.setdefault(scope, {})
        for key, command in table.items():
            if add:
                mine.setdefault(key, command)
            elif mine.get(key) == command:
                del mine[key]
        if not mine:
            del data[scope]
    if data == json.loads(text):
        return
    if path.exists():
        shutil.copy2(path, path.with_name(f"keys.json.before-coffee-bar-{int(time.time())}"))
    tmp = path.with_name(".keys.json.coffee-bar-tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, path.resolve())


def main():
    args = set(sys.argv[1:])
    if args - {"--hooks", "--board", "--cost", "--keys", "--remove"}:
        sys.exit(__doc__)
    if not APP.is_dir():
        sys.exit(f"No Herdr app folder at {APP}. Install Herdr first: https://herdr.dev")
    if "--remove" in args:
        hooks(False)
        hooks(False, BOARD)
        cost(False)
        keys(False)
        HOOK.unlink(missing_ok=True)
        BOARD.unlink(missing_ok=True)
        for f in reversed(FILES):
            (APP / f).unlink(missing_ok=True)
        for m in MODS + GONE + ["coffee-bar"]:  # the last holds the browser icons and the notification app it made
            shutil.rmtree(APP / m, ignore_errors=True)
        print("Removed Coffee Bar.")
        return
    for m in GONE:
        shutil.rmtree(APP / m, ignore_errors=True)
    for m in MODS:
        for f in sorted((SRC / m).rglob("*"), key=lambda f: f.name == "main.js"):  # main.js last, once what it needs is there
            if f.is_file():
                put(f, APP / f.relative_to(SRC))
    for old in (APP / "mods/coffee-bar").rglob("*.png"):  # pictures from earlier versions
        old.unlink()
    for old in (APP / "mods/coffee-bar/art").glob("*.svg"):
        if not (SRC / "mods/coffee-bar/art" / old.name).exists():
            old.unlink()
    (APP / "layouts/coffee-bar.png").unlink(missing_ok=True)
    for f in FILES:  # the layout last, once what it needs is there
        put(SRC / f, APP / f)
    print("Installed. Switch to it with:\n  herdr-app do layout.switch '{\"name\":\"coffee-bar\"}'")
    if "--keys" in args:
        keys(True)
        print("Shortcuts added.")
    if "--board" in args:
        put(SRC / "hooks" / BOARD.name, BOARD)
        hooks(True, BOARD, BOARD_EVENTS, " hook")  # not async: what it tells has to be there before Claude starts
        print("The Chalkboard is up. Sessions hear about it when they start, or at their next message.")
    if "--cost" in args:
        put(SRC / "hooks" / COST.name, COST)
        cost(True)
        print("Costs are noted from each session's next reply. Turn on Settings > Look > Cost to see them.")
    if "--hooks" in args:
        put(SRC / "hooks" / HOOK.name, HOOK)
        hooks(True, **{"async": True})
        print("Claude Code hook registered. Sessions started from now on show their brewing stages.")


main()
