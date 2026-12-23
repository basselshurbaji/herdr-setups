#!/usr/bin/env python3
"""Installs Coffee Bar into the Herdr app. Run it again to update.

  tools/install.py            asks what you want; Enter takes everything. Later on it updates the parts you have
  tools/install.py --all      everything, without asking: --hooks --board --keys --cost
  tools/install.py --remove   take out everything it added

Or choose the parts yourself, also to add one later. The café always comes along:
  --layout   only the café; Claude Code's settings and your shortcuts stay as they are. Update with it too
  --hooks    let Claude Code tell the café what each agent is doing (the stations need it)
  --board    let Claude Code sessions use the Chalkboard, and tell them it's there (a few lines of context each)
  --keys     add its shortcuts to keys.json (yours are kept)
  --cost     note what each Claude Code session costs (uses its status line; one you have keeps working)

On Windows: python tools\\install.py
"""
import json, os, plistlib, re, shutil, subprocess, sys, time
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
NEEDS = "0.1.21"  # the Herdr it was made on
WINDOWS, MAC = os.name == "nt", sys.platform == "darwin"
ALL = ["--hooks", "--board", "--keys", "--cost"]
FLAGS = {*ALL, "--all", "--layout", "--remove"}
WHAT = ["Stations    Claude Code tells the café what each agent is doing", "Chalkboard  agents see what the others are working on (adds a few lines to their context)",
        "Shortcuts   such as going to the agent that waits for you", "Cost        what each session costs (in Claude Code's status line; one you have keeps working)"]
NEXT = f"{'cmd' if MAC else 'ctrl'}-shift-l"  # Herdr's own shortcut for another layout
BOARD_EVENTS = ["SessionStart", "UserPromptSubmit", "SessionEnd"]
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


def read(path):
    """A JSON file's text and what it says. One that is missing or empty says nothing."""
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    return text, json.loads(text.strip() or "{}")


def save(path, data):
    """Writes a JSON file if it changed, in one step, with a backup of what was there. Follows a link, and keeps who may read it."""
    text, before = read(path)
    if data == before:
        return
    real, new = path.resolve(), json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    for old in path.parent.glob(f"{path.name}.before-coffee-bar-*"):  # back to how it once was: then in the person's own formatting too
        try:
            if json.dumps(read(old)[1]) == json.dumps(data):
                new = old.read_text(encoding="utf-8")
        except ValueError:
            pass
    real.parent.mkdir(parents=True, exist_ok=True)
    tmp = real.with_name(f".{real.name}.coffee-bar-tmp")
    tmp.touch(mode=0o600)
    tmp.write_text(new, encoding="utf-8")
    if real.exists():
        shutil.copy2(real, path.with_name(f"{path.name}.before-coffee-bar-{time.time_ns() // 1000000}"))
        shutil.copymode(real, tmp)
    os.replace(tmp, real)


def settings():
    """Claude Code's settings. Asked for before anything is changed, so that a file we can't read stops us in time."""
    try:
        hooks(read(SETTINGS)[1], HOOK)  # tried out on a copy
        return read(SETTINGS)[1]
    except (ValueError, TypeError, AttributeError) as e:
        sys.exit(f"Nothing was changed. {SETTINGS} can't be read as Claude Code settings: {e}.\n"
                 "Fix that (plain JSON has no comments and no comma after the last item), then run this again.\n"
                 "To install without touching Claude Code: tools/install.py --layout --keys")


def python():
    """What Python is called on Windows. Its python3 may only open the Store, so each name is tried."""
    for name in ("python", "py", "python3"):
        try:
            if subprocess.run([name, "-c", "print(7)"], capture_output=True, text=True, timeout=10).stdout.strip() == "7":
                return name
        except (OSError, subprocess.SubprocessError):
            pass
    return f'"{Path(sys.executable).as_posix()}"'


def call(script, args=""):
    """The command that runs one of our scripts. Without its file it does nothing: Python would end with 2, which makes Claude Code refuse what you typed.
    On Windows it has to work in Git Bash and in PowerShell, so there Python itself looks whether the file is there."""
    if not WINDOWS:
        return f'[ ! -f "{script}" ] || python3 "{script}"{args}'
    return (f"{python()} -X utf8 -c \"import os,runpy,sys; sys.argv=sys.argv[1:]; os.path.exists(sys.argv[0]) and runpy.run_path(sys.argv[0],run_name='__main__')\""
            f' "{Path(script).as_posix()}"{args}')


