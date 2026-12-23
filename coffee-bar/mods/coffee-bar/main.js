import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, machines, shared, setShared, theme, run, props, readTextFile, settings, window, checking, layoutOptions, openOverlay, nextCommand, updates, hc, setBadge, notify } from "herdr";
import { panes, exec, home, spaces, appHome } from "./computer.js";
import { ROOM, CELL, POSES, ACT, OFF, SPOTS, STATIONS, wanted, settle, post, seat, stationOf, zoneOf, stance, track, project, spread, duration, ago, task, handy, press } from "./logic.js";
import { carry, FLY, REST } from "./notes.js";
import { depart, pause, overflow, legOf, whereabouts, behind, standBy, STRIDE, PLANT, STOOLS, CHALK, turns, WRITE } from "./walk.js";
import { HOBBIES, hobbyOf } from "./hobbies.js";
import { hire, assist, release, repoName, folderName } from "./names.js";
import { gitFacts, prFacts, PR_FIELDS, chips, repoOf, previewUrl, DEPLOYS, deployed, OPEN, unresolved, homeward, money, cutOff, finished, sortPrs, called, prSays, tiers, AT_API, unread, remoteOf, usable } from "./facts.js";
import { gh } from "./github.js";
import { TOOLS, using, browsers, FRONT, ICON } from "./tools.js";
import { parse, waiting, effortOn } from "./screen.js";
import { told, glimpse, levelOf, shownEffort, choose, openPicks, lift, wordFor, ULTRA, HEAD } from "./effort.js";
import { hat, badge } from "./effort-art.js";
import { TRACKERS, findTask, taskSays, request, unshared, wantsPr, besides } from "./trackers.js";
import { demoAgents } from "./demo.js";

const ART = "mods/coffee-bar/art/";
const TALL = 1.15; // a barista, against the room
const CREW = "coffee-bar.crew"; // shared key: names outlive restarts and layout switches
const GONE = 60e3;              // a terminal without an agent this long has closed it
const NORMAL = 600, BIG = 900;  // the café column, px
const LOCAL = /^t[0-9a-z]+$/i; // a terminal on this machine
const URGENT = { blocked: 0, done: 1, working: 2, idle: 3 };
const BYE = { beam: 80, launch: 260, rise: 520, off: 1000, end: 1400 }; // going home, in ms: the light comes down, they shoot up through it (`launch` after the light starts), it goes out, all done
const INK = "#1d1512";
const HOOK = ".claude/hooks/coffee-bar-activity.py"; // in your home folder
const HEEL = 350; // ms after which a helper goes after its barista, and the next one after that
const EVERY = { repo: 300e3, git: 15e3, pr: 90e3, past: 3600e3, open: 30e3, task: 180e3, settings: 10e3, deploy: 300e3, prs: 300e3, question: 3e3, hook: 30e3, ps: 5e3, cut: 1500, effort: 900 }; // how often to ask again

