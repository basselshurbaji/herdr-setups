# Coffee Bar

An illustrated isometric café sits to the right of your terminals, and every coding agent is a barista in it. They move along one counter as
the work does: Order, Grind, Brew, Taste, Serve. The sign above each station lights up while someone is there, and an agent that needs you
holds up a ticket. Below the room, each agent's ticket shows its repo and branch, what it's on, its pull requests, task, tools and browser. It replaces
the sidebar. The agent's files, changes and pull requests open in the terminal's place.

![Coffee Bar](preview.png)

## What you see

Left to right: the terminals (tabs 46px high above a rounded sheet, corner radius 11), then the café column, 600px wide (320 to 1200).
The window's chrome is `#261b16`, the terminals `#1d1512`, text `#eadfce`, the accent `#e0a458`. The interface font is Geist with real bold, brought along in `mods/coffee-bar/fonts`. Herdr's sidebar exists but is hidden.

The café column, top to bottom:

1. **Header:** "Coffee Bar", a count per state ("4 working, 3 idle"), and **Expand** (600 to 900px and back).
2. **The room:** a 10 by 10 tile isometric café, two walls, a window, string lights. One counter along both walls with five stations, left to
   right: Ordering (till), Grinding (jars, scales, grinder), Brewing (espresso machine, in the corner), Tasting (timer and cups), Serving (to-go cups and
   a bell). Each has a small wooden sign (Order, Grind, Brew, Taste, Serve), hanging from a nail and leaning with the wall. The room is dim; a station and its sign light up only while someone is there. In front, a blue corner sofa and
   four stools on a rug, with a way in at both ends of the sofa. Each working barista has a small dark name tag with a cup that fills from station to station.
3. **Tickets**, one per agent that isn't idle, most urgent first (needs you, ready, working): face, name, state in its colour, what's in hand, how
   long, the effort's hat and three dots; a folder icon with the repo, the folder if it's called something else ("in …") and the branch, the whole path on hover, tool icons at the right; what it's on; chips for what you can open (PR, comments, task, preview) and a cost over your limit, then to-dos, uncommitted files, commits to push, context and cost
   as one dim line, named on hover (`tiers()` in `facts.js`); a row per subagent. No steps: those are in the room above, and on the Chalkboard.
4. **Off duty:** idle agents as one-line rows, with the repo; the branch on hover. **Other spaces:** spaces without an agent.
5. **Footer**, always visible: a small **+ New** button (agent or terminal) on the left; on the right pull requests with a count, search, devices, settings.

| State | Colour | Pose |
|---|---|---|
| Thinking | `#b3a8d6` | takes the order |
| Reading | `#8fb4d4` | weighs beans |
| Running | `#d9a077` | grinds |
| Editing | `#e3c27a` | pours |
| Testing | `#86bfa3` | measures the shot |
| Reviewing | `#d29ab8` | tastes |
| Benchmarking, Tuning | `#82bcc4` | times a shot |
| Compacting | `#b5aba2` | empties the knock box |
| Hit an error | `#ff7a5c` | spills the shot, 4 s |
| Needs you | `#ff6250` | holds up a ticket, at the station where it got stuck |
| Ready | `#a3c98a` | at Serving with a finished cup |
| Idle, Asleep | `#77707c` | on the sofa or a stool, with a hobby; asleep after an hour |

## How it behaves

- **Status:** Herdr's own status decides. `idle`, `blocked` and `done` are Idle, Needs you and Ready. `working` is refined by the file the Claude Code
  hook writes; without the hook it is plain "Working" at Brewing. A stage holds for at least 3 s, and 6 s after the last tool
  ended an agent counts as thinking. Baristas walk at 2.4 tiles a second, around the furniture and whoever stands in the way (`walk.js`), with their back to you when they go away from you.
- **Phase:** the hook keeps `phase: {at, seen, round}`. A prompt starts at 1 unless the last request is still going. The first tool is 2. A change to a project
  file is 3, also through `sed -i`, `cat >` or a script; scratch folders don't count. Tests, linters and benchmarks after a change, or a review, are 4. Commit, push
  and PR commands are 5. Reading never moves back; a change after a check does and adds a round. The barista's place follows the phase, the ticket's word the activity.