def cost(data, add):
    """Puts ours in as the status line and keeps the one that was there, or puts that one back."""
    now = data.get("statusLine")
    ours = COST.name in str((now or {}).get("command", ""))
    if add and not ours:
        if now:
            YOURS.write_text(json.dumps(now, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        else:
            YOURS.unlink(missing_ok=True)
        data["statusLine"] = {**(now or {}), "type": "command", "command": call(COST)}
    elif not add and ours:
        if YOURS.exists():
            data["statusLine"] = read(YOURS)[1]
        else:
            del data["statusLine"]


def hooks(data, script, events=(), args="", **how):
    """Registers one of our scripts for these events only; with none, takes it out. `how` is the rest of its entry."""
    table = data.get("hooks") or {}
    had = bool(table)
    for ev in list(table):  # drop our own entries, leave everyone else's
        if any(script.name in h.get("command", "") for g in table[ev] for h in g.get("hooks", [])):
            for group in table[ev]:
                group["hooks"] = [h for h in group.get("hooks", []) if script.name not in h.get("command", "")]
            table[ev] = [g for g in table[ev] if g["hooks"]]
            if not table[ev]:
                del table[ev]
    for ev in events:
        table.setdefault(ev, []).append({"hooks": [{"type": "command", "command": call(script, args), **how, "timeout": 5}]})
    if table:
        data["hooks"] = table
    elif had:
        del data["hooks"]


def keys(add):
    """Adds the shortcuts that aren't taken, or takes out those still as we added them. Says whether it could."""
    path, ours = APP / "keys.json", SRC / "mods/coffee-bar" / ("KEYS.json" if MAC else "KEYS.other.json")  # elsewhere ctrl-shift is Herdr's own
    if not add and not path.exists():
        return True
    try:
        data = read(path)[1]
        for scope, table in read(ours)[1].items():
            mine = data.setdefault(scope, {})
            for key, command in table.items():
                if add:
                    mine.setdefault(key, command)
                elif mine.get(key) == command:
                    del mine[key]
            if not mine:
                del data[scope]
    except (ValueError, TypeError, AttributeError) as e:
        print(f"Your shortcuts were left alone: {path} isn't plain JSON ({e}).\n  {'Add' if add else 'Take out'} them by hand; they are in {ours}")
        return False
    save(path, data)
    return True


def command():
    """How to call herdr-app: by its name, or in full when this terminal doesn't find it. Herdr puts it there when it opens."""
    full = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs/herdr-app/herdr-app.exe" if WINDOWS else Path.home() / ".local/bin/herdr-app"
    return "herdr-app" if shutil.which("herdr-app") or not full.exists() else str(full)


def version():
    """Herdr's version as its app says, without starting it; None if there's no telling."""
    try:
        if not MAC:
            return re.search(r"\d+(\.\d+)+", subprocess.run([command(), "--version"], capture_output=True, text=True, timeout=10).stdout)[0]
        with open(Path(shutil.which(command())).resolve().parent.parent / "Info.plist", "rb") as f:
            return str(plistlib.load(f)["CFBundleShortVersionString"])
    except Exception:
        return None


def ask():
    """Which parts someone wants. Enter is everything."""
    print("Coffee Bar puts a café beside your terminals. What else should it install?\n")
    for n, what in enumerate(WHAT, 1):
        print(f"  {n}  {what}")
    while True:
        said = input("\nPress Enter for everything (recommended), or type the numbers you want, such as 1 3. 0 is only the café: ").strip().lower()
        picked = set(re.findall(r"\d+", said))
        if said in ("", "all", "y", "yes"):
            return set(ALL)
        if picked <= set("01234") and re.fullmatch(r"[\d\s,]+", said) and (picked == {"0"} or "0" not in picked):
            return {ALL[int(n) - 1] for n in picked - {"0"}} or {"--layout"}
        print("Those are the numbers 1 to 4, or 0.")


def switch():
    """Offers to show it right away."""
    try:
        if input("\nShow Coffee Bar in Herdr now? Enter is yes, n is no: ").strip().lower() in ("", "y", "yes"):
            r = subprocess.run([command(), "do", "layout.switch", '{"name":"coffee-bar"}'], capture_output=True, text=True, timeout=10)
            if r.returncode == 0:
                return True
            print("Herdr didn't answer. Is it open?")
    except (OSError, subprocess.SubprocessError, EOFError):
        pass
    return False


def remove():
    data = settings()
    for script in (HOOK, BOARD):
        hooks(data, script)
    cost(data, False)
    save(SETTINGS, data)  # first, so nothing calls a script that's gone
    keys(False)
    for script in (HOOK, BOARD, COST, YOURS):
        script.unlink(missing_ok=True)
    for f in reversed(FILES):
        (APP / f).unlink(missing_ok=True)
    for m in MODS + GONE + ["coffee-bar"]:  # the last holds the browser icons and the notification app it made
        shutil.rmtree(APP / m, ignore_errors=True)
        shutil.rmtree(APP / "data" / Path(m).name, ignore_errors=True)
    state = os.environ.get("COFFEE_BAR_STATE") or not os.environ.get("HERDR_APP_HOME") and Path.home() / ".local/state/coffee-bar"
    if state:  # the notes about each session. Another Herdr folder is a try-out: those of the real one stay
        for f in [*Path(state).glob("*.json"), Path(state) / ".lock"]:
            f.unlink(missing_ok=True)
        if Path(state).is_dir() and not any(Path(state).iterdir()):
            Path(state).rmdir()
    print(f"Removed Coffee Bar. If Herdr still shows it, press {NEXT} there for another layout.")
    if (APP / "shared.json").exists() and '"coffee-bar.' in (APP / "shared.json").read_text(encoding="utf-8", errors="replace"):  # not ours to edit: a running Herdr writes it again from memory
        print(f"Herdr's own {APP / 'shared.json'} still has what the café last showed, such as Chalkboard lines and pull request titles.")
    kept = [str(p) for p in (Path.home() / ".config/coffee-bar", *SETTINGS.parent.glob("settings.json.before-coffee-bar-*"), *APP.glob("keys.json.before-coffee-bar-*")) if p.exists()]
    if kept:
        print("\n  ".join(["Kept, to delete yourself if you like (your settings for it, and backups from before each change):", *kept]))


def main():
    args = set(sys.argv[1:])
    if args & {"-h", "--help"}:
        return print(__doc__)
    if args - FLAGS:
        sys.exit(f"Don't know {' '.join(sorted(args - FLAGS))}.\n\n{__doc__}")
    if "--remove" in args:
        if len(args) > 1:
            sys.exit("--remove takes out everything, so use it alone. To have fewer parts, remove first, then install the ones you want.")
        return remove()
    if not APP.is_dir():
        sys.exit(f"Herdr hasn't made its folder yet ({APP}). Install Herdr from https://herdr.dev, open it once, then run this again.")
    if "--all" in args:
        args = set(ALL)
    claude, first, talk = not args or bool(args - {"--layout", "--keys"}), False, sys.stdin.isatty() and sys.stdout.isatty()
    data = settings() if claude else None
    if not args:
        parts = {"--hooks": HOOK, "--board": BOARD, "--cost": COST}
        args = {flag for flag, script in parts.items() if script.name in json.dumps(data)}  # an update: what's there, and nothing you left out
        if not args:
            first = True
            if CLAUDE.is_dir() or shutil.which("claude"):
                args = ask() if talk else set(ALL)
            else:
                args = {"--keys"}
                print("Claude Code isn't on this computer yet, so its parts were left out. Run this again once it is.")
            claude = bool(args - {"--layout", "--keys"})
    had = (APP / "layouts/coffee-bar.json").exists()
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
    print("Updated." if had else "Installed.")
    if "--keys" in args and keys(True):
        print("Shortcuts added.")
    for flag, script in (("--hooks", HOOK), ("--board", BOARD), ("--cost", COST)):
        if flag in args or script.exists():  # one from an earlier time is never left behind the mods
            put(SRC / "hooks" / script.name, script)
    if claude:
        data = settings()  # as it is by now: Claude Code may have written to it
    if "--board" in args:
        hooks(data, BOARD, BOARD_EVENTS, " hook")  # not async: what it tells has to be there before Claude starts
        print("The Chalkboard is up. Sessions hear about it when they start, or at their next message.")
    if "--cost" in args:
        cost(data, True)
        print("Costs are noted from each session's next reply. Turn on Settings > Look > Cost to see them.")
    if "--hooks" in args:
        hooks(data, HOOK, EVENTS, **{"async": True})
        print("Claude Code hook registered. Sessions started from now on show their brewing stages.")
    if claude:
        save(SETTINGS, data)  # all at once, when every script is in place
    if not shutil.which("gh"):
        print("Pull requests need GitHub's own tool: https://cli.github.com, then gh auth login.")
    v, number = version(), lambda v: [int(n) for n in re.findall(r"\d+", v)]
    if v and number(v) < number(NEEDS):
        print(f"You have Herdr {v}, and this was made on {NEEDS}. If something is missing or broken, update Herdr first (Settings > Updates).")
    if (first or not had) and not (talk and switch()):
        how = "" if WINDOWS else f", or run:\n  {command()} do layout.switch '{{\"name\":\"coffee-bar\"}}'"  # its quotes don't survive every PowerShell
        print(f"To see it, open Herdr and choose Coffee Bar in Settings > Look{how}")


for out in (sys.stdout, sys.stderr):
    out.reconfigure(errors="replace")  # an old Windows terminal may not know every letter
try:
    main()
except (KeyboardInterrupt, EOFError):
    sys.exit("\nStopped. Run it again whenever you like.")
except OSError as e:
    sys.exit(f"Stopped: {e.strerror}: {e.filename}\nOnce that's solved, run the same command again; it picks up from there.")