export default class CoffeeBar extends View {
  init(_props, cx) {
    this.size = { width: NORMAL, height: 900 };
    this.demo = !!props()?.demo;
    this.typing = new Set(); // terminals a level is being typed into
    this.acts = {};      // terminal -> what the hook last wrote
    this.lines = {};     // terminal -> what it wrote on the Chalkboard, oldest first: { say, t }
    this.costs = {};     // terminal -> dollars so far, from the status line
    this.shown = {};     // terminal -> { pose, since }
    this.board = null;   // whose turn it is at the Chalkboard (walk.js)
    this.picks = {};     // terminal -> the answer just given on its ticket: { q, key, busy, sent, error }
    this.mail = null;    // the envelopes under way (notes.js)
    this.homes = {};     // terminal -> its spot at the counter or the sofa, also while it is at the board
    this.places = {};    // terminal -> { pose: station, since }
    this.spots = {};     // terminal -> floor spot
    this.stands = {};    // subagent -> { x, y, zone, by, look }: its place and station, the spot of the barista it stands by, and that one's look
    this.duty = {};      // subagent -> { at, since }: its own stage, once it has one
    this.walks = {};     // terminal -> its way to the spot, while on it (walk.js)
    this.aides = {};     // subagent -> [Latin, Arabic] name
    this.leaving = {};   // terminal -> { a, who, spot, at, wait, phase }: sent home, on the way up
    this.sure = null;    // { id, until }: "Go home" was chosen once
    this.key = "";
    this.crew = shared(CREW) ?? {}; // terminal -> { name, arabic, look }
    this.saved = this.crew;
    this.demoCrew = {};
    this.seen = {};      // terminal -> when it last had an agent (ms)
    this.known = {};     // "git:machine:folder" and the like -> { value, at }
    this.asking = new Set();
    this.counted = {};   // PR link -> when GitHub gave the number of comments we told last
    this.born = Date.now();
    if (checking()) return;
    // After an update the old copy still gets one command. It passes that on to the new copy and stops.
    const me = (this.me = globalThis.coffeeBar = {});
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (globalThis.coffeeBar !== me) return void run(`coffee-bar.${command}`);
        try { this.obey(command, cx); } catch (e) { console.error(e); }
      }
    });
    // The hook's files and the 3 s stage hold both need a clock. It redraws only when something changed.
    cx.timer.every(1000, (cx) => {
      this.badge();
      cx.spawn(() => this.setEfforts());
      if (window()?.visible === false) return;
      cx.spawn(async (cx) => { await this.read(); this.payroll(); this.chalk(); if (this.step(cx)) cx.notify(); });
      cx.spawn(async () => { await this.look(); }); // slow answers must not hold up the baristas
    });
  }

  /** Herdr keeps what mods share in a file, so nothing about the agents stays there once the café is gone. After an update the new copy is already here: what's shared is its own then. */
  close() {
    setBadge(null);
    if (this.me && globalThis.coffeeBar === this.me) for (const key of ["coffee-bar.board", "coffee-bar.threads", "coffee-bar.offers"]) setShared(key, {});
  }

  /** How many agents wait for you, on the Dock icon. Counts while the window is hidden too. */
  badge() {
    const n = layoutOptions().alerts === false ? 0 : waiting(agents()).length, text = n ? String(n) : null;
    if (text !== this.badged) setBadge(this.badged = text);
  }

  /** What the person set in ~/.config/coffee-bar/settings.json. */
  get own() { return this.known.settings?.value ?? {}; }

  // Someone on the way out is no longer on shift. If the program refuses to end, they are back after 5 s.
  list() { return (this.demo ? demoAgents(Date.now()) : agents()).filter((a) => !(Date.now() - this.leaving[a.address]?.at < 5000)); }

  /** Ends the agent's program and beams its barista up. `wait` lets several go one after the other. */
  leave(a, cx, wait = 0) {
    const at = whereabouts(this.walks[a.address], Date.now()), l = this.leaving[a.address] = { a, who: this.who(a), spot: at ? { x: at[0], y: at[1] } : this.spots[a.address], at: Date.now(), wait, phase: 0 };
    this.sure = null;
    if (!a.demo) run("terminal.kill", { terminal: a.address });
    this.beam(l, cx); cx.notify();
  }
  /** The way up takes two redraws; everything between them moves natively. */
  beam(l, cx) { [BYE.beam, BYE.off].forEach((ms, i) => cx.timer.after(l.wait + ms, (cx) => { l.phase = i + 1; cx.notify(); })); }
  /** Helpers who finished or were stopped are beamed up from where they are. */
  dismiss(stands, list, now, cx) {
    for (const [id, l] of Object.entries(this.leaving)) if (l.who?.kid && (stands[id] || !this.rising(l))) delete this.leaving[id];
    if (!cx || layoutOptions().animations === false) return;
    const here = new Set(list.flatMap((a) => this.helpers(a).map((h) => h.id))); // some only wait for a place to be drawn
    Object.keys(this.stands).filter((id) => !stands[id] && !here.has(id)).forEach((id, i) => {
      const at = whereabouts(this.walks[id], now) ?? [this.stands[id].x, this.stands[id].y];
      this.beam(this.leaving[id] = { a: { address: id }, who: { kid: true, look: this.stands[id].look }, spot: { x: at[0], y: at[1] }, at: now, wait: i * 160, phase: 0 }, cx);
    });
  }
  /** Still to be seen on the way up. Without a spot the café was never drawn. */
  rising(l) { return !!l.spot && !!l.who && Date.now() - l.at < l.wait + BYE.end; }

  async read() {
    if (this.demo) return;
    const next = {}, costs = {}, lines = {}, dir = `${home()}/.local/state/coffee-bar`;
    await Promise.all(agents().map(async (a) => {
      // Agents on other machines (vps/t7) have no file here: they get the plain states.
      if (!LOCAL.test(a.address)) return;
      try { const text = await readTextFile(`${dir}/${a.address}.json`); if (text) next[a.address] = JSON.parse(text); } catch { /* half-written or gone */ }
      try { const { says } = JSON.parse(await readTextFile(`${dir}/${a.address}.board.json`)); if (Array.isArray(says)) lines[a.address] = says.filter((x) => typeof x?.say === "string" && x.t > 0); } catch { /* wrote nothing yet */ }
      if (layoutOptions().cost === true) try { const { usd } = JSON.parse(await readTextFile(`${dir}/${a.address}.cost.json`)); if (usd >= 0) costs[a.address] = usd; } catch { /* none noted */ }
    }));
    this.acts = next; this.costs = costs; this.lines = lines;
    const seen = Object.fromEntries(agents().map((a) => [a.address, this.heard(a)]).filter(([, e]) => e)), was = shared("coffee-bar.efforts") ?? {};
    const picks = shared("coffee-bar.effort-picks") ?? {}, open = openPicks(picks, was, seen, Date.now());
    if (Object.keys(open).length < Object.keys(picks).length) setShared("coffee-bar.effort-picks", open);
    const efforts = Object.fromEntries(Object.entries(seen).map(([id, { level, ultra }]) => [id, { level, ultra }])); // for the picker
    if (JSON.stringify(efforts) !== JSON.stringify(was)) setShared("coffee-bar.efforts", efforts);
  }

  /** Types what was chosen in the picker, one agent's commands after the other. */
  async setEfforts() {
    const { ...asks } = shared("coffee-bar.effort-asks") ?? {}, mine = Object.entries(asks).filter(([id]) => !this.typing.has(id));
    if (!mine.length) return;
    for (const [id] of mine) { delete asks[id]; this.typing.add(id); }
    setShared("coffee-bar.effort-asks", asks);
    await Promise.all(mine.filter(([id, ask]) => Date.now() - ask.at < 15000 || !this.typing.delete(id)).map(async ([id, ask]) => { // an older one is from before a restart
      const error = await choose(id, ask, hc); this.typing.delete(id);
      if (!error) return;
      const { [id]: _, ...rest } = shared("coffee-bar.effort-picks") ?? {}; if (!shared("coffee-bar.effort-asks")?.[id]) setShared("coffee-bar.effort-picks", rest); // unless you chose again since
      notify({ title: "Effort not changed", body: error, level: "warning" });
    }));
  }

  /** Asks once, then again when the answer is `every` ms old. `fetcher` returns undefined to keep the old answer. */
  async ask(key, every, fetcher) {
    const old = this.known[key];
    if (this.asking.has(key) || (old && Date.now() - old.at < every)) return;
    this.asking.add(key);
    let value, why = "";
    try { value = await fetcher(); } catch (e) { why = e?.message ?? ""; } // not installed, offline, or the machine is away
    this.known[key] = { value: value === undefined ? old?.value : value, at: Date.now(), why };
    this.asking.delete(key);
  }

  async look() {
    if (this.demo) return;
    await this.ask("settings", EVERY.settings, async () => {
      const text = await readTextFile(`${home()}/.config/coffee-bar/settings.json`);
      try { const own = usable(JSON.parse(text ?? "{}")); this.typo = null; return own; } catch { /* said once, below */ }
      if (this.typo !== text) notify({ title: "Coffee Bar can't read your settings", body: "There's a typo in ~/.config/coffee-bar/settings.json, such as a missing comma. Changes in it count once that's fixed.", level: "warning" });
      this.typo = text;
    });
    if (this.stage()) await this.ask("hook", EVERY.hook, async () => (await readTextFile(`${home()}/${HOOK}`)) !== null);
    const asked = agents().filter((a) => a.status === "blocked").map((a) => this.ask(`q:${a.address}:${a.since}`, EVERY.question, async () => { const r = await hc(["read", a.address]); return r.code === 0 ? parse(r.stdout) : undefined; }));
    const windows = window()?.platform === "windows" ? null : this.windows();
    const logs = window()?.platform === "windows" ? [] : agents().flatMap((a) => Object.entries(this.act(a)?.helpers ?? {})).filter(([, h]) => !h.end && h.log && Date.now() - h.t < 900e3);
    const cut = logs.length ? this.ask("cut", EVERY.cut, async () => {
      const r = await exec("sh", ["-c", 'for f; do [ -e "$f" ] || for g in "${f%/*}"/workflows/*/"${f##*/}"; do f=$g; done; tail -n 1 -- "$f" 2>/dev/null | head -c 20000 | tr -d "\\n"; echo; done', "sh", ...logs.map(([, h]) => h.log)], { timeout: 5000 });
      return r.code === 0 ? Object.fromEntries(r.stdout.split("\n").slice(0, logs.length).flatMap((line, i) => (cutOff(line) ? [[logs[i][0], true]] : []))) : undefined;
    }) : null;
    const count = this.ask("prs", EVERY.prs, async () => {
      const less = (this.own.pullRequests?.hide ?? []).filter((h) => /^[\w.-]+(\/[\w.-]+)?$/.test(h)).map((h) => ` -${h.includes("/") ? "repo" : "org"}:${h}`).join("");
      return JSON.parse(await gh(exec, ["api", "graphql", "-f", "query=query($q:String!){search(query:$q,type:ISSUE,first:1){issueCount}}", "-f", `q=is:pr is:open archived:false review-requested:@me${less}`])).data.search.issueCount;
    });
    // A finished PR is asked about rarely, and only for its state.
    const linked = [...new Set(agents().flatMap((a) => this.links(a)))], state = (url) => this.known["pr:" + url]?.value, live = linked.filter((url) => state(url) && !finished(state(url))), deploys = live.map((url) => this.ask("deploy:" + url, EVERY.deploy, async () => {
      const r = await exec("gh", ["api", "graphql", "-f", DEPLOYS, "-f", `url=${url}`], { timeout: 20000 });
      return r.code === 0 ? deployed(r.stdout) : undefined;
    }));
    const me = linked.length ? this.ask("me", 864e5, async () => { const r = await exec("gh", ["api", "user", "-q", ".login"], { timeout: 20000 }); return r.code === 0 ? r.stdout.trim() : undefined; }) : null;
    const prs = linked.map((url) => this.ask("pr:" + url, finished(state(url)) ? EVERY.past : EVERY.pr, async () => {
      const said = await gh(exec, ["pr", "view", url, "--json", PR_FIELDS]);
      await me; return prFacts(JSON.parse(said), this.known.me?.value);
    }));
    const talks = live.map((url) => this.ask("open:" + url, EVERY.open, async () => { const r = await exec("gh", ["api", "graphql", "-f", OPEN, "-f", `url=${url}`], { timeout: 20000 }); return r.code === 0 ? unresolved(r.stdout) : undefined; }));
    Promise.all(talks).then(() => this.tell());
    const links = new Map(agents().map((a) => this.facts(a).task).filter((x) => ["asana", "github"].includes(x?.kind)).map((x) => [x.url, x]));
    const tasks = [...links.values()].map((x) => this.ask("task:" + x.url, EVERY.task, () => (x.kind === "asana" ? this.asana(x.id) : this.issue(x.url))));
    await Promise.all([...asked, ...this.levels(), windows, cut, count, ...deploys, ...prs, ...tasks, ...agents().map(async (a) => {
      const { cwd, on, key } = this.where(a);
      if (!cwd) return;
      const sh = (cmd, args, timeout) => exec(cmd, args, { cwd, on, timeout });
      await this.ask("repo:" + key, EVERY.repo, async () => { const r = await sh("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], 5000); return r.stdout.trim() ? repoName(r.stdout) : ""; });
      if (!this.known["repo:" + key]?.value) return;
      await this.ask("origin:" + key, EVERY.repo, async () => repoOf(remoteOf((await sh("git", ["remote", "-v"], 5000)).stdout)));
      await this.ask("main:" + key, EVERY.repo, async () => { const r = await sh("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], 5000); return r.code === 0 ? r.stdout.trim().replace(/^origin\//, "") : ""; });
      await this.ask("git:" + key, EVERY.git, async () => { const r = await sh("git", ["--no-optional-locks", "status", "--porcelain=v2", "--branch"], 10000); return r.code === 0 ? gitFacts(r.stdout) : undefined; });
    })]);
    this.offer();
  }

  /** Where an agent's repo is online, "" when it's only on this computer (a pull request needs that), and its main branch. */
  source(a) { const { key } = this.where(a); return { repo: this.known["origin:" + key]?.value ?? "", main: this.known["main:" + key]?.value ?? "" }; }

  /** Shares, for each agent with work a pull request could be opened for, the request to send it. coffee-bar-work shows it. */
  offer() {
    const all = Object.fromEntries(agents().flatMap((a) => {
      const facts = this.facts(a), { git, task } = facts, { repo, main } = this.source(a); if (!repo || !wantsPr(git, this.pulled(a), repo, main)) return [];
      const text = request("pr", { tracker: this.tracker, task }, this.own.ask) + besides(facts, repo);
      return [[a.address, { text, repo: repo.split("/").pop() || this.label(a).repo, branch: git.branch, dirty: git.dirty, ahead: git.ahead }]];
    }));
    if (JSON.stringify(all) !== JSON.stringify(shared("coffee-bar.offers") ?? {})) setShared("coffee-bar.offers", all);
  }

  /** Shares each agent's PRs and their unresolved comments with coffee-bar-work. That one changes a number itself on resolving, so only a newer answer from GitHub replaces it. */
  tell() {
    const was = shared("coffee-bar.threads") ?? {}, told = Object.fromEntries(Object.values(was).flatMap((x) => x.list ?? []).map((x) => [x.url, x.open]));
    const count = (p) => { const k = this.known["open:" + p.link]; return finished(p) || k?.value === undefined ? 0 : this.counted[p.link] === k.at ? told[p.link] ?? k.value : k.value; };
    const all = Object.fromEntries(agents().map((a) => [a.address, { ...sortPrs(this.pulled(a), this.act(a)?.pr), shut: this.shut(a) }]).filter(([, x]) => x.pr || x.shut.length).map(([id, { pr, prs, past, shut }]) => [id, { main: pr?.link ?? shut.at(-1).link, list: [...prs, ...shut, ...past.reverse()].map((p) => ({ url: p.link, repo: p.repo, number: p.number, title: p.title ?? "", done: finished(p) ? p.state.toLowerCase() : "", open: count(p) })) }]));
    for (const { list } of Object.values(all)) for (const { url } of list) this.counted[url] = this.known["open:" + url]?.at;
    if (JSON.stringify(all) !== JSON.stringify(was)) setShared("coffee-bar.threads", all);
  }

  /** Which agents on this computer have a browser open. */
  async windows() {
    const here = agents().map((a) => a.address).filter((id) => !id.includes("/"));
    await Promise.all(here.map((id) => this.ask("pid:" + id, 864e5, async () => { const r = await hc(["get", id, "--json"]); return r.code === 0 ? JSON.parse(r.stdout).pid : undefined; })));
    await this.ask("browsers", EVERY.ps, async () => { const r = await exec("ps", ["-axo", "pid=,ppid=,command="], { timeout: 5000 }); return r.code === 0 ? browsers(r.stdout, Object.fromEntries(here.map((id) => [id, this.known["pid:" + id]?.value]))) : undefined; });
    if (window()?.platform !== "macos") return;
    const apps = new Set(agents().map((a) => this.browser(a)?.app).filter(Boolean));
    await Promise.all([...apps].map((app) => this.ask("icon:" + app, 864e5, async () => {
      const file = `coffee-bar/browsers/${app.split("/").pop().replace(/[^\w.-]+/g, "-")}.png`, r = await exec("osascript", ["-l", "JavaScript", "-e", ICON, app, `${appHome()}/${file}`], { timeout: 10000 });
      return r.stdout.trim() === "true" ? file : undefined;
    })));
  }

  /** The browser an agent works in: one its programs opened, or yours through Claude in Chrome. */
  browser(a) {
    if (a.demo) return a.act?.browser ?? null;
    if (a.address.includes("/")) return null;
    const act = this.act(a);
    return this.known.browsers?.value?.[a.address] ?? (Date.now() - (act?.tools?.chrome ?? 0) < 300e3 ? { app: "/Applications/Google Chrome.app", name: "Google Chrome", ...this.known.browsers?.value?.[""], yours: true } : null);
  }
  reachable(b) { return !!b && !b.hidden && window()?.platform === "macos"; }
  /** Brings that browser's window to the front. */
  front(a, cx) {
    const b = this.browser(a);
    if (a.demo || !this.reachable(b)) return;
    (b.pid ? exec("osascript", ["-l", "JavaScript", "-e", FRONT, String(b.pid)], { timeout: 8000 }) : exec("open", ["-a", b.app])).then((r) => {
      if (r.code === 0 && !/gone|false/.test(r.stdout)) return;
      delete this.known.browsers; cx?.notify();
      notify({ title: `${b.name} isn't open any more`, body: `${this.name(a)} may have closed it.` });
    }).catch(() => {});
  }

  /** The icon of the browser an agent works in. Pressing it shows the window. */
  window(a, size, t) {
    const b = this.browser(a);
    if (!b) return null;
    const file = this.known["icon:" + b.app]?.value, can = this.reachable(b) && !a.demo;
    return div().id(`w${size}-${a.address}`).flex_none().p(2).rounded(5).tooltip(b.hidden ? "A browser without a window" : `Show ${b.name}`)
      .when(can, (el) => el.cursor_pointer().hover((x) => x.bg(t.raised)).active((x) => x.opacity(0.6)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.front(a, cx); }))
      .child(file ? image(file).size(size) : svg("mods/coffee-bar/tools/browser.svg").size(size - 2).text_color(b.hidden ? t.muted : t.foreground));
  }
  tools(a) { return a.status === "idle" ? [] : using(this.act(a), Date.now(), !!this.browser(a) && !this.browser(a).yours); }

  /** Reads one task, if the person has put a token in ~/.config/coffee-bar/asana-token. */
  async asana(id) {
    const token = (await readTextFile(`${home()}/.config/coffee-bar/asana-token`))?.trim();
    if (!token) return null;
    const r = await fetch(`https://app.asana.com/api/1.0/tasks/${id}?opt_fields=completed,due_on`, { headers: { Authorization: `Bearer ${token}` } });
    return r.ok ? (await r.json()).data : undefined;
  }

  async issue(url) { const r = await exec("gh", ["issue", "view", url, "--json", "state"], { timeout: 20000 }); return r.code === 0 ? JSON.parse(r.stdout) : undefined; }

  /** Which tracker the person uses, from Settings > Look, or null. */
  get tracker() { const t = layoutOptions().tracker; return t in TRACKERS ? t : null; }

  where(a) {
    const cwd = panes().find((p) => p.pane === a.pane)?.cwd ?? null, on = a.address.includes("/") ? a.address.slice(0, a.address.lastIndexOf("/")) : null;
    return { cwd, on, key: `${on ?? ""}:${cwd}` };
  }

  /** Dollars this session has used, or null when unknown or not wanted. */
  spent(a) { return layoutOptions().cost !== true ? null : (a.demo ? a.facts?.cost : this.costs[a.address]) ?? null; }

  facts(a) {
    const cost = this.spent(a), costWarn = Number(this.own.costWarn) || 0;
    if (a.demo) return { ...a.facts, ...sortPrs(a.facts.prs ?? []), cost, costWarn };
    const { key } = this.where(a), get = (k) => this.known[k]?.value ?? null, git = get("git:" + key), act = this.act(a), told = shared("coffee-bar.threads")?.[a.address]?.list ?? [];
    const { pr, prs, past } = sortPrs(this.pulled(a).map((p) => ({ ...p, open: finished(p) ? 0 : told.find((x) => x.url === p.link)?.open ?? 0 })), act?.pr);
    const link = act?.task || act?.asana ? findTask(act.task ?? `https://app.asana.com/0/0/${act.asana}`) : [pr, ...prs, ...past].reduce((hit, p) => hit ?? findTask(p?.body, this.tracker), null);
    const task = link && { ...link, name: TRACKERS[link.kind].name, says: taskSays(link, get("task:" + link.url)) };
    const previews = prs.filter((p) => !finished(p)).map((p) => ({ repo: p.repo, branch: p.branch, url: previewUrl(this.own.previews, repoOf(p.url), p.branch) ?? get("deploy:" + p.link) })).filter((p) => p.url);
    return { git, pr, prs, past, shut: this.shut(a), task, context: act?.ctx, previews, cost, costWarn };
  }

  /** The links of the PRs a session worked on. A hook from before there could be several knows only the last. */
  links(a) { const act = this.act(a); return act?.prs ?? [act?.pr].filter(Boolean); }
  /** The same with what GitHub says about them, as far as it has answered. */
  pulled(a) { return this.links(a).map((link) => ({ ...this.known["pr:" + link]?.value, link })); }

  /** The ones GitHub was asked about and told nothing of: `gh` is missing or not signed in, or that account has no access. */
  shut(a) { return this.links(a).filter((link) => this.known["pr:" + link] && !this.known["pr:" + link].value).map((link) => unread(link, this.known["pr:" + link].why)); }

  /** "session name" and "repo", or the folder outside a repo. */
  label(a) {
    if (a.demo) return { session: a.title, repo: a.space_name };
    const w = this.where(a);
    return { session: a.pane_name || task(a.title) || a.program?.name || "Agent", repo: this.known["repo:" + w.key]?.value || folderName(w.cwd, w.on ? null : home()) };
  }

  /** The folder a session is in, from your home folder on. */
  folder(a) { const { cwd, on } = this.where(a), h = home(); return !cwd ? "" : !on && (cwd === h || cwd.startsWith(h + "/")) ? "~" + cwd.slice(h.length) : cwd; }

  /** What an agent wrote on the Chalkboard, the newest last. */
  written(a) { return a.demo ? (a.say ? [{ say: a.say, t: a.wrote }] : []) : this.lines[a.address] ?? []; }
  /** Its line, unless it's too old to go by. */
  line(a) { const l = this.written(a).at(-1); return l && Date.now() - l.t < 2 * 3600e3 ? l.say : null; }

  /** Shares everything the Chalkboard shows about each agent. coffee-bar-work draws it, and coffee-bar-board.py tells the agents their PRs. */
  chalk() {
    const all = Object.fromEntries(this.list().filter((a) => this.who(a) && this.shown[a.address]).map((a) => {
      const { git, prs = [], past = [], shut = [], task } = this.facts(a), { session, repo } = this.label(a), { say, color, what } = this.says(a), act = this.act(a);
      return [a.address, { name: this.name(a), look: this.who(a).look, folder: a.demo ? `~/${repo}` : this.folder(a), repo, branch: git?.branch ?? "", title: session, says: this.written(a), status: a.status, now: { say, color, what }, track: (track(a.status, act?.phase) ?? []).map(({ say, state }) => ({ say, state })), steps: act?.steps ?? null,
        prs: [...prs, ...past].map((p) => { const [says, color] = prSays(p); return { called: called(p), title: p.title ?? "", url: p.url, says, color, open: p.open ?? 0 }; }).concat(shut.map((p) => ({ called: called(p), title: p.why, url: p.url, says: "no details", color: ACT.idle.color, open: 0 }))), task: task ? { name: task.name, says: task.says[0], color: task.says[1], url: task.url } : null, dirty: git?.dirty ?? 0, ahead: git?.ahead ?? 0, crew: this.helpers(a).map((h) => h.what || "Subagent"), demo: !!a.demo }];
    }));
    if (JSON.stringify(all) !== JSON.stringify(shared("coffee-bar.board"))) setShared("coffee-bar.board", all);
  }

  /** Lets go of the names of closed agents and saves the list. */
  payroll() {
    if (this.demo) return;
    const now = Date.now(), all = terminals(), live = new Set(all.filter((x) => !x.state || x.state === "live").map((x) => x.address));
    for (const a of agents()) this.seen[a.address] = now;
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? ""));
    this.crew = release(this.crew, (id) => {
      const machine = id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : "";
      if (!all.length || !ready.has(machine) || now - this.born < 15e3) return false; // still loading, or away: keep
      return !live.has(id) || now - (this.seen[id] ?? this.born) > GONE;
    });
    if (this.crew !== this.saved) { this.saved = this.crew; setShared(CREW, this.crew); }
  }

  /** The question a blocked agent has on its screen. */
  /** What it asks, as parse() in screen.js reads it, or null. */
  asked(a) {
    if (a.status !== "blocked") return null;
    if (a.demo) { const about = a.act?.question; return about ? { about, lines: [about], options: (a.act.choices ?? []).map((label, i) => ({ key: String(i + 1), label, more: "" })), id: about, oneKey: true } : null; }
    return this.known[`q:${a.address}:${a.since}`]?.value ?? null;
  }
  question(a) { return this.asked(a)?.about ?? ""; }

  /** Gives an agent its answer from the ticket: only if it still asks exactly what stood there. Otherwise nothing is sent. */
  pick(a, q, option, cx) {
    const id = a.address, last = this.picks[id]; if (a.demo || last?.busy || (last?.sent && Date.now() - last.sent < 2000)) return;
    const mark = this.picks[id] = { q: q.id, key: option.key, busy: true }; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", id]); if (r.code !== 0) throw new Error(r.stderr);
        const now = parse(r.stdout), live = agents().find((x) => x.address === id), key = live?.status === "blocked" ? press(q, option, now) : null;
        if (live) this.known[`q:${id}:${live.since}`] = { value: now, at: Date.now() };
        if (!key) { mark.q = now.id; mark.error = live?.status === "blocked" ? "Its question has changed. Have another look." : ""; }
        else if ((await hc(["keys", id, key])).code === 0) mark.sent = Date.now(); else mark.error = "Couldn't send that. Try Reply.";
      } catch { mark.error = "Couldn't reach it. Try Reply."; }
      mark.busy = false; cx.notify();
    });
  }

  /** Off-duty agents that could be closed. */
  home() {
    return this.list().flatMap((a) => {
      const { git } = this.facts(a), why = homeward(a, this.pulled(a), Date.now(), this.own.tidyAfterHours);
      return why ? [{ id: a.address, name: this.name(a), label: Object.values(this.label(a)).filter(Boolean).join(" - "), why, note: git?.dirty ? `${git.dirty} uncommitted` : git?.ahead ? `${git.ahead} to push` : "" }] : [];
    });
  }

  who(a) { return (a.demo ? this.demoCrew : this.crew)[a.address]; }
  name(a) { const c = this.who(a); return layoutOptions().names === "arabic" ? c.arabic : c.name; }

  act(a) {
    const act = a.demo ? a.act : this.acts[a.address];
    // A file left by an earlier program in the same terminal must not colour a different agent.
    return act && (a.demo || !a.app || /claude/i.test(a.app)) ? act : null;
  }

  /** Whether Claude Code works here without any stages, as nothing tells them. With `hook` false that's because the hook isn't there. */
  stage() { const all = this.demo ? [] : agents().filter((a) => LOCAL.test(a.address) && /claude/i.test(a.app ?? "")); return all.length > 0 && !all.some((a) => this.acts[a.address]); }

  /** An agent's subagents at work, oldest first. They may go on after its own turn ends. */
  helpers(a) {
    return Object.entries(this.act(a)?.helpers ?? {}).map(([id, h]) => ({ id, ...h })).filter((h) => !h.end && !this.known.cut?.value?.[h.id] && Date.now() - h.t < 900e3).slice(-8);
  }
  /** The ones drawn beside it, up to three. */
  beside(a) { return this.helpers(a).slice(0, 3); }
  aide(h) { return this.aides[h.id]?.[layoutOptions().names === "arabic" ? 1 : 0] ?? ""; }
  /** Shows a subagent's session where its agent's terminal is. */
  peek(a, h) { if (a.demo) return; setShared("coffee-bar.peek", { terminal: a.address, id: h.id, name: this.aide(h), log: h.log }); run("agent.focus", { terminal: a.address }); run("coffee-bar-work.to-helper"); }

  /** Its subagents on the ticket, a row each. */
  crewed(a, t, now) {
    const all = this.helpers(a); if (!all.length) return null;
    return v_flex().w_full().pt(2).gap(1).children(all.map((h) => h_flex().id(`h-${h.id}`).w_full().h(24).px(6).ml(-6).gap(8).items_center().rounded(5).text_size(12).cursor_pointer().tooltip(h.at ? `${STATIONS[h.at - 1].say}. Click to see its session` : "Click to see its session").hover((x) => x.bg(t.raised))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.peek(a, h); })
      .child(this.trainee(this.who(a).look, 1.1).flex_none()).child(div().flex_none().text_color(t.foreground).child(this.aide(h)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(h.what || "Subagent")).child(div().flex_none().text_size(11).text_color(ACT.brew.color).child(ago(now - h.from)))));
  }

  /** Works out poses and places; true when the picture changed. */
  step(cx) {
    const now = Date.now(), list = this.list(), shown = {}, ids = list.map((a) => a.address);
    if (this.demo) this.demoCrew = hire(this.demoCrew, ids); else this.crew = hire(this.crew, ids);
    for (const a of list) shown[a.address] = settle(this.shown[a.address], wanted(a.status, this.act(a), now, a.since), now);
    const places = Object.fromEntries(list.map((a) => [a.address, settle(this.places[a.address], stationOf(a.status, this.act(a)), now)]));
    const homes = seat(list.map((a) => ({ id: a.address, zone: zoneOf(places[a.address].pose) })), this.homes, (first, taken) => overflow(first, [...taken, ...Object.values(this.stands).map((p) => [p.x, p.y])]));
    const walks = {}, still = layoutOptions().animations === false;
    // Whoever wrote a line goes to the Chalkboard, and back once it's written. Without animations nobody does.
    const board = still ? null : turns(this.board, Object.fromEntries(list.map((a) => [a.address, this.written(a).at(-1)?.t ?? 0])), now), spots = board?.who ? { ...homes, [board.who]: { zone: "chalk", x: CHALK.by[0], y: CHALK.by[1] } } : homes;
    for (const [id, w] of Object.entries(this.walks)) if (!still && (this.stands[id] || (spots[id]?.x === this.spots[id]?.x && spots[id]?.y === this.spots[id]?.y)) && whereabouts(w, now)) walks[id] = w; // those who just go on
    const others = (id) => Object.entries(walks).filter(([o]) => o !== id).map(([, w]) => w);
    for (const a of list) {
      const id = a.address, old = this.spots[id], s = spots[id], here = whereabouts(this.walks[id], now);
      if (still || !old) continue; // new here, or no animations: simply there
      // Whoever changes their mind halfway turns around where they are.
      if (old.x !== s.x || old.y !== s.y) walks[id] = depart(here ?? [old.x, old.y], [s.x, s.y], [...ids.filter((o) => o !== id).flatMap((o) => [spots[o], this.spots[o] ?? spots[o]]).map((p) => [p.x, p.y]), ...Object.values(this.stands).map((p) => [p.x, p.y])], others(id), now);
    }
    if (board?.who && !board.until) board.until = (walks[board.who]?.legs.at(-1)?.end ?? now) + WRITE;
    // Helpers go on their own feet, and stay while their barista is at the board: to the station of what they do themselves, or after their barista, one behind the other.
    const stands = {}, duty = {}, posts = [...ids.map((o) => [homes[o].x, homes[o].y]), CHALK.by], taken = [...posts], teams = [], doors = [], put = (id, p) => { stands[id] = p; taken.push([p.x, p.y]); };
    for (const a of list) {
      const s = homes[a.address], here = zoneOf(places[a.address].pose), by = `${s.x},${s.y}`, look = this.who(a).look;
      for (const h of this.beside(a)) {
        const { at } = duty[h.id] = post(this.duty[h.id], h.at, now), zone = at ? STATIONS[at - 1].key : here, old = this.stands[h.id];
        if (old && (at ? old.zone === zone : old.by === by)) { put(h.id, old); continue; } // already there
        let team = teams.find((t) => t.by === by && t.zone === zone); if (!team) teams.push(team = { zone, by, look, heel: zone === here, near: zone === here ? [s.x, s.y] : SPOTS[zone][0], home: [s.x, s.y], going: [] });
        team.going.push({ id: h.id, fresh: !old && now - h.from < 10e3, from: whereabouts(this.walks[h.id], now) ?? (old && [old.x, old.y]) });
      }
    }
    for (const { zone, by, look, heel, near, home, going } of teams) {
      // Beside the places of the baristas, never on one. The nearest goes to the nearest place, and first, so they don't cross.
      const kept = Object.values(SPOTS).flat().filter(([x, y]) => !heel || x !== near[0] || y !== near[1]), room = [];
      for (const _ of going) room.push(standBy(near, [...taken, ...room], kept));
      const far = (g, p) => (g.from ? Math.hypot(g.from[0] - p[0], g.from[1] - p[1]) : 99);
      for (let n = 1; going.length; n++) {
        const [g, p] = going.flatMap((g) => room.map((p) => [g, p])).reduce((m, x) => (far(...x) < far(...m) ? x : m)); going.splice(going.indexOf(g), 1); room.splice(room.indexOf(p), 1);
        const from = g.from ?? (g.fresh && !heel ? standBy(home, [...taken, ...doors]) : null); if (from && !g.from) doors.push(from); // sent off by its barista just now
        delete walks[g.id]; if (from && !still) walks[g.id] = depart(from, p, taken, others(g.id), now, HEEL * (heel ? n : n - 1));
        put(g.id, { x: p[0], y: p[1], zone, by, look });
      }
    }
    for (const id of Object.keys(walks)) if (!spots[id] && !stands[id]) delete walks[id];
    this.dismiss(stands, list, now, cx);
    this.shown = shown; this.places = places; this.spots = spots; this.homes = homes; this.board = board; this.stands = stands; this.duty = duty; this.walks = walks;
    this.deliver(list, now, cx);
    this.aides = assist(this.aides, list.flatMap((a) => this.helpers(a).map((h) => h.id)), list.map((a) => this.who(a).name));
    const busy = list.some((a) => a.status !== "idle");
    const key = JSON.stringify([list.map((a) => [a.address, a.status, a.focused, this.label(a), this.line(a), this.written(a).length, this.says(a), ago(now - (a.since ?? now)).replace(/\d+s$/, "s"), this.helpers(a).map((h) => [h.id, h.what, h.at]), this.act(a)?.steps, this.act(a)?.phase, this.effortOf(a), chips(this.facts(a)), this.facts(a).git?.branch, this.where(a).cwd, this.missing(a), this.tools(a), this.browser(a), this.known["icon:" + this.browser(a)?.app]?.value, a.status === "blocked" && [this.question(a), this.asked(a)?.id, handy(this.asked(a))]]), this.known.prs?.value, this.stage() && this.known.hook?.value, spots, Object.values(stands), Object.keys(walks), this.sure?.until > now, Object.values(this.leaving).map((l) => [this.rising(l), now - l.at < 5000]), busy && Math.floor(now / 15e3)]);
    const changed = key !== this.key; this.key = key;
    return changed;
  }

  /** Sends an envelope off for each message between two who are here. Phases: 0 with the sender, 1 up, 2 down, 3 arrived, 4 gone. */
  deliver(list, now, cx) {
    const old = new Set(this.mail?.out), still = layoutOptions().animations === false; this.mail = carry(this.mail, list.map((a) => ({ id: a.address, session: a.demo ? a.address : this.act(a)?.session, notes: a.demo ? a.notes : this.act(a)?.notes })), now);
    const chest = (id) => { const { x, y } = this.stand(id), p = project(x, y); return [p[0], p[1] - 17 * TALL]; };
    for (const l of this.mail.out) { if (old.has(l)) continue;
      l.a = chest(l.from); l.b = chest(l.to); if (still) l.phase = 3;
      const steps = [[60, 1], [60 + FLY / 2, 2], [60 + FLY, 3], [60 + FLY + REST, 4]].filter(([, p]) => p > l.phase);
      for (const [ms, p] of steps) cx.timer.after(l.at - now + ms, (cx) => { l.phase = p; if (p === 2 && this.spots[l.to]) l.b = chest(l.to); cx.notify(); });
    }
  }
  /** An envelope in the air, in an arc. */
  letter({ key, a, b, phase }, s) {
    const top = Math.max(16, Math.min(a[1], b[1]) - 24), [x, y] = [a, [(a[0] + b[0]) / 2, top], b][phase], w = 12 * s, h = 9 * s, duration = FLY / 2;
    return div().id(`l-${key}`).absolute().left(x * s - w / 2).top(y * s - h / 2).w(w).h(h).transition("left", { duration, easing: "linear" }).transition("top", { duration, easing: phase === 2 ? "ease-in" : "ease-out" }).child(image(`${ART}letter.svg`).w(w).h(h));
  }

  /** What an agent is doing: a word, its color, and what it's doing it to. */
  says(a) {
    const pose = this.shown[a.address].pose, act = this.act(a), b = act?.bench, { say, color } = ACT[pose];
    if (a.status !== "working") return { pose, say, color, what: a.status === "blocked" ? this.question(a) : "" };
    if (!act) return { pose, say: "Working", color, what: "" };
    let what = pose === "order" || pose === "knock" ? "" : act.what ?? "";
    if (pose === "cup" && act.verdict) what = { approved: "approved it", changes: "asked for changes", comment: "left notes" }[act.verdict];
    if ((pose === "dial" || pose === "pull") && b) what = b.runs > 1 ? `${duration(b.first)} → ${duration(b.last)}${b.verdict === "worse" ? `, best ${duration(b.best)}` : ""}` : `${duration(b.first)} to beat`;
    return { pose, say, color, what };
  }

  go(a) { if (a.demo) return; run("agent.focus", { terminal: a.address }); run("coffee-bar-work.terminal"); }

  // ---------- the room ----------
  /** Where somebody is drawn: their spot, or the end of the leg they are walking, reached in `ms` at an even pace. */
  stand(id) {
    const now = Date.now(), leg = legOf(this.walks[id], now), spot = this.spots[id] ?? this.stands[id];
    if (!leg) return { x: spot.x, y: spot.y, ms: 0 };
    if (now < leg.start) return { x: leg.from[0], y: leg.from[1], ms: 0 }; // about to go
    const [x, y] = leg.to, here = whereabouts(this.walks[id], now), mid = [(here[0] + x) / 2, (here[1] + y) / 2];
    return { x, y, mid, ms: Math.max(1, Math.round(leg.end - now)), away: x - leg.from[0] + y - leg.from[1] < -0.05 };
  }
  /** Moves an element along with somebody. Set again only at a corner, so a redraw halfway doesn't change the pace. */
  slide(el, id) {
    const now = Date.now(), leg = legOf(this.walks[id], now), duration = leg && now >= leg.start ? Math.max(1, Math.round(leg.end - leg.start)) : 1;
    return el.transition("left", { duration, easing: "linear" }).transition("top", { duration, easing: "linear" });
  }
  resized(s) {
    if (this.scale && this.scale !== s) for (const id of Object.keys(this.walks)) this.walks[id] = pause(this.walks[id], Date.now());
    this.scale = s;
  }
  /** Redraws when the next one of them gets to a corner. */
  pace(cx) {
    const now = Date.now(), ends = Object.values(this.walks).map((w) => legOf(w, now)).filter(Boolean).map((l) => (now < l.start ? l.start : l.end)), next = Math.min(...ends);
    if (!ends.length || (this.turn > now && this.turn <= next)) return;
    this.turn = next; cx.timer.after(Math.max(1, Math.ceil(next - now)), (cx) => { if (this.turn === next) this.turn = 0; cx.notify(); });
  }

  pose(a) { const id = a.address, at = this.stand(id); return at.ms ? (at.away ? "away" : "walk") : this.spots[id]?.zone === "chalk" && !legOf(this.walks[id], Date.now()) ? "chalk" : stance(this.shown[id].pose, this.places[id].pose); }

  /** The hat that tells how hard they think, on fire while Ultra is on. Null on a break or when nothing is known. */
  hat(a, k) {
    const e = this.effortOf(a), low = this.pose(a) === "fail" ? 0.7 : 0; // the head hangs a little
    return !(e?.level || e?.ultra) || a.status === "idle" ? null : div().absolute().left(0).top((HEAD - 22 + low) * k).child(hat(`e-${a.address}`, e, 24 * k, layoutOptions().animations === false));
  }

  sprite(a, k) {
    const id = a.address, at = this.stand(id), pose = this.pose(a), off = OFF.includes(pose);
    const fun = pose === "idle" ? hobbyOf(this.who(a).hobby) : null, sheet = fun ? HOBBIES.length : POSES.length; // on a break: their hobby, from its own sheet
    const look = this.who(a).look, col = (fun ? HOBBIES.indexOf(fun) : POSES.indexOf(pose)) * 2, w = CELL.w * k, h = CELL.h * k, still = layoutOptions().animations === false;
    const period = fun ? fun.ms : at.ms ? STRIDE : off ? 3600 : pose === "done" ? 1300 : 560;
    const frame = (f) => div().id(`f${f}-${id}`).absolute().left(0).top(0).w(w).h(h).overflow_hidden()
      .child(image(`${ART}${fun ? "hobby" : "barista"}-${look}.svg`).absolute().left(-(col + f) * w).top(0).w(w * sheet * 2).h(h));
    const hat = [this.hat(a, k)].filter(Boolean);
    if (still) return div().absolute().left(0).top(0).w(w).h(h).child(frame(0)).children(hat);
    // Far past 0 and 1, so the swap between the two frames is a cut and not a fade.
    const swap = (el, up) => el.loop("opacity", { from: up ? -8 : 9, to: up ? 9 : -8, period, easing: "linear" });
    const body = div().id(`s-${id}`).absolute().left(0).top(0).w(w).h(h).child(swap(frame(0), false)).child(swap(frame(1), true)).children(hat);
    return at.ms ? body.loop("top", { from: 0, to: -0.6 * k, period: STRIDE / 2 }) : body; // up and down once a step; feet stay on the floor otherwise
  }

  /** What somebody idle is doing, or "" while they work, walk or sleep. */
  hobby(a) { return this.shown[a.address].pose === "idle" && !this.stand(a.address).ms && this.pose(a) !== "chalk" ? hobbyOf(this.who(a).hobby)?.say ?? "" : ""; }

  /** Reads off each Claude Code prompt what the hook can't tell in time: a level just changed, and whether Ultra is on. */
  levels() {
    const keys = agents().filter((a) => LOCAL.test(a.address) && /claude/i.test(a.app ?? "")).map((a) => `effort:${a.address}`);
    for (const key of Object.keys(this.known)) if (key.startsWith("effort:") && !keys.includes(key)) delete this.known[key]; // the next session there may think differently
    return keys.map((key) => this.ask(key, EVERY.effort, async () => { const r = await hc(["read", key.slice(7)]); return r.code === 0 ? glimpse(this.known[key]?.value, effortOn(r.stdout), Date.now()) : undefined; }));
  }

  /** What Claude Code told of its effort, or null. */
  heard(a) { return told(this.act(a), this.known[`effort:${a.address}`]?.value); }

  barista(a, s) {
    const id = a.address, spot = this.stand(id), [x, y] = project(spot.x, spot.y), k = s * TALL, w = CELL.w * k, h = CELL.h * k;
    const act = this.act(a), pose = this.shown[id].pose, still = layoutOptions().animations === false;
    const sign = act?.mode === "review" && ["approved", "changes"].includes(act.verdict) ? act.verdict : act?.commitT && Date.now() - act.commitT < 20000 ? "commit" : null;
    const note = this.mail?.out.findLast((l) => l.to === id && l.phase === 3), from = note && this.list().find((o) => o.address === note.from);
    return this.slide(div().id(`b-${id}`), id).absolute().left(x * s - w / 2).top(y * s - h + 2 * k).w(w).h(h).cursor_pointer()
      .tooltip(`${this.name(a)}: ${[...Object.values(this.label(a)), this.hobby(a), from && `a note from ${this.name(from)}`].filter(Boolean).join(" - ")}`).on_click(() => this.go(a))
      .child(image(`${ART}shadow.svg`).absolute().left(w / 2 - 8 * k).top(h - 4.6 * k).w(16 * k).h(6 * k))
      .child(this.sprite(a, k))
      .when(pose === "rest" && this.pose(a) === "rest", (el) => el.child(div().id(`z-${id}`).absolute().left(w * 0.68).top(h * 0.06).text_size(5.5 * s).font_semibold().text_color("#aeb6d8").whitespace_nowrap().frames(still ? ["z z"] : ["z", "z z", "z z z", ""], 900)))
      .when(!!sign, (el) => el.child(image(`${ART}${sign}.svg`).absolute().left(w - 5 * k).top(6 * k).w(9 * k).h(11 * k)))
      .when(!!note, (el) => el.child(image(`${ART}letter.svg`).absolute().left(-2 * k).top(13 * k).w(10.5 * k).h(7.9 * k)));
  }

  /** A subagent in its barista's apron. Frame 0 stands, 1 and 2 walk towards you, 3 and 4 away. */
  trainee(look, k, f = 0) { return div().relative().w(10 * k).h(15 * k).overflow_hidden().child(image(`${ART}trainee-${look}.svg`).absolute().left(-f * 10 * k).top(0).w(50 * k).h(15 * k)); }

  /** A subagent, on its own feet. */
  helper(a, h, s) {
    const spot = this.stand(h.id), [x, y] = project(spot.x, spot.y), k = s * TALL, still = layoutOptions().animations === false;
    const kid = div().id(`k-${h.id}`).absolute().left(0).top(0).w(10 * k).h(15 * k), walks = spot.ms && !still;
    const look = this.who(a).look, step = (f) => this.trainee(look, k, 1 + f + (spot.away ? 2 : 0)).id(`j${f}-${h.id}`).absolute().left(0).top(0)
      .loop("opacity", { from: f ? -8 : 9, to: f ? 9 : -8, period: STRIDE, easing: "linear" });
    return this.slide(div().id(`y-${h.id}`), h.id).absolute().left(x * s - 5 * k).top(y * s - 14 * k).w(10 * k).h(15 * k).cursor_pointer().tooltip(`${this.aide(h)}, helping ${this.name(a)}: ${h.what || "subagent"}`).on_click((_e, cx) => { cx.stop_propagation(); this.peek(a, h); })
      .child(image(`${ART}shadow.svg`).absolute().left(0.5 * k).top(12.2 * k).w(9 * k).h(3.4 * k))
      .child(walks ? kid.child(step(0)).child(step(1)).loop("top", { from: 0, to: -0.6 * k, period: STRIDE / 2 }) : kid.child(this.trainee(look, k)));
  }

  /** A small name over everyone who isn't idle. What they're doing is in the tickets. */
  tags(list, s) {
    const arabic = layoutOptions().names === "arabic";
    const boxes = list.filter((a) => a.status !== "idle").map((a) => {
      const spot = this.stand(a.address), [x, y] = project(spot.x, spot.y), name = this.name(a), web = a.status !== "idle" && !!this.browser(a);
      return { id: a.address, of: a.address, x: x * s, y: (y - CELL.h * TALL + Math.min(a.status === "blocked" ? -2 : 1, 1 - lift(this.effortOf(a) ?? {}) * TALL)) * s, w: name.length * (arabic ? 6 : 6.6) + 31 + (web ? 21 : 0), h: 19, name, a: web ? a : null, status: a.status, cup: a.status === "done" ? 5 : this.act(a)?.phase?.at };
    });
    for (const a of list) this.beside(a).forEach((h, i) => {
      const spot = this.stand(h.id), [x, y] = project(spot.x, spot.y), name = this.aide(h);
      boxes.push({ id: h.id, of: h.id, x: x * s, y: (y - 14 * TALL) * s - 1, w: name.length * 5.2 + 8, h: 14, name, aide: true });
    });
    return spread(boxes, ROOM.w * s).map((b) => { const loud = b.status === "blocked";
      if (b.aide) return this.slide(h_flex().id(`p-${b.id}`), b.of).absolute().left(b.x - b.w / 2).top(b.y - b.h).w(b.w).h(b.h).justify_center().items_center().rounded(4).bg(INK + "aa").child(div().text_size(9).whitespace_nowrap().text_color("#d9cbb8").child(b.name));
      return this.slide(h_flex().id(`p-${b.id}`), b.of).absolute().left(b.x - b.w / 2).top(b.y - b.h).w(b.w).h(b.h).gap(5).justify_center().items_center().rounded(6).bg(loud ? ACT.blocked.color : INK + "cc")
        .when(!loud, (el) => el.child(b.cup ? image(`${ART}cup-${b.cup}.svg`).w(11).h(13.4).flex_none() : div().w(5).h(5).rounded_full().flex_none().bg("#e9c98f")))
        .child(div().text_size(11).whitespace_nowrap().text_color(loud ? INK : b.status === "done" ? ACT.done.color : "#eadfd2").child(b.name)).when(!!b.a, (el) => el.child(this.window(b.a, 14, theme()))); });
  }

  /** Beamed up from where they stood. Phase 0 stands there, 1 is the light and the way up, 2 puts the light out. */
  goodbye({ a, who, spot, phase }, s) {
    const id = a.address, kid = who.kid, c = kid ? 0.55 : 1, k = s * TALL, w = (kid ? 10 : CELL.w) * k, h = (kid ? 15 : CELL.h) * k, [px, py] = project(spot.x, spot.y), x = px * s, feet = py * s + (kid ? 1 : 2) * k;
    const still = layoutOptions().animations === false, W = w * 1.5, H = feet + 3 * k, on = phase === 1, col = POSES.indexOf("done") * 2;
    const move = (el, props, duration, easing = "ease-out", delay = 0) => props.reduce((e, p) => e.transition(p, { duration, easing, delay }), el);
    const figure = (key, late, opacity) => move(div().id(`${key}-${id}`), ["top"], BYE.rise, "ease-in", BYE.launch + late).absolute().left((W - w) / 2).top(phase && !still ? -h - 4 : feet - h).w(w).h(h).overflow_hidden().opacity(opacity)
      .child(kid ? this.trainee(who.look, k) : image(`${ART}barista-${who.look}.svg`).absolute().left(-(col + 1) * w).top(0).w(w * POSES.length * 2).h(h));
    // Comes down from the ceiling, and closes to a line when it goes out.
    const light = (key, wide, color) => { const now = phase === 2 ? 0 : wide;
      return move(move(div().id(`${key}-${id}`), ["height"], 200, "ease-in"), ["left", "width"], 240, "ease-in").absolute().left((W - now) / 2).top(0).w(now).h(phase ? feet : 0).bg(color); };
    const pad = (key, wide, tall, color) => move(div().id(`${key}-${id}`), ["opacity"], 220, "ease-out", on ? 140 : 0).absolute().left((W - wide) / 2).top(feet - tall / 2 - k).w(wide).h(tall).rounded_full().bg(color).opacity(on ? 1 : 0);
    const spark = ([at, up, late], i) => move(div().id(`g${i}-${id}`), ["top"], 620, "ease-in", 200 + late).absolute().left(W * at).top(phase ? -3 * k : feet + 3 * k).w(1.4 * k * c).h(up * k * c).bg("#fff4dc");
    return div().id(`bye-${id}`).absolute().left(x - W / 2).top(0).w(W).h(H)
      .child(div().absolute().left(0).top(0).w(W).h(H).overflow_hidden()
        .when(!still, (el) => el.child(pad("d1", W, 7 * k * c, "#ffe2a066")).child(pad("d2", W * 0.7, 4.5 * k * c, "#fff4dccc")).child(light("l1", W * 0.86, "#ffe2a04d")).child(light("l2", W * 0.56, "#fff4dc59"))
          .children([[0.16, 4, 0], [0.8, 6, 70], [0.3, 3, 150], [0.68, 4, 220]].map(spark)).child(figure("e2", 110, 0.25)).child(figure("e1", 55, 0.45)))
        .child(move(div().id(`sh-${id}`), ["opacity"], BYE.rise, "ease-in", BYE.launch).absolute().left(W / 2 - 8 * k * c).top(feet - 4.8 * k * c).w(16 * k * c).h(6 * k * c).opacity(phase && !still ? 0 : 1).child(image(`${ART}shadow.svg`).w(16 * k * c).h(6 * k * c)))
        .child(figure("e0", 0, 1)))
      .when(!kid, (el) => el.child(move(div().id(`m-${id}`), ["opacity"], 300).absolute().left(W / 2 - 45).top(Math.max(0, feet - h - 20)).w(90).h(20).flex().items_center().justify_center().rounded(8).bg(INK + "f2").text_size(12).text_color("#fff4dc").whitespace_nowrap().opacity(phase === 2 ? 0 : 1)
        .child(layoutOptions().names === "arabic" ? "مع السلامة" : "Ma'a salama")));
  }

  /** The Chalkboard in the middle, with a line for each agent who wrote one, up to three. */
  chalkboard(list, s) {
    const n = Math.min(3, list.filter((a) => this.line(a)).length), [x, y] = project(CHALK.x, CHALK.y);
    return div().absolute().left(0).top(0).child(image(`${ART}chalk-${n}.svg`).absolute().left(0).top(0).w(ROOM.w * s).h(ROOM.h * s))
      .child(div().id("chalk").absolute().left((x - CHALK.w / 2) * s).top((y - CHALK.tall) * s).w(CHALK.w * s).h((CHALK.tall - 5) * s).cursor_pointer().tooltip("The Chalkboard: what everyone is working on").on_click(() => run("coffee-bar-work.board")));
  }

  scene(list, s) {
    const full = (name) => image(`${ART}${name}.svg`).absolute().left(0).top(0).w(ROOM.w * s).h(ROOM.h * s);
    // Light follows work: a station is lit only while someone is at it.
    const lit = new Set(list.flatMap((a) => [zoneOf(this.places[a.address].pose), ...this.beside(a).map((h) => this.stands[h.id].zone)])), open = list.some((a) => a.status !== "idle" || this.beside(a).length);
    const hour = new Date().getHours(), night = hour < 6 || hour >= 18, spot = (a) => { const p = this.stand(a.address); return p.mid ?? [p.x, p.y]; };
    // Painter's order: whatever stands further away goes first, furniture included. Whoever is behind the sofa comes before it.
    const things = [...Object.values(this.leaving).filter((l) => this.rising(l)).map((l) => ({ p: [l.spot.x, l.spot.y], el: () => this.goodbye(l, s) })), ...list.map((a) => ({ p: spot(a), el: () => this.barista(a, s) })), ...list.flatMap((a) => this.beside(a).map((h) => ({ p: spot({ address: h.id }), el: () => this.helper(a, h, s) }))), { p: [PLANT.x, PLANT.y], el: () => full("plant") }, { p: [CHALK.x, CHALK.y], el: () => this.chalkboard(list, s) }, ...STOOLS.map((o, i) => ({ p: [o.x, o.y], el: () => full("stool-" + i) }))].sort((a, b) => a.p[0] + a.p[1] - b.p[0] - b.p[1]);
    return div().relative().w(ROOM.w * s).h(ROOM.h * s).flex_none().child(full("room")).child(full("signs")).child(full(night ? "night" : "day"))
      .when(!night, (el) => el.child(full("sun"))).when(open, (el) => el.child(full("bulbs")))
      .children(["build", "gather", "order", "check", "serve"].filter((z) => lit.has(z)).map((z) => full("lit-" + z)))
      .children(things.filter((x) => behind(x.p)).map((x) => x.el())).child(full("lounge")).children(things.filter((x) => !behind(x.p)).map((x) => x.el()))
      .children(this.tags(list, s)).children((this.mail?.out ?? []).filter((l) => l.phase < 3 && l.at <= Date.now() + 40).map((l) => this.letter(l, s)));
  }

  // ---------- the tickets ----------
  portrait(a, k, color) {
    return div().relative().w(16 * k).h(17 * k).flex_none().overflow_hidden().rounded(6).bg(color)
      .child(image(`${ART}barista-${this.who(a).look}.svg`).absolute().left(-(POSES.indexOf("walk") * 2 * CELL.w + 4) * k).top(-1 * k).w(CELL.w * POSES.length * 2 * k).h(CELL.h * k));
  }

  /** What it's on, in its own words from the Chalkboard, else its session's name. */
  words(a) { return this.line(a) ?? this.label(a).session; }
  /** Where it works: the repo, the folder if that is called something else, and the branch. All of the path on hover. */
  whereabouts(a, t, size, brief = false) {
    const { repo } = this.label(a), { git } = this.facts(a), path = a.demo ? `~/${repo}` : this.folder(a), last = path.split("/").pop(), on = a.demo ? null : this.where(a).on, branch = git?.branch ?? "";
    return h_flex().id(`w-${a.address}`).min_w(0).gap(6).items_center().text_size(size).tooltip([path, branch, on && `on ${on}`].filter(Boolean).join(" · "))
      .child(svg("mods/coffee-bar/tools/folder.svg").size(size + 1).flex_none().text_color(t.muted)).child(div().flex_none().max_w(200).truncate().font_medium().text_color(t.foreground).child(repo || last || "No folder"))
      .when(!!last && last !== "~" && !!repo && last.toLowerCase() !== repo.toLowerCase(), (el) => el.child(div().flex_none().max_w(140).truncate().text_color(t.muted).child(`in ${last}`)))
      .when(!!on, (el) => el.child(div().flex_none().text_color(t.muted).child(`on ${on}`))).when(!!branch && !brief, (el) => el.child(div().min_w(0).truncate().text_color(t.muted).child(branch)));
  }

  /** What this session could still get: a pull request, a task. `sure` leaves out what we can't know, for the buttons. */
  missing(a, sure) {
    if (a.demo) return a.act?.missing ?? [];
    const { git, pr, task } = this.facts(a), { repo, main } = this.source(a), act = this.act(a), out = [];
    if (sure && !act) return out;
    if (!this.links(a).length && repo && unshared(git, main)) out.push({ what: "pr", label: "Open PR" });
    if (!task && this.tracker && (git || pr)) out.push({ what: "task", label: TRACKERS[this.tracker].one });
    return out;
  }
  /** Opens the reply box with the request written, to send or change. */
  request(a, what) { if (a.demo) return; const { prs, task } = this.facts(a); this.reply(a, request(what, { tracker: this.tracker, prs, task }, this.own.ask)); }

  chips(a, t, brief = false) {
    // Links and warnings as chips, numbers as a quiet word. What it lacks is offered once it stops; the three dots always have it.
    const { loud: all, quiet, tip } = tiers(chips(this.facts(a)), this.act(a)?.steps), more = brief || a.status === "working" ? [] : this.missing(a, true);
    return all.length || more.length || (quiet && !brief) ? h_flex().w_full().flex_wrap().gap(5).items_center().children(all.map((c) => h_flex().id(`k-${c.id}-${a.address}`).px(7).py(2).gap(5).items_center().rounded(5).bg(t.raised).text_size(11)
      .when(!!c.label, (el) => el.child(div().text_color(t.foreground).child(c.label))).child(div().text_color(c.color).child(c.text)).when(!!c.tip, (el) => el.tooltip(c.tip))
      .when(!!c.view && !a.demo, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); setShared("coffee-bar.pr-pick", { terminal: a.address, url: c.view, at: Date.now() }); run("agent.focus", { terminal: a.address }); run("coffee-bar-work.to-threads"); }))
      .when(!!c.url && !a.demo, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); this.open(c.url); }))))
      .children(more.map(({ what, label }) => h_flex().id(`m-${what}-${a.address}`).px(7).py(1).gap(4).items_center().rounded(5).border(1).border_color(t.input).text_size(11).text_color(t.muted).cursor_pointer().tooltip(`Ask ${this.name(a)} for it`)
        .hover((x) => x.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.request(a, what); }).child(div().child("+")).child(div().child(label))))
      .when(!!quiet && !brief, (el) => el.child(div().id(`k-quiet-${a.address}`).text_size(11.5).text_color(t.muted).tooltip(tip).child(quiet))) : null;
  }

  open(url) { exec(window()?.platform === "macos" ? "open" : window()?.platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {}); }

  /** What the three dots offer. Each command arrives in obey(). */
  actions(a) {
    const { prs, shut = [], previews = [], git } = this.facts(a), id = a.address, many = prs.length > 1, page = previews.length || a.demo ? null : previewUrl(this.own.previews, this.known["origin:" + this.where(a).key]?.value, git?.branch);
    const b = this.browser(a), shown = this.reachable(b);
    return [{ label: "Reply", icon: "reply", command: `coffee-bar.reply:${id}` }, ...(this.mates(a).length ? [{ label: "Collaborate with…", icon: "together", command: `coffee-bar.collab:${id}` }] : []), ...(shown ? [{ label: `Show ${b.name}`, icon: "browser", command: `coffee-bar.front:${id}` }] : []), ...[...prs, ...shut].map((p) => ({ label: `Open ${called(p)}`, icon: "pr", command: `coffee-bar.open:${p.url}` })),
      ...previews.map((p) => ({ label: `Preview ${many ? p.repo : p.branch}`, icon: "preview", command: `coffee-bar.open:${p.url}` })),
      // Without a PR it's the branch the folder is on, which may be another session's: so it is named.
      ...(page ? [{ label: `Preview ${git.branch}`, icon: "preview", command: `coffee-bar.open:${page}` }] : []), ...this.missing(a).map(({ what, label }) => ({ label: `Ask for ${what === "pr" ? "a PR" : TRACKERS[this.tracker].a}`, icon: what === "pr" ? "pr" : "task", command: `coffee-bar.ask-${what}:${id}` })), { label: "Go home", icon: "leave", command: `coffee-bar.leave:${id}` }];
  }

  menu(a) { openOverlay({ mod: "coffee-bar-menu", kind: "popup", width: 210, props: { items: this.actions(a) } }); }
  /** Who else an agent can be asked to work with: Claude Code sessions on this computer. */
  mates(a) { const can = (x) => !x.demo && LOCAL.test(x.address) && /claude/i.test(x.app ?? ""); return can(a) ? this.list().filter((x) => x !== a && x.address !== a.address && can(x)).map((x) => ({ id: x.address, name: this.name(x), call: this.who(x).name, about: this.line(x) ?? this.label(x).session })) : []; }
  reply(a, text, collab = false) { if (!a.demo) openOverlay({ mod: "coffee-bar-reply", kind: "dialog", width: 640, height: 560, props: { terminal: a.address, title: `${this.name(a)}: ${this.label(a).session}`, quick: this.own.quickReplies, text, name: this.name(a), mates: text ? [] : this.mates(a), collab } }); }
  pulls() {
    const on = (of) => agents().flatMap((a) => of(a).filter(Boolean).map((url) => [url, a.address])); // whoever worked on it last goes before whoever once did
    openOverlay({ mod: "coffee-bar-prs", kind: "dialog", width: 760, height: 640, props: { agents: Object.fromEntries([...on((a) => this.links(a)), ...on((a) => [this.act(a)?.pr])]) } });
  }
  /** The made-up shift, on or off. Hidden: herdr-app do coffee-bar.demo, for pictures and for trying things out. */
  shift(cx) { this.demo = !this.demo; this.leaving = {}; this.sure = null; this.shown = {}; this.places = {}; this.spots = {}; this.homes = {}; this.board = null; this.mail = null; this.stands = {}; this.walks = {}; cx.notify(); }
  /** To whoever has waited longest; again for the one after. */
  next() { const all = waiting(agents()), a = all.find((x) => !x.focused); if (a) this.go(a); }

  obey(command, cx) {
    const [, verb, id] = command.match(/^([^:]*):?(.*)$/);
    if (verb === "new") openOverlay({ mod: "coffee-bar-new", kind: "dialog", width: 540 });
    const a = this.list().find((x) => x.address === id);
    if (verb === "next") this.next();
    if (verb === "prs") this.pulls();
    if (verb === "demo") this.shift(cx);
    if (verb === "reply" && a) this.reply(a);
    if (verb === "collab" && a) this.reply(a, undefined, true);
    if (verb === "ask-pr" && a) this.request(a, "pr");
    if (verb === "ask-task" && a) this.request(a, "task");
    if (verb === "front" && a) this.front(a, cx);
    if (verb === "open" && /^https?:\/\//.test(id)) this.open(id);
    // Anyone who went back to work since the list was made stays.
    if (verb === "leave-all") this.list().filter((x) => x.status === "idle" && id.split(",").includes(x.address)).forEach((x, i) => this.leave(x, cx, Math.min(i * 160, 1600)));
    if (verb === "leave") { this.sure = { id, until: Date.now() + 8000 }; cx.notify(); }
  }

  dots(id, t, click) {
    return h_flex().id(`more-${id}`).w(28).h(22).mr(-6).gap(3).items_center().justify_center().flex_none().rounded(6).cursor_pointer().tooltip("More")
      .hover((x) => x.bg(t.raised)).active((x) => x.opacity(0.6)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); click(); })
      .children([0, 1, 2].map(() => div().w(3).h(3).rounded_full().bg(t.muted)));
  }

  /** The effort to show, { level, ultra, pending }: what it told, or what was just chosen. Null for programs without such a setting. */
  effortOf(a) {
    if (a.demo) return { level: a.effort ?? null, ultra: !!a.ultra, pending: false };
    return /claude/i.test(a.app ?? "") ? shownEffort(this.heard(a), shared("coffee-bar.effort-picks")?.[a.address]) : null;
  }
  /** Its hat: how hard it thinks. Press to choose another level for this very agent, or to switch Ultra. */
  strength(a, t, word) {
    const e = this.effortOf(a); if (!e || this.sure?.id === a.address) return null;
    const l = levelOf(e.level), name = this.name(a), says = wordFor(e);
    return h_flex().id(`ef-${a.address}`).flex_none().h(24).px(5).gap(4).items_center().rounded(6).cursor_pointer().hover((x) => x.bg(t.raised)).active((x) => x.opacity(0.6))
      .tooltip(!says ? `${name}'s effort. ${this.act(a) ? "Known after its next step; click to choose" : "Click to choose"}` : e.pending ? `${says}, from ${name}'s next step` : `${says} effort. Click to change it for ${name}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); if (!a.demo) openOverlay({ mod: "coffee-bar-effort", kind: "popup", width: 470, props: { terminal: a.address, name, look: this.who(a).look } }); })
      .child(badge(`ec-${a.address}`, e).opacity(e.pending ? 0.5 : 1)).when(word && !!says, (el) => el.child(h_flex().gap(4).text_size(12).whitespace_nowrap().opacity(e.pending ? 0.6 : 1)
        .children([l && div().text_color(l.color).child(l.name), e.ultra && div().text_color(ULTRA.color).child(l ? `+ ${ULTRA.name}` : ULTRA.name)].filter(Boolean))));
  }

  /** The three dots, or the question before a session closes. */
  corner(a, t) {
    const id = a.address, stop = (_e, cx) => cx.stop_propagation();
    if (this.sure?.id !== id || this.sure.until < Date.now()) return this.dots(id, t, () => this.menu(a));
    const press = (key, label, look, click) => div().id(`${key}-${id}`).h(22).px(8).flex().items_center().justify_center().flex_none().rounded(6).border(1).border_color(look.edge).bg(look.bg)
      .text_size(11).whitespace_nowrap().text_color(look.text).cursor_pointer().hover((x) => x.bg(look.over).border_color(look.overEdge)).active((x) => x.bg(look.down).opacity(0.8))
      .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); click(cx); }).child(label);
    const plain = { text: t.muted, bg: "#00000000", edge: t.muted + "40", over: t.raised, overEdge: t.muted + "99", down: t.surface };
    const red = { text: INK, bg: ACT.blocked.color, edge: ACT.blocked.color, over: "#ff8272", overEdge: "#ff8272", down: "#d94c3c" };
    return h_flex().flex_none().gap(6).items_center()
      .child(div().text_size(12).text_color(t.foreground).whitespace_nowrap().child(a.status === "working" ? "Still working. Close it?" : "Close this session?"))
      .child(press("yes", "Close", red, (cx) => this.leave(a, cx))).child(press("no", "Stay", plain, (cx) => { this.sure = null; cx.notify(); }));
  }

  /** Its question with the choices to press, when one click can answer it and all of it fits here. */
  choices(a, t) {
    const q = this.asked(a); if (!handy(q)) return null;
    const mark = this.picks[a.address]?.q === q.id ? this.picks[a.address] : null, off = mark?.busy || (mark?.sent && Date.now() - mark.sent < 2000);
    return v_flex().id(`q-${a.address}`).w_full().gap(5).pt(3)
      .child(v_flex().w_full().gap(1).text_size(12.5).text_color(t.foreground).children(q.lines.filter((l) => /[^\s─]/.test(l)).map((l) => div().w_full().child(l.trim()))))
      .children(q.options.map((o) => h_flex().id(`q-${a.address}-${o.key}`).w_full().px(10).py(5).gap(9).items_start().rounded(6).border(1).border_color(mark?.key === o.key && !mark.error ? t.accent : t.input).bg(t.raised).text_size(12.5).opacity(off && mark.key !== o.key ? 0.5 : 1)
        .cursor_pointer().hover((x) => x.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.pick(a, q, o, cx); })
        .child(div().flex_none().text_color(t.dim).child(o.key)).child(v_flex().flex_1().min_w(0).gap(1).child(div().w_full().text_color(t.foreground).child(o.label)).when(!!o.more, (el) => el.child(div().w_full().text_size(11.5).text_color(t.muted).child(o.more))))))
      .when(!!mark?.error, (el) => el.child(div().text_size(12).text_color(t.blocked).child(mark.error)));
  }

  ticket(a, t, now) {
    const sure = this.sure?.id === a.address, ask = this.choices(a, t), { say, color, what } = this.says(a), act = this.act(a), row = this.chips(a, t), kit = this.kit(a, t), crew = this.crewed(a, t, now);
    return h_flex().id(`t-${a.address}`).w_full().p(10).gap(12).items_start().rounded(8).cursor_pointer()
      .border(1).border_color(a.status !== "working" ? color : a.focused ? t.accent : t.border)
      .bg(a.focused ? t.selected : t.surface).hover((x) => x.bg(t.hover)).on_click(() => this.go(a))
      .child(this.portrait(a, 2.9, "#4d6b5f"))
      .child(v_flex().flex_1().min_w(0).gap(5)
        .child(h_flex().w_full().h(24).gap(7).items_center().text_size(15)
          .child(div().font_semibold().text_color(t.foreground).flex_none().child(this.name(a)))
          .child(div().font_semibold().flex_none().text_color(color).child(say))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(ask ? "" : what))
          .when(!sure && !!a.since, (el) => el.child(div().text_size(12).text_color(t.dim).flex_none().child(ago(now - a.since)))).when(a.status !== "working" && !sure, (el) => el.child(this.answer(a, t))).children([this.strength(a, t, false)].filter(Boolean)).child(this.corner(a, t)))
        .child(h_flex().w_full().gap(8).items_center().child(h_flex().flex_1().min_w(0).child(this.whereabouts(a, t, 13))).when(!!kit, (el) => el.child(kit)))
        .child(div().id(`j-${a.address}`).w_full().truncate().text_size(12.5).text_color(t.muted).tooltip(this.words(a)).child(this.words(a)))
        .when(!!ask, (el) => el.child(ask))
        .when(!!row, (el) => el.child(row)).when(!!crew, (el) => el.child(crew)));
  }

  /** Pictures of the tools in hand: bright while running, dim just after. */
  kit(a, t) {
    const own = this.window(a, 18, t), all = this.tools(a).filter(({ kind }) => !own || !["browser", "chrome"].includes(kind)).slice(0, 7);
    return own || all.length ? h_flex().flex_none().gap(7).items_center().when(!!own, (el) => el.child(own)).children(all.map(({ kind, now }) => div().id(`u-${kind}-${a.address}`).flex_none().tooltip(TOOLS[kind] + (now ? "" : ", a moment ago"))
      .child(svg(`mods/coffee-bar/tools/${kind}.svg`).size(14).text_color(now ? t.foreground : t.muted + "80")))) : null;
  }

  answer(a, t) {
    return div().id(`a-${a.address}`).h(24).px(10).flex().items_center().flex_none().rounded(6).border(1).border_color(t.input).bg(t.raised).text_size(12).text_color(t.foreground).cursor_pointer()
      .hover((x) => x.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.reply(a); }).child("Reply");
  }

  offDuty(a, t, now) {
    const row = this.chips(a, t, true), own = this.window(a, 18, t), crew = this.crewed(a, t, now);
    return h_flex().id(`o-${a.address}`).w_full().px(10).py(6).gap(10).items_start().rounded(6).cursor_pointer()
      .when(a.focused, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => this.go(a))
      .child(div().flex_none().opacity(0.6).child(this.portrait(a, 1.5, "#4a4a5c")))
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(h_flex().w_full().gap(8).items_center()
          .child(div().text_size(13).text_color(t.muted).flex_none().child(this.name(a)))
          .child(h_flex().flex_none().child(this.whereabouts(a, t, 12, true))).child(div().id(`j-${a.address}`).flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).tooltip(this.words(a)).child(this.words(a))).when(!!own, (el) => el.child(own))
          .child(div().text_size(12).text_color(t.muted).flex_none().child(`${this.hobby(a) || ACT[this.shown[a.address].pose].say.toLowerCase()}${a.since ? ` ${ago(now - a.since)}` : ""}`)).children([this.strength(a, t, false)].filter(Boolean)).child(this.corner(a, t)))
        .when(!!row, (el) => el.child(row)).when(!!crew, (el) => el.child(crew)));
  }

  button(id, label, on, t, click) {
    return div().id(id).px(9).py(4).rounded(6).text_size(12).cursor_pointer().flex_none().text_color(on ? t.accent : t.muted)
      .hover((x) => x.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(click).child(label);
  }

  /** Stays at the bottom while the tickets scroll. More actions go in the same row. */
  footer(t) {
    const action = (id, label, click) => h_flex().id(id).flex_none().h(34).px(16).items_center().justify_center().rounded(8).border(1).border_color(t.border).bg(t.raised)
      .text_size(13).font_medium().text_color(t.foreground).cursor_pointer().hover((x) => x.bg(t.hover)).active((x) => x.opacity(0.8)).on_click(click).child(label);
    const reviews = this.demo ? 3 : this.known.prs?.value ?? 0;
    const icon = (id, name, tip, click, dot) => h_flex().id(id).relative().w(34).h(34).items_center().justify_center().flex_none().rounded(8).text_color(t.muted).cursor_pointer().tooltip(tip)
      .hover((x) => x.bg(t.hover).text_color(t.foreground)).on_click(click).child(svg(name.includes("/") ? `mods/${name}.svg` : `mods/workspace-chrome/${name}.svg`).size(16)).when(!!dot, (el) => el.child(div().absolute().top(6).right(6).size(5).rounded_full().bg(t.accent)));
    const { app, mode } = updates(), update = app.ready || (app.available && !(mode === "auto" && app.downloading));
    return h_flex().w_full().flex_none().gap(4).items_center().px(12).py(10).border_t(1).border_color(t.border).child(action("new", "+ New", () => run("coffee-bar.new")).tooltip("New agent or terminal")).child(div().flex_1())
      .child(h_flex().id("prs").h(34).px(9).gap(5).items_center().flex_none().rounded(8).text_color(t.muted).cursor_pointer().tooltip(reviews ? `${reviews} waiting for your review` : "Pull requests")
        .hover((x) => x.bg(t.hover).text_color(t.foreground)).on_click(() => this.pulls()).child(svg("mods/coffee-bar-menu/pr.svg").size(16)).when(reviews > 0, (el) => el.child(div().text_size(12).child(String(reviews)))))
      .child(icon("search", "search", "Search or run", () => run("app.palette")))
      .child(icon("devices", "monitor", "Devices", () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } })))
      .child(icon("settings", "settings", update ? "Settings (update available)" : "Settings", () => run("app.settings"), update));
  }

  /** A space where no agent is at work: plain terminals, an editor, a server. */
  place(s, t) {
    return h_flex().id(`p-${s.id}`).w_full().h(34).flex_none().px(10).gap(8).items_center().rounded(6).cursor_pointer().when(s.active, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => run("space.select", { id: s.id }))
      .child(svg("mods/workspace-chrome/terminal.svg").size(14).flex_none().text_color(t.dim))
      .child(div().flex_none().max_w(220).truncate().text_size(13).text_color(s.active ? t.foreground : t.muted).child(s.name))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child([s.branch, s.machine && `on ${s.machine}`].filter(Boolean).join(" ")))
      .child(this.dots(`sp-${s.id}`, t, () => openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: s.id } } })));
  }

  render(cx) {
    this.step(cx);
    const t = theme(), now = Date.now(), zoom = Number(settings().zoom) || 1, list = this.list();
    const W = this.size.width / zoom, H = this.size.height / zoom, s = Math.max(0.4, Math.min((W - 12) / ROOM.w, (H * 0.6) / ROOM.h)), wide = W >= BIG - 40;
    this.inner = W;
    // In a new size everyone is drawn where they are, and then goes on.
    this.resized(s); this.pace(cx);
    const by = (k) => list.filter((a) => a.status === k), head = (text) => div().px(4).pt(8).pb(2).text_size(12).text_color(t.muted).child(text);
    const counts = [["blocked", "need you"], ["done", "ready"], ["working", "working"], ["idle", "idle"]].map(([k, word]) => [k, word, by(k).length]).filter((c) => c[2]);
    const tint = { blocked: ACT.blocked.color, done: ACT.done.color, working: ACT.brew.color, idle: ACT.idle.color };
    const on = list.filter((a) => a.status !== "idle").sort((a, b) => URGENT[a.status] - URGENT[b.status]), off = by("idle").sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
    const leavers = this.demo ? [] : this.home(), staffed = new Set(agents().map((a) => a.space)), rest = this.demo ? [] : spaces().filter((s) => !staffed.has(s.id)), away = this.demo ? [] : machines().filter((m) => m.name && m.layout === "unavailable");
    const costs = list.map((a) => this.spent(a)).filter((c) => c != null), total = costs.reduce((x, y) => x + y, 0);
    return v_flex().id("root").size_full().bg(t.chrome).overflow_hidden()
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .child(h_flex().h(46).pl(16).pr(8).gap(14).items_center().flex_none()
        .child(div().text_size(16).font_semibold().text_color(t.foreground).flex_none().child("Coffee Bar")) // a count that doesn't fit wraps out of sight, the least urgent first
        .child(h_flex().flex_1().min_w(0).h(18).gap(12).flex_wrap().overflow_hidden().children(counts.map(([k, word, n]) => h_flex().id("n-" + k).gap(5).items_center().flex_none().when(k === "blocked" || k === "done", (el) => el.cursor_pointer().tooltip("Go to the one waiting longest").on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => this.next()))
          .child(div().w(7).h(7).rounded_full().bg(tint[k])).child(div().text_size(12).text_color(k === "blocked" ? tint[k] : t.muted).child(`${n} ${k === "blocked" && n === 1 ? "needs you" : word}`)))))
        .when(costs.length > 0, (el) => el.child(div().id("total").flex_none().text_size(12).text_color(t.muted).tooltip(`Used so far by the sessions open here, ${AT_API}`).child(money(total))))
        .when(this.demo, (el) => el.child(this.button("demo", "End demo", true, t, (_e, cx) => this.shift(cx))))
        .child(this.button("size", wide ? "Shrink" : "Expand", false, t, () => run("layout.resize", { id: "cafe", px: wide ? NORMAL : BIG }))))
      .child(h_flex().w_full().justify_center().flex_none().pt(4).child(this.scene(list, s)))
      .child(v_flex().id("tickets").flex_1().min_h(0).w_full().px(12).pt(10).pb(12).gap(6).overflow_y_scrollbar()
        .when(!list.length, (el) => el.child(div().px(4).text_size(13).text_color(t.muted).child("Nobody on shift yet. Press + New to start an agent.")))
        .children(on.map((a) => this.ticket(a, t, now)))
        .when(off.length > 0, (el) => el.child(head("Off duty")).children(off.map((a) => this.offDuty(a, t, now))))
        .when(leavers.length > 0, (el) => el.child(h_flex().id("tidy").w_full().px(10).py(6).gap(8).items_center().rounded(6).cursor_pointer().hover((x) => x.bg(t.hover))
          .on_click(() => openOverlay({ mod: "coffee-bar-tidy", kind: "dialog", width: 560, props: { items: leavers, command: "coffee-bar.leave-all" } }))
          .child(svg("mods/coffee-bar-menu/leave.svg").size(14).flex_none().text_color(t.dim)).child(div().text_size(12).text_color(t.muted).child(`${leavers.length} could go home`))))
        .when(rest.length > 0, (el) => el.child(head("Other spaces")).children(rest.map((s) => this.place(s, t))))
        .children(away.map((m) => div().px(10).pt(6).text_size(12).text_color(t.dim).child(`${m.name} is offline`)))
        .when(this.stage() && this.known.hook?.value === false, (el) => el.child(div().px(4).pt(8).text_size(12).text_color(t.dim).child("Everyone works at Brew until Claude Code tells the café more. For that, run tools/install.py --hooks in the coffee-bar folder, then start a new session."))))
      .child(this.footer(t));
  }
}