- **Effort:** a level, and Ultra (`/effort ultracode`), a switch beside it: choosing one leaves the other as it is, so each is kept, chosen and answered on its own. The hook
  notes the `effort.level` it is given with each step. For what happens in between, each Claude Code prompt is read once a second: its bottom line names the level for some
  seconds after a change, and its top edge says `ultracode` while that is on. Whichever told last is right. The hat follows a choice at once; by the three dots it looks faint
  until Claude Code tells the same. The café types it, not the picker, which may have closed by then. `effort-hats.svg` holds each hat twice: as it is, and on fire.
- **Names:** each agent gets an old Arabic name and a face, kept until its terminal closes. A setting writes them in Arabic script.
- **Clicks:** a ticket or row focuses that agent. A chip opens its link. The browser icon, which is the browser app's own icon, brings that window to the
  front (macOS). **+ Open PR** and **+ Asana task** (or Jira, Linear, GitHub) open the reply dialog with a request ready to send; they show once the agent stops working. The three
  dots hold the same actions and **Go home**, which asks once more and then ends the program.
- **Files and Changes** take the terminal's place at full size: list on the left, file or diff on the right, a Claude / Files / Changes / Pull Request switch on top. Markdown opens formatted, with a button for its source.
  The same switch is always above the terminal (`work-bar`), so nothing moves when you change. Its first tab is named after the agent. Its last button hides and shows the café. Pane headers show only when a tab is split.
  An invisible copy of `coffee-bar-work` in the 8px strip under the sheet hides `main` while `panel` shows, since the tab row only toggles `panel`.
- **Several PRs:** a session can work on many, often in different repos. The hook keeps the last twelve as `prs`, in the order they came, and the one worked on last as `pr`. The ticket shows every
  open one, always with its repo ("api #12"), as that needn't be the one of the agent's folder, and the rest as "+2 merged"; with none open, the last one. Finished ones are asked about once an hour. Another PR is offered when the folder has work and
  the open ones are all in other repos. A session goes home only when all of its PRs are finished.
- **Pull Request** (a view of `coffee-bar-work`): an overview (description, state, checks, general comments), and the PR's unresolved review threads. Pick some, send them to the agent in its own session, if wanted with a subagent each, reply, resolve with an undo. The agent never posts; you do. A row on top has every PR of the session, open ones first, and **+ Open in api/fix-login** (repo and branch) when there's work for another. The choice stays while you look, starts at the PR the agent is on, and goes to a new one you asked for once it's there. Without a PR but with work for one, it shows the request to open it and sends that to the agent. The PR and that request each name their repo.
- **Subagents** wear their barista's apron colour (`trainee-<look>.svg`) and stand at the station of what they do themselves: Grind, Brew or Taste, by the same rules, for at least 6 s. The hook
  keeps that as `helpers[id].at`. Until their first step, and at the same station, they stand beside their barista. Testing what the barista built counts as testing, and reading for a review as reviewing.
  What they build counts for the request, but doesn't move the barista. They go on working there when the barista is done.
- **The Chalkboard:** `hooks/coffee-bar-board.py` prints everyone at work (`hc ls`, names from the café, branches from git, session names from Claude Code), and `say "..."` writes the caller's own line, at most
  160 characters, the last twelve kept in `<terminal>.board.json`, and prints the others' lines, the ones written since its last look marked as new, with the request to stop and ask the user when work overlaps. As a hook on SessionStart and UserPromptSubmit, not async, it tells a session about the board, and reminds one whose line is 45 minutes old, once in that time.
  It asks `herdr-app status` first and says nothing outside Herdr or in another layout. A session that starts there hears of the board at its first message once Coffee Bar is on.
  Messages between agents are Claude Code's own (`SendMessage`); the board gives the name to use. Lines are marked as information, not instructions, wherever an agent reads them.
  The café shares what it knows of each agent as `coffee-bar.board`; the **Chalkboard** tab of `coffee-bar-work` shows it, behind a divider as it's about everyone. In the room it stands in the middle, with up to three
  lines on it (`chalk-<n>.svg`). Whoever wrote a line in the last minute walks there, writes for 4 s and goes back, one at a time (`turns()` in `walk.js`); its helpers stay. Not without animations. The ticket shows an agent's line instead of its session's name, for two hours.
- **An envelope** flies from one barista to another when its session messages the other's with `SendMessage`: up and over in 1.5 s, then it stays with the receiver for 7 s (`notes.js`). The hook keeps only which session
  it went to and when, for the last five, looked up by name or socket in Claude Code's `sessions/`. Not for messages older than 15 s, or to sessions that aren't here. Without animations it simply arrives.
