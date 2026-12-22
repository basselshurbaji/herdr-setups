// The agent's files and changes in full, in place of its terminal. Props: { view: "files" | "changes" | "comments" | "helper" } for a view,
// { part: "bar" } for the same Claude / Files / Changes switch above the terminals, { part: "sync" } for an invisible copy that is always there: it swaps the terminal and the view, and takes the commands
// coffee-bar-work.files, .changes, .comments and .terminal, to-comments, to-threads (its review comments) and to-helper (stay there when the tab changes too), and find-files, find-text, find-recent and find-here (coffee-bar-find). The layout has nodes "main" (the bar and the terminals), "panel" and in it the stack "panel-body".
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, Editor, EditorState, TextView } from "gpui-base";
import { spaces, panes, agents, focused, exec, readTextFile, theme, settings, window, props, layout, run, checking, nextCommand, openOverlay, closeOverlay, shared, setShared, layoutOptions } from "herdr";
import { EMPTY, LINES, numstat, changed, grouped, diffRows, freshRows, tree, above, called, prose, linked } from "./work.js";
import * as comments from "./comments.js";
import * as helper from "./helper.js";
import { levelOf, shownEffort } from "./effort.js";
import { cup, fire } from "./effort-art.js";

const MARK = { A: "#93b56e", D: "#e2694f", U: "#ff7a5c", M: "#e8b45a" }, SAY = { A: "Added", D: "Deleted", U: "Conflict", M: "Changed" };
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json", svelte: "html", vue: "html", py: "python", rs: "rust", sh: "bash", zsh: "bash", md: "markdown", markdown: "markdown" };
const GIT = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"]; // reads that write nothing
const ROW = 28, SPECIAL = { comments, helper };
// Lines added and removed since the last commit. New files count too.
const SUM = `cd "$(git rev-parse --show-toplevel)" || exit 1; { git --no-optional-locks -c core.fsmonitor=false diff --no-ext-diff --numstat HEAD -- 2>/dev/null; git ls-files -o --exclude-standard -z | xargs -0 grep -cI "" /dev/null 2>/dev/null | awk -F: '{ print $NF "\t0" }'; } | awk '{ a += $1; d += $2 } END { print a + 0, d + 0 }'`;
const find = (node, id) => (!node ? null : node.id === id ? node : (node.children ?? []).reduce((hit, c) => hit ?? find(c, id), null));
const jump = (globalThis.coffeeBarWork ??= {}); // file, spot: what the Files view should open next, and where in it; here: the file shown; overlay: the search

export const go = (view) => {
  if (!view || view === "terminal") { run("layout.show", { id: "main" }); run("layout.hide", { id: "panel" }); return; }
  run("layout.select", { stack: "panel-body", child: view }); run("layout.show", { id: "panel" }); run("layout.hide", { id: "main" });
};

export default class CoffeeBarWork extends View {
  init(_props, cx) {
    this.view = props()?.view ?? null; this.bar = props()?.part === "bar";
    if (this.bar) return;
    if (!this.view) {
      if (checking()) return;
      cx.timer.every(250, (cx) => { this.sync(cx); this.sum(cx); }); // the tab row and Herdr's own commands change the panel too
      cx.spawn(async () => { for (;;) { const c = await nextCommand(); try { this.obey(c); } catch (e) { console.error(e); } } });
      this.own();
      return;
    }
    this.scope = "now"; this.files = []; this.paths = []; this.open = new Set(); this.rows = []; this.wide = 0; this.pickd = null; this.code = null; this.md = null; this.raw = false; this.said = ""; this.note = ""; this.at = 0; this.wait = 0;
    this.handle = cx.focus_handle();
    SPECIAL[this.view]?.init(this, cx);
    this.search = InputState.new({ placeholder: "Find a file" }); this.search.on("change", (_e, cx) => cx.notify());
    this.message = InputState.new({ placeholder: "Commit message" }); this.message.on("change", (_e, cx) => cx.notify()); this.message.on("submit", (_e, cx) => this.commit(cx));
    if (checking()) return;
    cx.timer.every(200, (cx) => this.tick(cx));
  }

