# Coffee Bar

A layout for the [Herdr](https://herdr.dev) app where every coding agent is a barista. One look at the café tells you who is
working, how far along they are, and who needs you.

![Coffee Bar](preview.png)

Early release: made on macOS with Herdr 0.1.21 and Claude Code, not yet tried on many other setups.

## Install

```sh
git clone https://github.com/basselshurbaji/herdr-setups && cd herdr-setups/coffee-bar
tools/install.py --hooks --board --keys
herdr-app do layout.switch '{"name":"coffee-bar"}'
```

- `--hooks` lets Claude Code sessions started afterwards show their stages. Without it, and for other agents, you get the basic states: working, idle, needs you, ready.
- `--board` lets them use the [Chalkboard](#the-chalkboard). It adds a few lines to the context of sessions in Herdr, only while Coffee Bar is the layout.
- `--keys` adds the [shortcuts](#shortcuts). `--cost` adds what each session costs; turn it on in Settings > Look.
- `--remove` takes everything out again. Your own settings, hooks and keys are backed up and kept.

Added it from Herdr's gallery? Run the commands above too, for the theme and the hook. To look around with made-up agents, run `herdr-app do coffee-bar.demo`, and again to end it.

## The café

| Station | The agent is |
|---|---|
| **Order** | Thinking about what you asked |
| **Grind** | Reading and searching, before the first change |
| **Brew** | Changing files |
| **Taste** | Testing or reviewing |
| **Serve** | Committing, pushing or opening a pull request, then ready for you |

- **Needs you:** they hold up a ticket where they got stuck. **Idle:** they're on the sofa with a hobby, and asleep after an hour.
- **Subagents** are the small ones, in their barista's apron colour, up to three each. They work at stations of their own, also after their barista has finished. Click one to follow its session.
- **The hat is the effort level**, from a beanie (low) to a crown (max). It's on fire while Ultra is on. Click it on the ticket to change either.

## The tickets

Each agent has one below the café: what it's doing right now, the repo and branch it's in, what it's working on, the tools and browser it's using,
its pull requests and task, and in small print its to-dos, uncommitted files, context and cost. Hover for the names and the full path. Nearly everything else can be clicked.

- When an agent asks you something or needs your approval, **its ticket shows the question and a button for each choice**. A click sends it only if that question is still on its screen.
- **Reply** opens the rest, without leaving your terminal: questions with tick boxes, several questions in a row, plans to read before you approve them, and answers in your own words.
- **+ Open PR** and **+ Asana task** (or Jira, Linear, GitHub; choose in Settings > Look) ask the agent to make what's missing. They show when it stops working, and are always behind the three dots. You see the request before it's sent.
- **Several pull requests** in one session, such as one per repo, each show with the repo's name, checks and comments. Finished ones are counted as "+2 merged".
- The three dots have the rest, such as **Go home**, which ends the session.

## The Chalkboard

Agents write a line about what they're working on, and read each other's. It's the board in the middle of the room: click it, or the **Chalkboard** tab,
to see everyone, and for each one what they wrote so far, their pull requests, task and work in hand.

- Whoever writes a line walks over to the board to do it.
- Nobody is interrupted by a new line. Agents see the others' when they write their own, with the new ones marked. If someone is already on the same work, or it belongs with another agent, it stops and asks you: leave it to them, hand over a part, or work together.
- Agents write when they start, change plans, get stuck or finish, and are reminded when their line is 45 minutes old. **Ask for an update** wakes one to write now.
- Tell an agent "check with Muhalhil about the contract" and it finds on the board who that is, and messages that session through Claude Code. An envelope flies over.
- Or choose **Collaborate with…** behind a ticket's three dots: pick an agent, or let it choose whose work fits best. They agree who does what before changing anything.
- Names, repos, branches and pull requests fill in by themselves. Only Claude Code agents write lines.
- If Claude Code asks before each line, allow `Bash(python3 ~/.claude/hooks/coffee-bar-board.py:*)` in its permissions, with the path as it shows it.

## Beside your terminal

- **Files, Changes and Pull Request** open in the terminal's place. Tick review comments on a pull request to send them to the agent. Choose at the top which of the session's pull requests to see, finished ones too, or open a new one.
- **Search** finds files and text in the agent's repo.
- **Pull requests**, in the footer, lists the ones waiting for your review and your own. Pick up the session that worked on one, or start a new one.
- **+ New** starts an agent or a terminal on any of your devices, or carries on with an earlier Claude session.
- **Alerts** reach you in other apps too, with a count on the Dock icon.

## Shortcuts

| Key | |
|---|---|
| ctrl-shift-n / r | Go to the agent that has waited longest / reply to it |
| ctrl-shift-e / g / m | Files / changes / pull request |
| ctrl-shift-b | The Chalkboard |
| ctrl-shift-p | Your pull requests |
| ctrl-shift-c | Hide or show the café |
| cmd-shift-o / cmd-shift-f / cmd-e | Find files / text / recent files (macOS) |

## Settings

Looks are in Settings > Look: names in Latin or Arabic script, animations, alerts, tasks and cost. The rest is optional, in
`~/.config/coffee-bar/settings.json`; start from [settings.example.json](settings.example.json).

| Key | What it's for |
|---|---|
| `quickReplies` | Up to four ready messages for Reply |
| `ask.pr`, `ask.task` | Your own wording for those requests, such as `/newpr` |
| `tidyAfterHours` | How long idle before it offers to send an agent home (24) |
| `costWarn` | Dollars at which a session's cost turns amber |
| `previews` | Per repo, the address of a branch's preview, with `{branch}` or `{slug}` |
| `pullRequests` | `hide` repos, say in which `folders` they are, and your own `start` message for a new session |

To see whether an Asana task is done or overdue, put a [personal access token](https://app.asana.com/0/my-apps) in `~/.config/coffee-bar/asana-token` and `chmod 600` it.

## Privacy

- The hook writes a small file per terminal, readable only by you: the kind of activity, file name or site, Claude's description of a command, timings, and links. Never prompts, messages, code or commands.
- What agents write on the Chalkboard stays in a file like that until their session ends. Every agent here can read it.
- The café reads the end of an agent's screen, for its question and effort, and Claude Code's saved sessions. It types into an agent only when you press something.
- It goes online only through `gh`, for pull requests, and to Asana if you gave a token.
- Cost is Claude Code's own figure at API prices. On a subscription that isn't what you pay.

## Working on it

[RECIPE.md](RECIPE.md) explains how it's built and behaves. The parts are separate mods, and most work in other layouts too.

```sh
node tools/art.mjs                       # redraw the art
node --test test/*.mjs                   # the café
python3 test/test_hook.py                # the hook and the installer
python3 test/test_board.py               # the Chalkboard
python3 test/test_sessions.py            # finding and closing sessions
herdr-app check "$PWD/mods/coffee-bar"   # load the mod in Herdr
```

Tool logos are from [Simple Icons](https://simpleicons.org) (CC0) and belong to their owners. The font is [Geist](https://github.com/vercel/geist-font) (SIL Open Font License).