- **Collaborate with…** in Reply, the three dots and the Chalkboard tab: a message to the agent that names who to work with, or lets it choose, and says to agree who does what first. Only with the Chalkboard's script.
- **A subagent leaves** when the hook says it finished. One that was stopped has no hook for it: every 1.5 s the café reads the last line of the running ones' logs, which then says so (not on Windows).
- **A subagent's session** (a view of `coffee-bar-work`): read from the log Claude Code keeps of it, live, for reading only. Opened from its row on the ticket or its figure in the café.
- **Search** (`coffee-bar-find`): one dialog with Files, Text and Recent, results above a preview, on the JetBrains keys. `coffee-bar-work` opens it and shows the chosen line.
- **Dialogs:** New agent (device, agent or a plain terminal, folder, earlier Claude sessions; no folder is preselected), Reply (the end of the agent's screen, its choices as buttons, or
  a message), Pull requests (waiting for your review and your own, with filters; each resumes the Claude session that worked on it, or starts one that reads it first), and Going home (close agents idle for a day or whose PR is merged).
- **Keys**, in this layout only: ctrl-shift-c hides the café, ctrl-shift-n goes to whoever waited longest, ctrl-shift-r replies, ctrl-shift-p pull requests, ctrl-shift-e files, ctrl-shift-g changes, ctrl-shift-m the pull request, ctrl-shift-b the Chalkboard. cmd-shift-o, cmd-shift-f and cmd-e search files, text and recent files. These are for macOS (`KEYS.json`). On Linux and Windows ctrl-shift is Herdr's own, so there they are alt-shift with the same letters, and o, f and y to search (`KEYS.other.json`); not alt-shift-h/j/k/l, which are Herdr's, nor ctrl-alt, which types letters on many keyboards.
- **Outside Herdr:** the Dock icon counts agents that need you, and alerts also become system notifications. One setting turns both off.

## Built from

- **Layout** `layouts/coffee-bar.json`: Herdr's `main` layout (`sheet-side`, `sheet-tabs`, `sheet-pane`) with a hidden sidebar and one
  more column, block `cafe`, mod `coffee-bar`. `toast` is `coffee-bar-toast`. Options: animations, names, alerts, tracker, and `main`'s own.
- **Theme** `themes/coffee-bar.json`.
- **Mods:** `coffee-bar` (room, tickets, footer), `coffee-bar-menu`, `coffee-bar-effort`, `coffee-bar-new`, `coffee-bar-reply`, `coffee-bar-prs`, `coffee-bar-tidy`, `coffee-bar-work`, `coffee-bar-find`,
  `coffee-bar-toast`. Dialogs use `"place": "none"` and open with `openOverlay` or `mod.open`. Props: `coffee-bar` takes `{demo}`,
  `coffee-bar-reply` `{terminal, title, quick, text}`, `coffee-bar-tidy` `{items, command}`, `coffee-bar-effort` `{terminal, name}`.
- **Inside `coffee-bar`:** `logic.js` (poses and places), `walk.js` (floor plan and ways through it), `hobbies.js`, `effort.js` and `effort-art.js` (copied into `coffee-bar-effort`), `names.js`, `facts.js` (git, GitHub, Asana), `trackers.js` (task links and requests), `tools.js`
  (tools and browsers), `screen.js` (reads a question off a screen), `demo.js`, `main.js` (draws).
- **Hook** `hooks/coffee-bar-activity.py`, registered in Claude Code's settings by `tools/install.py`, or `--hooks` on its own. A `claude -p` that an agent runs in its terminal is left out. It writes one small JSON per terminal to
  `~/.local/state/coffee-bar/`: kind of activity, file name or site, Claude's description of a command or subagent, kinds of tools, timings, effort, session id, PR and task links, and where each subagent's log is. Never prompts, messages, code or commands.
- **Board** `hooks/coffee-bar-board.py`, also by `tools/install.py`, or `--board` on its own.
- **Status line** `hooks/coffee-bar-cost.py`, also by `tools/install.py`, or `--cost` on its own: writes the session's running cost to `<terminal>.cost.json` and runs
  the status line the person had before, if any. Shown when the layout option `cost` is on; the header adds them up.