  obey(c) {
    const l = layout(), now = find(l, "panel")?.hidden ? "terminal" : find(l, "panel-body")?.active;
    if (c === "open") { const x = shared("coffee-bar.open"); if (x?.file) { jump.file = x.file; jump.spot = x; go("files"); } return; }
    if (c === "to-threads") { jump.threads = Date.now() + 1200; c = "to-comments"; }
    if (c.startsWith("to-")) { jump.stay = Date.now() + 1200; jump.to = c.slice(3); return go(jump.to); }
    if (!c.startsWith("find-")) return go(c === now ? "terminal" : c);
    const kind = c.slice(5), here = kind === "here" && now !== "terminal" ? jump.here : null, w = this.where();
    if (jump.overlay) try { closeOverlay(jump.overlay); } catch {}
    jump.overlay = openOverlay({ mod: "coffee-bar-find", kind: "dialog", width: 900, props: { mode: kind === "here" ? "text" : kind, ...w, only: here } });
  }

  /** The bar has Files and Changes, so Herdr's own two buttons go while this layout shows. Every layout shares that choice: close() puts it back. */
  own() { const now = shared("workspace.panels") ?? ["files", "changes"]; if (now.length) { setShared("coffee-bar.panels", now); setShared("workspace.panels", []); } }
  close() { if (this.view || this.bar || checking()) return; const was = shared("coffee-bar.panels"); if (was?.length && !shared("workspace.panels")?.length) setShared("workspace.panels", was); }

  /** Terminal or view, never both: a narrow third column helps nobody. Going to another tab shows its terminal. */
  sync(cx) {
    const l = layout(), panel = find(l, "panel"), main = find(l, "main"), on = !!panel && !panel.hidden;
    if (!panel || !main) return;
    const stay = jump.stay > Date.now();
    if (stay && !on) go(jump.to); else if (!!main.hidden !== on) run(on ? "layout.hide" : "layout.show", { id: "main" });
    const tab = spaces().find((s) => s.active)?.tabs.find((x) => x.active)?.id;
    if (this.tab && tab && tab !== this.tab && !stay) cx.timer.after(150, () => { if (!find(layout(), "panel")?.hidden) go("terminal"); }); // after the tab row has put back what this space had open
    this.tab = tab ?? this.tab;
  }

  /** Keeps the numbers in the Changes tab right, whichever view shows. */
  sum(cx) {
    const w = this.where(), key = `${w.on ?? ""}:${w.cwd}`;
    if (window()?.visible === false || this.summing || (key === this.sumKey && Date.now() < this.sumNext)) return;
    this.summing = true; this.sumKey = key; const began = Date.now();
    cx.spawn(async () => {
      const r = w.cwd ? await exec("sh", ["-c", SUM], { ...w, timeout: 20000 }).catch(() => null) : null, m = r?.code === 0 && r.stdout.match(/^(\d+) (\d+)/);
      const now = { key, add: m ? +m[1] : 0, del: m ? +m[2] : 0 };
      this.summing = false; this.sumNext = Date.now() + Math.min(60000, Math.max(3000, 5 * (Date.now() - began)));
      if (JSON.stringify(now) !== JSON.stringify(shared("coffee-bar.diff"))) setShared("coffee-bar.diff", now);
    });
  }

  where() {
    const s = spaces().find((x) => x.active);
    return { cwd: this.pane()?.cwd || focused()?.cwd || s?.folder || null, on: s?.machine ?? null };
  }

  /** The pane you're on; while a view has the keyboard, the shown tab's agent. */
  pane() {
    const tab = spaces().find((x) => x.active)?.tabs.find((x) => x.active)?.id, id = focused()?.pane, mine = panes().filter((p) => p.tab === tab);
    return (id && panes().find((p) => p.pane === id)) || mine.find((p) => p.program?.agent) || mine[0] || null;
  }

