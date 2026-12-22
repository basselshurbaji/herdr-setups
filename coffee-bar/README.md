# Coffee Bar

A layout for the [Herdr](https://herdr.dev) app. Every coding agent is a barista in an illustrated isometric
café beside your terminals, and what they're doing tells you what the agent is doing. Its files, changes and pull request
open in the terminal's place, one click away.

![Coffee Bar](preview.png)

Early release: made on macOS with Herdr 0.1.21 and Claude Code, and not yet tried on many other setups.

## Install

```sh
git clone https://github.com/basselshurbaji/herdr-setups && cd herdr-setups/coffee-bar
tools/install.py --hooks --keys
herdr-app do layout.switch '{"name":"coffee-bar"}'
```

If you added it from Herdr's gallery you have the layout and its mods, but not the theme or the hook: run the commands above for those.

Without `--hooks` you get the four basic states only. With it, a hook is added to
`~/.claude/settings.json` (backed up first, your other hooks are kept) and Claude Code sessions
started afterwards show their stages. `tools/install.py --remove` takes everything out again.

`--keys` adds these to `~/.config/herdr-app/keys.json` (backed up first, keys you already use are kept). They work in
this layout only: ctrl-shift-c hides the café, ctrl-shift-n goes to the agent that has waited longest, ctrl-shift-r
replies to it, ctrl-shift-p opens your pull requests, ctrl-shift-e the files, ctrl-shift-g the changes and ctrl-shift-m its pull request. The search keys are under [Search](#search). For a made-up shift to look at, run
`herdr-app do coffee-bar.demo`, and again to end it.

## How far along they are

One counter runs along the walls, left to right. A barista stands at the station of the phase their agent is in, and the
sign above it (Order, Grind, Brew, Taste, Serve) lights up. The cup on their name tag fills on the way. They walk there around the furniture and each other. Idle agents sit in the lounge, on the sofa
or a stool, each with a hobby, and are asleep after an hour.

| Station | The agent is |
|---|---|
| **Ordering** | Understanding: thinking about what you asked, before touching anything |
| **Grinding** | Gathering: reading, searching and running things, before the first change (also plan mode) |
| **Brewing** | Building: changing files |
| **Tasting** | Checking: running tests, linters, type checks or benchmarks on its changes, or reviewing a pull request |
| **Serving** | Finishing: committing, pushing, opening or answering a pull request; then **Ready** for you |

- The ticket shows the same five steps; hover one for what it means. A thin line is a step it didn't need: a question goes from Grinding to Serving.
- Reading one more file while building moves nobody back. Changing files again after a check does, and counts as a new
  round ("Brewing ×2").
- An agent that needs you holds up a ticket at the station where it got stuck.
- Something you add while it works belongs to the same request. A new request starts at Ordering.
- It's a phase, not a percentage. If the agent keeps a to-do list, its count ("3 of 7") is at the end of the steps.
- Changes made by commands are recognised where possible (`sed -i`, `cat > file`, small scripts). Scratch files don't count.

The word beside the name is what it's doing right now: Thinking, Reading, Running, Editing, Testing, Reviewing,
Benchmarking, Tuning, Compacting or Hit an error. Subagents are trainees alongside, up to three, each with a name. They follow their barista, and are beamed up when they finish or are stopped.
The ticket lists them too, while they work. Click one to see its session live, for reading only. A commit is a to-go cup
for 20 seconds, a review verdict a stamped bag.

Idle, Needs you and Ready come from Herdr and work for any agent that reports its status to it. The rest need
the Claude Code hook; other agents simply say "Working" and stand at Brewing, without steps.

- **Reviewing** starts with `gh pr diff`, `gh pr review`, `gh pr checkout`, a GitHub review tool or
  `/code-review`, and lasts until the agent edits a file or ends its turn.
- **Benchmarking** starts with hyperfine, k6, wrk, autocannon, `go test -bench`, `cargo bench`,
  `vitest bench`, `pytest --benchmark-only` or an `npm run bench`, and lasts the whole turn. Timings
  are read from hyperfine and `go test -bench` only.
- A station or a word stays for at least 3 seconds, so nobody twitches.

## New agent or terminal

**+ New** at the bottom of the café asks for the device (this computer or a machine you added to Herdr), which of the
agents installed there, and the folder. Nothing is filled in for you: pick a recent folder, type to search your recent folders and the ones
beside them, or type a path. Arrow keys move through the list. If the folder already has a space the agent opens there as a tab, otherwise in a new space.
Choose **Terminal** instead of an agent for a plain shell in that folder, on any of the devices.

For Claude Code it also lists the folder's earlier sessions, from the terminal or the Claude desktop app. Pick one to
carry on with it. If it's still open somewhere else, it is closed there first (the dialog says so before you press),
because two programs can't share a session; if it's already in Herdr you're taken to it.

To open it from the keyboard, bind a key to `coffee-bar.new` as in `KEYS.json`.

## When someone needs you

- The Dock icon shows how many agents are asking something or have finished, and Herdr's alerts also appear as system
  notifications while you're in another app (macOS and Linux). On macOS, clicking one opens Herdr on that
  agent. Each agent has at most one waiting, its newest. They come from a small app called Coffee Bar, made on your computer the first time, so macOS asks once
  whether it may notify you. On Linux a click does nothing; ctrl-shift-n goes to the agent. Settings > Look > Alerts outside Herdr turns both off.
- The ticket says what it's asking. **Reply** shows the end of the agent's screen with its choices as buttons, or a
  message box with your quick replies, without leaving your terminal. A choice is sent only if the same question is
  still there, and a message is never typed into a question. Questions with tick boxes are answered in the terminal.

## Pull requests

The branch icon in the footer counts the ones waiting for your review, across repos. It opens them beside your own open ones. Someone else's PR says
"approved" only once you have approved it, here and on tickets, whoever else did.
Filter by repo or author, or type part of a title, a number or a state such as `conflicts`. The repo and author you pick are remembered.
The button beside each one continues the work:

- **Resume session** opens the Claude Code session that worked on that PR last, found in Claude Code's own logs. If it's open in the Claude app
  or another terminal, the button says **Move here** (or **Stop and move** while it's working) and closes it there first.
- **New session**, when there is none, starts an agent that reads the PR, says where it stands and waits for you. It's asked not to change files or
  post anything yet. It starts in your copy of the repo, looked for next to the folders you have open; if there is none it asks once.
- **Go to agent** when it's already open in Herdr.

## Files and changes

**Hatim / Files / Changes / Pull Request** (the agent's own name first), with the lines added and removed, is always above the terminal. Files and Changes open in the terminal's place, at full size beside the café, for the folder of
the agent you're on. The first one is named after the agent, or **Terminal** for a plain shell. Pressing it, Escape, a ticket or a tab brings the terminal back.

- **Changes** lists what's not committed by folder, with the diff beside it. On a branch, **Whole branch** shows everything since it began, also what
  the agent has committed. The arrow keys go through the files. You can commit everything from the bottom line.
- **Files** has the tree and a search; files git ignores are left out. **Whole file** and **See changes** go from one to the other.
  Markdown opens formatted, and **Source** shows it as written. Links to other files open there too. Pictures are not loaded, and HTML stays as text.

The last button of that bar, or ctrl-shift-c, hides the café and brings it back. While it's hidden, a dot there means an agent needs you or is ready.

Herdr's own Files and Changes buttons, at the end of the tab row, are hidden while this layout shows. Other layouts keep them.

## Pull Request

![A pull request's overview](pull-request.png)

**Pull Request**, in the same bar (ctrl-shift-m), opens on an **Overview** of the agent's PR: its description, state, checks and size, and the comments on it as a whole, with what reviewers
said when they approved or asked for changes. You can add a comment at the bottom. Pictures are links. It looks again every 20 seconds while open, or when you press **Refresh**.

**Review comments** has the unresolved review threads, each with the code it's about. The ticket also says `3 comments` while there are some, and clicking that goes straight to them. Tick the ones you want, then:

- **Send** them to the agent you're on, in the same session. With **One subagent per comment** it splits them over subagents of its own.
- **Resolve** them on GitHub, with an undo. **Reply** answers the thread you're reading.

The agent is told to change the code only, and not to commit, push or post: replying and resolving is yours. The comments go to it as quotes, without
parts GitHub hides. Your PRs in the pull requests list show how many are unresolved.
Nothing is sent, posted or resolved by itself.

Without a pull request, but with work for one, it shows the request to open it (your own words, if `ask.pr` is in the settings). Add something if you like, then **Ask**
sends it to the agent, which commits, pushes and opens it. The same goes for new work after a PR was merged or closed.

## Search

The magnifier above the terminal, or the keys of JetBrains editors (added by `--keys`, for macOS):

| Key | Finds |
|---|---|
| cmd-shift-o | **Files** by name: part of it, first letters (`UPV` for `UserProfileView.ts`), a path, or `name:42` for a line |
| cmd-shift-f | **Text** in files, with match case, whole words, regular expressions, and only some files (`*.js`, `!test`) |
| cmd-e | **Recent** files, then those with uncommitted changes |
| cmd-f | Text in the file you're looking at, once you've clicked in Files or Changes. In a terminal it's Herdr's own search |

Arrow keys choose, with a preview below; Enter opens the file at that line; Tab goes to the next kind. It searches the repo of the agent you're
on, also on other machines, with `git grep`: new files count, ignored ones don't. Shift twice can't be bound in Herdr.

## Going home

When agents have been idle for a day, or their PR was merged or closed and they've rested half an hour, a line under **Off duty**
offers to close them together. You pick who. Pinned agents and the one you're looking at are never offered.

## Your settings

Optional, in `~/.config/coffee-bar/settings.json`, read while it runs. Start from `settings.example.json`.

| Key | What it's for |
|---|---|
| `quickReplies` | Up to four ready messages in the Reply dialog |
| `tidyAfterHours` | How long idle before an agent could go home (24) |
| `ask.pr`, `ask.task` | Your own wording for those requests, such as `/newpr` or a project to use. `{task}`, `{pr}`, `{a}` ("a Jira ticket") and `{tracker}` are filled in |
| `costWarn` | Dollars at which a session's cost turns amber |
| `previews` | Per repo, the address of a branch's preview, with `{branch}` or `{slug}` (lowercase, dashes). Deployments reported to GitHub, as Vercel and Netlify do, are found without it |
| `pullRequests.hide` | Repos or owners to leave out |
| `pullRequests.folders` | Where a repo is, if it isn't found |
| `pullRequests.start` | Your own first message for a new session on a PR, with `{url}`, `{number}`, `{repo}` |

## No sidebar

The café takes its place. Click a ticket to go to that agent, and a row under **Other spaces** to go to a space without
one. Agents on another machine say which. The footer has search, devices and settings. Herdr's sidebar is only hidden:
the button left of the tabs or cmd-b brings it back.

## Tickets

- What the agent has in hand: a file name, or Claude's own description of the command.
- Pictures of the tools in hand: bright while running, dim for 45 seconds after. Terminal, files, search, web, browser, git, GitHub, Docker,
  Kubernetes, Slack, Asana, Notion, Figma, Linear, Datadog, Sentry, helpers, and a plug for any other connected tool.
- The browser it works in, as that browser's own icon (Chrome, Dia, Edge, a Playwright test browser...), on the ticket and beside its name in
  the room. **Click it** to bring that very window to the front (macOS; also in the three-dot menu). It finds windows opened by a script,
  and your own browser when Claude in Chrome uses it. A browser running without a window is a plain picture you can't click.
- Its to-do list as a progress bar, and a thin strip of its last 15 minutes.
- **PR** the session itself opened or worked on last, whatever branch the folder has checked out: failing or running checks, conflicts, review, merged. Uses `gh`. Click to open it.
- Its **task**, in Asana, Jira, Linear or GitHub issues: linked in the prompt, created by the agent, or in the PR's description. Click to open it.
  To see whether an Asana task is open, done or overdue, put a [personal access token](https://app.asana.com/0/my-apps) in `~/.config/coffee-bar/asana-token`
  and `chmod 600` it. Without one it says "linked".
- Uncommitted files, commits to push or pull, and the size of Claude's context.
- **Cost** of each Claude Code session, with the total of the open ones in the header. Off until you run `tools/install.py --cost` and turn on
  Settings > Look > Cost. It's Claude Code's own figure at API prices, so on a subscription it isn't what you pay. Other agents, and those on
  other machines, show none. It comes through Claude Code's status line; if you have one, it's kept and shown as before.
- **+ Open PR** when there is work without a pull request, and **+ Asana task** (or Jira ticket, Linear issue, GitHub issue) when no task is linked.
  They show the request in the Reply box; you can add to it, then send it, and the agent does it with the tools it has. Choose where your tasks are
  in Settings > Look > Tasks. It's off until you do.
- **Preview** of the PR's branch. Click to open it.
- **Effort**, by the three dots: how hard a Claude Code agent thinks, as the hat it works in: a beanie, a beret, a chef's hat, a wizard's hat or a crown. **Ultra** (Claude Code's
  ultracode) goes with any of them, and sets the hat on fire. Click it to choose another level or to switch Ultra; that types `/effort` into that agent. It needs the hook to know the
  level at all times. The hat comes off on a break.
- The three dots open a menu: reply, the PR, the preview (without a PR, of the branch the folder is on, which it names). **Go home** closes the session: it asks once more, ends the program, and the barista is beamed up. Claude Code
  keeps the conversation, so `claude --resume` brings it back.

## Names

Each agent gets an old Arabic name (Antarah, Abla, Hatim, Zarqa...) and a face when it starts, and keeps both
until it closes, through Herdr restarts and layout switches. Settings > Look writes them in Arabic script instead.
Beside it is the session's name and its repo, or its folder outside a repo: `Fix login - shop`. A name you give the
pane wins over the session's own title.

## Good to know

- It runs programs: `gh`, `git`, `ps`, `python3`, `sh`, `claude`, and on macOS `osascript` and `open`. It reads the end of an agent's screen to show
  its question and its effort, and Claude Code's saved sessions to list the ones in a folder. It types into an agent only when you press something.

- The hook writes `~/.local/state/coffee-bar/<terminal>.json`, readable only by you: kind of activity, the file name
  or site in hand, Claude's description of a command, which kinds of tools ran, counts, timings, the effort level and the links of the session's PR and Asana task. Never prompts,
  code, full paths or commands.
- Network: `gh` asks GitHub about the session's PR every 90 seconds, and Asana is asked about a linked task every
  3 minutes if you gave a token. Every 5 minutes it asks for the number of PRs
  waiting for you and where a session's PR was deployed. Nothing else, and nothing while the window is hidden.
- With `--cost`, a second small file per terminal holds one number, the session's cost.
- To find an agent's browser it looks at the list of running programs every 5 seconds. Your own browser is only counted when Claude in Chrome used it.
- Tool logos are from [Simple Icons](https://simpleicons.org) (CC0) and belong to their owners.
- Agents on other machines show the basic states, without the hook's details.
- **Expand** in the café's header makes it larger; dragging its left edge sets any width.
- The window goes dark from 18:00 to 6:00.
- Settings > Look has an Animations switch for still baristas.

## Working on it

The parts are separate mods. These work in any Herdr layout, without the café:

| Mod | Use it with |
|---|---|
| `coffee-bar-prs` | `mod.open {"name":"coffee-bar-prs"}`, or "Pull requests" in the command palette |
| `coffee-bar-reply` | `mod.open {"name":"coffee-bar-reply"}` for whoever has waited longest, or props `{terminal, title, quick}` |
| `coffee-bar-toast` | `"toast": "coffee-bar-toast"` in a layout |
| `coffee-bar-work` | A layout with nodes `main`, `panel` and `panel-body` like this one's; see the top of its `main.js` |
| `coffee-bar-find` | `coffee-bar-work`, which opens it and shows what you choose |
| `coffee-bar-effort` | `openOverlay` with props `{terminal, name}` |
| `coffee-bar-tidy` | `openOverlay` with props `{items, command}` |
| `coffee-bar-new` | `mod.open {"name":"coffee-bar-new"}` |

```sh
node tools/art.mjs                       # redraw the art
node --test test/*.mjs                   # poses, places, timing
python3 test/test_hook.py                # the hook and the installer
python3 test/test_sessions.py            # finding and closing sessions
herdr-app check "$PWD/mods/coffee-bar"   # load the mod in Herdr
```

`logic.js` decides poses and places, `names.js` who is who, `facts.js` reads git, GitHub and Asana, `tools.js` knows the tools and browsers, `coffee-bar-menu` is the menu (add to `actions()` and `obey()` in `main.js`), `main.js` draws, `tools/art.mjs` makes every drawing (SVG). `preview.png` and `pull-request.png` are `herdr-app shot` with the demo on. The interface font is [Geist](https://github.com/vercel/geist-font) (SIL Open Font License, in `mods/coffee-bar/fonts`), renamed Geist Coffee: Herdr's own has no bold. The layout is
Herdr's own `main` layout with one more column, so the tabs and the hidden sidebar are Herdr's.