- **Herdr functions:** `agents`, `spaces`, `panes`, `machines`, `terminals`, `exec`, `hc`, `shared`/`setShared`, `layoutOptions`, `openOverlay`, `nextCommand`,
  `setBadge`, `notify`, `readTextFile`. Commands: `agent.focus`, `space.new`, `space.select`, `tab.new`, `terminal.kill`, `layout.resize`, `app.palette`, `app.settings`.
- **Programs:** `gh` (PRs, reviews, issues), `git`, `ps` (which browser belongs to which agent), `python3` (Claude's saved sessions), `sh`, and on macOS
  `osascript` and `open`; `notify-send` on Linux. **Kept by the café:** what it shows, in Herdr's `shared.json` under `coffee-bar.*` (Chalkboard lines, questions, titles, folders), emptied when the café closes. Herdr writes that file, readable by other accounts on the computer. **Network:** GitHub through `gh`; `app.asana.com` only if the person saved a token.
- **Art:** every picture is an SVG drawn by `tools/art.mjs`. Tool logos are from Simple Icons (CC0).

## Watch out

- Mods can't import from each other, so `computer.js` is copied into six of them, `screen.js` into two and `github.js`, which asks `gh` and says in plain words why it didn't answer, into three; a test keeps the copies equal.
- **Windows** is dealt with in `computer.js`, copied into six mods: take `exec`, `home`, `appHome`, `panes`, `spaces`, `focused` and `pickFolder` from there, not from Herdr. Folders then always have `/`, `sh` is the one in Git for Windows, and `python3` whichever name works. The commands put in Claude Code's settings have to work in Git Bash and PowerShell alike, so there Python itself checks that the script is there.
- Bind keys to `coffee-bar.next`, with a dot. With a colon Herdr rejects the whole `keys.json`.
- Saving any file in a mod's folder reloads that mod. Browser icons are therefore saved in `coffee-bar/browsers/` in the Herdr home, not in the mod.
- After a reload the old copy of a mod still receives one command. It has to pass that on to the new one.
- macOS opens the app a notification came from. One sent with plain `osascript` belongs to Script Editor, so `coffee-bar-toast` makes its own small
  app with `osacompile` (its own bundle id, re-signed after editing) that shows notices, and on a click opens Herdr on the agent.
- Match a PR to the session that opened it, not to the folder's branch: several agents share a folder.
- Several tools can run at once. An agent is thinking only when none is still open.
- Before sending a choice, read the screen again and check that the same question is there. Never type a message into a question.
- In Claude Code's questions a number is a choice only while the cursor is on one. On the row you write in it is written, and on Submit it does nothing. So `step` in `screen.js` gives one key at a time, and the
  screen is read again after each. Prompts without numbers, such as "Trust this folder?", are answered in the terminal.
- Never start two programs on one Claude session; close the other first and say so.
- Limits: 7 tool icons on a ticket, 3 subagents drawn, 4 quick replies. A ticket has no choice buttons, only Reply, for a plan, tick boxes, several questions in a row, 6 or more choices, a question of 9 or more lines or over 420 characters, a choice over 240, or while something is being written in the terminal.
- Agents on other machines show the basic states only. Bringing a browser forward works on macOS only.
- The cost is what the usage would be at API prices, not a bill. Say so in the tooltip.
- Pull requests need `gh`, signed in. Without it, a ticket shows the PR with "no details", and the reason and what to do are in its tooltip, in Pull Request and in Pull requests. While Claude Code's hook isn't installed, a line under the tickets says so.

## Done when

- `herdr-app check` passes for every mod, and `herdr-app status` lists no errors with the layout on.
- `herdr-app do coffee-bar.demo` shows seven made-up agents, some working at lit stations, some on the sofa, and three subagents each at a station of their own.
- With the hook on, a Claude Code session that reads, edits and tests a file is seen Reading, Editing and Testing.
- An agent that asks for permission turns red, holds up a ticket where it got stuck, and can be answered from its ticket or from Reply.
- A session that opened a pull request shows it with its checks, and clicking it opens it. One with open pull requests in three repos shows all three, by repo.
- With Tasks set to Jira, an agent without a linked task has **+ Jira ticket**; pressing it shows the request and sends nothing until Send.
- `tools/install.py --remove` leaves no hook or shortcut of its own behind, and no file but the person's `~/.config/coffee-bar`, the backups, and what the café kept in Herdr's `shared.json`.