  /** What the café calls the agent you're on. Without one, its program's name. */
  called() {
    const p = this.pane(), who = p?.program?.agent ? shared("coffee-bar.crew")?.[p.terminal] : null;
    return (layoutOptions().names === "arabic" ? who?.arabic : who?.name) ?? called(p?.program);
  }

  tick(cx) {
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    if (!panel || panel.hidden || body?.active !== this.view || (this.loaded && window()?.visible === false)) return;
    if (SPECIAL[this.view]) return SPECIAL[this.view].tick(this, cx);
    const w = this.where(), key = JSON.stringify(w), moved = key !== this.key;
    if (moved) { this.key = key; this.root = null; this.files = []; this.paths = []; this.open = new Set(); this.pick(null, cx); this.error = ""; this.note = ""; this.scope = "now"; this.loaded = false; this.busy = false; this.at = 0; }
    if (this.view === "files" && jump.file && this.loaded) { const f = jump.file; jump.file = null; for (const d of above(f)) this.open.add(d); this.search.set_value(""); this.pick(f, cx, jump.spot); jump.spot = null; }
    if (this.busy || Date.now() - this.at < this.wait) return;
    this.busy = true; const began = Date.now();
    cx.spawn(async (cx) => {
      try { await this.load(w, key, cx); } catch (e) { if (this.key === key) this.error = "Couldn't read this folder."; }
      if (this.key !== key) return;
      this.busy = false; this.loaded = true; this.at = Date.now(); this.wait = Math.min(60000, Math.max(2500, 5 * (Date.now() - began))); // a slow repo is asked less often
      cx.notify();
    });
  }

  git(args) { return exec("git", [...GIT, ...args], { cwd: this.root, on: this.on, timeout: 30000 }); }

  async load({ cwd, on }, key, cx) {
    if (!cwd) { this.error = "No folder."; return; }
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on, timeout: 10000 });
    if (this.key !== key) return;
    this.on = on; this.repo = top.code === 0; this.root = this.repo ? top.stdout.trim() : cwd; this.error = "";
    if (!this.repo) {
      if (this.view === "changes") { this.error = "Not a git repository, so there's nothing to compare."; return; }
      const r = await exec("sh", ["-c", "find . -type f -not -path '*/.*' -not -path '*/node_modules/*' 2>/dev/null | head -5000"], { cwd, on, timeout: 20000 });
      if (this.key === key) this.paths = r.stdout.split("\n").filter(Boolean).map((p) => p.slice(2));
      return;
    }
    const [head, branch, status] = await Promise.all([this.git(["rev-parse", "--verify", "-q", "HEAD"]), this.git(["branch", "--show-current"]), this.git(["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"])]);
    if (this.key !== key) return;
    const sha = head.stdout.trim(); this.branch = branch.stdout.trim();
    let base = null;
    for (const ref of ["origin/HEAD", "origin/main", "origin/master", "main", "master"]) { const r = sha ? await this.git(["merge-base", "HEAD", ref]) : { code: 1 }; if (r.code === 0) { base = r.stdout.trim(); break; } }
    if (this.key !== key) return;
    this.base = base && base !== sha ? base : null; if (!this.base) this.scope = "now";
    const ref = (this.ref = this.scope === "branch" ? this.base : sha || EMPTY);
    const [names, stats, list] = await Promise.all([this.git(["diff", "--name-status", "-z", "--no-renames", ref, "--"]), this.git(["diff", "--numstat", "-z", "--no-renames", ref, "--"]), this.view === "files" ? this.git(["ls-files", "-co", "--exclude-standard", "-z", "--deduplicate"]) : null]);
    if (this.key !== key || this.ref !== ref) return;
    this.files = changed(names.stdout, numstat(stats.stdout), status.stdout);
    if (list) { this.paths = list.stdout.split("\0").filter(Boolean).slice(0, 20000); return; }
    if (this.pickd && !this.files.some((f) => f.path === this.pickd)) this.pick(null, cx);
    if (!this.pickd && this.files.length) this.pick(grouped(this.files).find((x) => x.path).path, cx); else if (this.pickd) await this.read(this.pickd);
  }

  /** Shows a file: its diff, or its text. */
  pick(path, cx, spot) {
    if (path) { jump.here = path; if (this.view === "files") this.remember(path); }
    this.pickd = path; this.rows = []; this.said = ""; this.code?.release(); this.code = null; this.md = null; this.raw = !!spot?.line; // a line to go to needs the source
    if (path) cx.spawn(async (cx) => { try { await this.read(path); if (spot?.line && this.code && this.pickd === path) this.show(spot, cx); } catch { if (this.pickd === path) this.said = "Can't show this file: it's too large or can't be read."; } cx.notify(); });
    cx.notify();
  }

  /** Selects what was searched for, which scrolls to it once the editor has been laid out. */
  show(spot, cx) {
    const code = this.code, lines = code.value().split("\n"), start = lines.slice(0, spot.line - 1).reduce((n, l) => n + l.length + 1, 0) + (spot.col ?? 0), end = start + (spot.len || Math.max(0, (lines[spot.line - 1]?.length ?? 0) - (spot.col ?? 0)));
    const below = lines.slice(0, spot.line + 11).reduce((n, l) => n + l.length + 1, 0), last = code.value().length; // seen first, so the match isn't left on the bottom edge
    code.focus(); code.set_selected_range({ start: Math.min(below, last), end: Math.min(below, last) });
    for (const [ms, from] of [[120, end], [300, start]]) cx.timer.after(ms, () => { if (this.code === code) code.set_selected_range({ start: from, end }); }); // its end first, so a match far to the right is seen whole
  }

  /** Files opened lately, per repo, for the search. */
  remember(path) {
    const key = `${this.on ?? ""}:${this.root}`, { [key]: mine = [], ...rest } = shared("coffee-bar.recent") ?? {};
    if (mine[0] !== path) setShared("coffee-bar.recent", { ...Object.fromEntries(Object.entries(rest).slice(-19)), [key]: [path, ...mine.filter((p) => p !== path)].slice(0, 30) });
  }

  async read(path) {
    const key = this.key, ref = this.ref, f = this.files.find((x) => x.path === path), full = `${this.root}/${path}`, same = () => this.key === key && this.pickd === path && this.ref === ref;
    if (this.view === "files" || f?.fresh) {
      const text = await readTextFile(full, { on: this.on });
      if (!same()) return;
      if (text === null) { this.said = "This file is gone."; return; }
      if (text.includes("\0")) { this.said = "Not a text file."; return; }
      if (this.view === "changes") { this.rows = freshRows(text); f.add = this.rows.length; } else {
        const t = theme(), ext = path.split("/").pop().includes(".") ? path.split(".").pop().toLowerCase() : "txt";
        this.md = LANG[ext] === "markdown" && text.length <= 400000 ? prose(text) : null;
        this.code = EditorState.new({ language: LANG[ext] ?? ext, readonly: true, value: text.length > 400000 ? text.slice(0, 400000) + "\n… (cut here)" : text, syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
      }
    } else {
      const r = await this.git(["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", ref, "--", path]);
      if (!same()) return;
      this.rows = diffRows(r.stdout); this.said = this.rows.length ? "" : f?.binary ? "Not a text file." : "Only its mode or line endings changed.";
    }
    this.wide = this.rows.reduce((n, x) => Math.max(n, x.text.length), 0);
  }

  commit(cx) {
    const text = this.message.value().trim(), key = this.key;
    if (!text || this.committing || !this.files.length) return;
    this.committing = true; this.note = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        for (const args of [["add", "-A"], ["commit", "-m", text]]) { const r = await exec("git", args, { cwd: this.root, on: this.on, timeout: 120000 }); if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0]); }
        if (this.key === key) { this.message.set_value(""); this.note = "Committed."; this.at = 0; }
      } catch (e) { this.note = `Didn't commit: ${e.message}`; }
      this.committing = false; cx.notify();
    });
  }

  step(by, cx) {
    const all = this.items().filter((x) => x.path && !x.dir), i = all.findIndex((x) => x.path === this.pickd), next = all[Math.max(0, Math.min(all.length - 1, i + by))];
    if (next && next.path !== this.pickd) this.pick(next.path, cx);
  }
  items() { return this.view === "files" ? tree(this.paths, this.open, this.search.value()) : grouped(this.files); }

  /** The agent / Files / Changes / Pull Request: the same, in the same place, over the terminals and over the views. */
  tabs(t) {
    const now = this.view ?? "terminal", w = this.where(), sum = shared("coffee-bar.diff"), diff = sum?.key === `${w.on ?? ""}:${w.cwd}` ? sum : null, who = helper.peek(this);
    const open = comments.linked(this)?.open ?? 0;
    return [["terminal", this.called()], ["files", "Files"], ["changes", "Changes"], ["comments", open ? `Pull Request ${open}` : "Pull Request"], ...(who || now === "helper" ? [["helper", who?.name ?? "Subagent"]] : [])].map(([id, label]) => { const on = id === now;
      return h_flex().id("v-" + id).h(26).px(11).items_center().flex_none().rounded(6).text_size(12.5).bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted).cursor_pointer().hover((x) => x.bg(t.hover)).on_click(() => go(id)).child(label)
        .when(id === "changes" && diff?.add > 0, (el) => el.child(div().pl(7).text_color(MARK.A).child(`+${diff.add}`))).when(id === "changes" && diff?.del > 0, (el) => el.child(div().pl(5).text_color(MARK.D).child(`−${diff.del}`))); });
  }

  /** How hard the agent you're on thinks, and the way to change it. Claude Code only: others have no such setting we know of. */
  effort(t) {
    const p = this.pane(), a = agents().find((x) => x.address === p?.terminal); if (!a || !/claude/i.test(a.app ?? "")) return null;
    const { key, pending } = shownEffort(shared("coffee-bar.efforts")?.[a.address], shared("coffee-bar.effort-picks")?.[a.address], Date.now()), l = levelOf(key), still = layoutOptions().animations === false, W = 86;
    return h_flex().id("effort").relative().h(26).w(l ? (key === "xhigh" ? 104 : W) : 80).ml(4).pl(7).pr(9).gap(5).items_center().flex_none().rounded(13).border(1).overflow_hidden().text_size(12).cursor_pointer()
      .border_color(l ? l.color + (pending ? "50" : "a0") : t.border).bg(l ? l.color + "1c" : t.background).text_color(l ? t.foreground : t.muted).hover((x) => x.bg(l ? l.color + "38" : t.hover))
      .tooltip(!l ? "How hard it thinks. Known after its next step; click to choose" : pending ? `${l.name}, from its next step` : `${l.name} effort. Click to change`)
      .on_click(() => openOverlay({ mod: "coffee-bar-effort", kind: "popup", width: 470, props: { terminal: a.address, name: this.called() } }))
      .when(key === "ultra", (el) => el.child(div().absolute().left(0).top(9).w(W).h(16).opacity(pending ? 0.35 : 0.8).child(fire("burn", W, 16, still))))
      .child(cup("effort-cup", key, 20, still || pending)).child(div().relative().whitespace_nowrap().when(pending, (el) => el.opacity(0.6)).when(key === "ultra", (el) => el.font_semibold()).child(l?.name ?? "Effort"));
  }

  strip(t, note, more, last = more !== true) {
    return h_flex().w_full().h(44).flex_none().px(10).gap(4).items_center().border_b(1).border_color(t.border).bg(t.background).children(this.tabs(t)).children([this.effort(t)].filter(Boolean))
      .child(div().flex_1().min_w(0).truncate().px(10).text_size(12).text_color(t.dim).child(note.filter(Boolean).join(" · ")))
      .child(h_flex().id("find").size(28).flex_none().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer().tooltip("Search files and text").hover((x) => x.bg(t.hover).text_color(t.foreground)).on_click(() => run("coffee-bar-work.find-text")).child(svg("mods/workspace-chrome/search.svg").size(15))).when(!!more && more !== true, (el) => el.child(more)).when(last, (el) => el.child(this.fold(t)));
  }

  /** Hides or shows the café. While it's away, a dot tells that someone needs you, or is ready. */
  fold(t) {
    const cafe = find(layout(), "cafe"), all = cafe?.hidden ? agents().map((a) => a.status) : [], dot = all.includes("blocked") ? t.blocked : all.includes("done") ? t.done : null;
    return h_flex().id("fold").relative().size(28).flex_none().items_center().justify_center().rounded(6).text_color(t.muted).cursor_pointer().tooltip(cafe?.hidden ? "Show the café" : "Hide the café").hover((x) => x.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("layout.toggle", { id: "cafe" })).child(svg("mods/workspace-chrome/panel-right.svg").size(15)).when(!!dot, (el) => el.child(div().absolute().top(4).right(4).size(6).rounded_full().bg(dot)));
  }

  header(t) {
    const add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    const scope = (id, label, tip) => { const on = id === this.scope; return h_flex().id("s-" + id).h(24).px(9).items_center().flex_none().rounded(6).border(1).border_color(on ? t.accent : t.border).text_size(12).text_color(on ? t.foreground : t.muted).cursor_pointer().tooltip(tip).hover((x) => x.bg(t.hover))
      .on_click((_e, cx) => { this.scope = id; this.at = 0; this.wait = 0; this.pick(null, cx); }).child(label); };
    return this.strip(t, [this.root?.split("/").pop(), this.branch], true)
      .when(this.view === "changes" && !!this.base, (el) => el.child(scope("now", "Uncommitted", "Not committed yet")).child(scope("branch", "Whole branch", "Everything since the branch began, committed or not")))
      .when(this.view === "changes" && this.scope === "branch" && this.files.length > 0, (el) => el.child(h_flex().flex_none().pl(8).gap(7).text_size(12).child(div().text_color(MARK.A).child(`+${add}`)).child(div().text_color(MARK.D).child(`−${del}`))))
      .child(this.fold(t));
  }

  /** The list on the left. */
  side(t, W) {
    const all = this.items(), marks = new Map(this.files.map((f) => [f.path, f.mark]));
    const line = (x) => {
      if (!x.path) return h_flex().w_full().h(ROW).px(10).items_center().text_size(11.5).text_color(t.dim).child(div().min_w(0).truncate().child(x.dir));
      const mark = x.mark ?? marks.get(x.path);
      return h_flex().w_full().h(ROW).pl(10 + (x.depth ?? 0) * 14).pr(10).gap(7).items_center().rounded(6).cursor_pointer().when(x.path === this.pickd, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).text_size(12.8)
        .when(this.view === "files", (el) => el.child(x.dir ? svg(`mods/files/chevron-${x.open ? "down" : "right"}.svg`).size(11).flex_none().text_color(t.dim) : div().w(11).flex_none()))
        .child(div().flex_1().min_w(0).truncate().text_color(x.dir ? t.muted : t.foreground).child(x.name))
        .when(x.add > 0, (el) => el.child(div().flex_none().text_size(11).text_color(MARK.A).child(`+${x.add}`))).when(x.del > 0, (el) => el.child(div().flex_none().text_size(11).text_color(MARK.D).child(`−${x.del}`)))
        .when(!!mark && !x.dir, (el) => el.child(div().w(10).flex_none().text_size(11).text_color(MARK[mark] ?? t.muted).child(mark)));
    };
    return v_flex().w(W).h_full().flex_none().border_r(1).border_color(t.border)
      .when(this.view === "files", (el) => el.child(div().w_full().flex_none().p(8).child(Input.new(this.search).h(30).px(9).rounded(7).border(1).border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))))
      .child(div().relative().w_full().flex_1().min_h(0).px(6).py(4)
        .child(v_virtual_list("work-" + this.view, all.length, ROW, (i) => all[i]?.path ?? `dir:${all[i]?.dir}`, (r) => all.slice(r.start, r.end).map(line))
          .on_item_click((key, cx) => { const x = all.find((y) => y.path === key); if (!x) return; this.handle.focus(); if (x.dir) { this.open.has(key) ? this.open.delete(key) : this.open.add(key); cx.notify(); } else this.pick(key, cx); }).size_full())
        .child(Scrollbar.vertical("work-" + this.view).absolute().inset_0()));
  }

  /** A Markdown file as it reads. Links to other files of the folder open here. */
  page(t) {
    const from = this.pickd;
    return div().id("md-" + from).w_full().flex_1().min_h(0).overflow_y_scrollbar().child(div().w_full().max_w(860).px(24).py(18).text_size(14).text_color(t.foreground)
      .child(TextView.markdown("md-text-" + from, this.md).raw_html(false).selectable(true).on_link_click((url, cx) => {
        if (/^https?:/i.test(url)) return cx.open_url(url);
        const path = linked(from, url); if (path && path !== from && this.paths.includes(path)) { for (const d of above(path)) this.open.add(d); this.pick(path, cx); }
      })));
  }

  /** The chosen file on the right. */
  sheet(t) {
    const f = this.files.find((x) => x.path === this.pickd), size = settings().font_size ?? 12, h = Math.ceil(size * 1.75), ch = size * 0.64, num = Math.ceil(5 * ch), at = this.pickd?.lastIndexOf("/") ?? -1;
    const line = (x) => (x.kind === "@" ? h_flex().w_full().h(h).pl(num * 2 + 26).items_center().bg(t.raised).text_color(t.dim).child(x.text)
      : h_flex().w_full().h(h).items_center().when(x.kind === "+", (el) => el.bg(MARK.A + "1f")).when(x.kind === "-", (el) => el.bg(MARK.D + "1f"))
        .children([x.old, x.now].map((n) => div().w(num).flex_none().text_right().text_color(t.dim).child(n == null ? "" : String(n))))
        .child(div().w(26).flex_none().text_center().text_color(MARK[x.kind === "+" ? "A" : "D"]).child(x.kind === " " ? "" : x.kind === "-" ? "−" : "+")).child(div().flex_1().whitespace_nowrap().child(x.text)));
    const button = (id) => h_flex().id(id).h(24).px(9).items_center().flex_none().rounded(6).border(1).border_color(t.input).text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground));
    return v_flex().flex_1().min_w(0).h_full()
      .when(!!this.pickd, (el) => el.child(h_flex().w_full().h(36).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(h_flex().flex_1().min_w(0).text_size(12.8).child(div().min_w(0).truncate().text_color(t.dim).child(at < 0 ? "" : this.pickd.slice(0, at + 1))).child(div().flex_none().text_color(t.foreground).child(this.pickd.slice(at + 1))))
        .when(!!f, (x) => x.child(div().flex_none().text_size(12).text_color(MARK[f.mark] ?? t.muted).child(SAY[f.mark] ?? "")))
        .when(this.md !== null, (x) => x.child(button("raw").on_click((_e, cx) => { this.raw = !this.raw; cx.notify(); }).child(this.raw ? "Preview" : "Source")))
        .when(!!f && f.mark !== "D", (x) => x.child(button("other")
          .on_click(() => { if (this.view === "changes") { jump.file = this.pickd; go("files"); } else go("changes"); }).child(this.view === "changes" ? "Whole file" : "See changes")))))
      .child(!this.pickd || this.said ? div().flex_1().p(16).text_size(12.8).text_color(t.dim).child(this.said || (this.view === "files" ? "Choose a file on the left." : ""))
        : this.md !== null && !this.raw ? this.page(t) : this.view === "files" ? (this.code ? Editor.new(this.code).font_family(settings().font_family ?? "JetBrains Mono").text_size(size).flex_1().min_h(0) : div().flex_1())
          : div().relative().w_full().flex_1().min_h(0).font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
            .child(div().id("diff-x").size_full().overflow_x_scrollbar().child(div().w_full().min_w(this.wide * ch + num * 2 + 50).h_full()
              .child(v_virtual_list("work-diff", this.rows.length, h, (i) => String(i), (r) => this.rows.slice(r.start, r.end).map(line)).size_full())))
            .child(Scrollbar.vertical("work-diff").viewport_from_layout().absolute().inset_0()))
      .when(this.view === "changes" && this.rows.length >= LINES, (el) => el.child(div().flex_none().px(14).py(5).text_size(12).text_color(t.dim).child(`Only the first ${LINES} lines are shown.`)));
  }

  render(cx) {
    if (this.bar) { const p = this.pane(); return this.strip(theme(), [p?.cwd?.split("/").pop(), p?.branch]); }
    if (!this.view) { this.sync(cx); return div().size_full(); }
    const t = theme(), can = !!this.message.value().trim() && !this.committing, none = this.view === "changes" ? !this.files.length : !this.paths.length;
    const W = Math.round(Math.max(180, Math.min(320, ((this.width ?? 900) / settings().zoom) * 0.3)));
    return v_flex().id("work").track_focus(this.handle).size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).on_size_change((s, cx) => { if (s.width !== this.width) { this.width = s.width; cx.notify(); } })
      .on_key_down((e, cx) => { if (e.key === "escape") go("terminal"); else if (SPECIAL[this.view]) { if (this.view === "comments" && (e.key === "down" || e.key === "up")) comments.step(this, e.key === "down" ? 1 : -1, cx); } else if (e.key === "down" || e.key === "up") this.step(e.key === "down" ? 1 : -1, cx); })
      .child(this.view === "comments" ? this.strip(t, [this.pr && `PR #${this.pr.number}`, this.pr?.branch], comments.tools(this, t)) : this.view === "helper" ? this.strip(t, helper.note(this), helper.tools(this, t, () => go("terminal"))) : this.header(t))
      .child(SPECIAL[this.view] ? SPECIAL[this.view].body(this, t, W) : this.error || (none && this.view === "changes") ? div().flex_1().p(18).text_size(13).text_color(t.dim).child(this.error || (!this.loaded ? "Looking…" : this.base && this.scope === "now" ? "Everything is committed. Whole branch shows what was." : "Nothing has changed."))
        : h_flex().w_full().flex_1().min_h(0).items_start().child(this.side(t, W)).child(this.sheet(t)))
      .when(this.view === "changes" && this.scope === "now" && this.files.length > 0, (el) => el.child(h_flex().w_full().flex_none().p(8).gap(8).items_center().border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).child(Input.new(this.message).h(30).px(10).rounded(7).border(1).border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground)))
        .when(!!this.note, (x) => x.child(div().max_w(300).truncate().text_size(12).text_color(t.muted).child(this.note)))
        .child(h_flex().id("commit").h(30).px(12).items_center().flex_none().rounded(7).bg(can ? t.solid : t.raised).text_color(can ? t.solid_foreground : t.dim).text_size(12.5).when(can, (x) => x.cursor_pointer().on_click((_e, cx) => this.commit(cx))).child(this.committing ? "Committing…" : `Commit all ${this.files.length}`))));
  }
}
