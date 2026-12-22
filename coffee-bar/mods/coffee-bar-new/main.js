// Starts an agent: on which device, which one, in which folder, afresh or from an earlier session, and its first task.
// Props, all optional: { title, task: its first message, machine, folder, remember: a name to keep the folder under }.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, props, closeOverlay, theme, spaces, panes, machines, knownAgents, exec, home, pickFolder, shared, setShared, checking, readTextFile, appHome, terminals } from "herdr";
import { expand, tilde, base, parent, lookIn, isPath, offer } from "./folders.js";

const LAST = "coffee-bar.new"; // shared key: per device, the agent and folders used last
const ROW = 30, SHOWN = 4;
const since = (ms) => { const m = Math.floor(ms / 6e4); return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };
const LIST = 'cd -- "$1" && ls -1Ap | grep "/$" | head -500';

export default class CoffeeBarNew extends View {
  init(_props, cx) {
    const pane = panes().find((p) => p.focused), space = spaces().find((s) => s.active);
    this.machine = space?.machine ?? null;
    this.homes = { "": home() };
    this.agents = {};  // device -> what can be started there, or "failed"
    this.dirs = {};    // device -> folder -> its subfolders
    this.asking = new Set();
    this.error = "";
    this.at = -1;      // the highlighted folder, -1 for none
    this.query = "";   // what the list answers; choosing a folder leaves it alone
    this.sessions = {}; // "device:folder" -> its Claude Code sessions, or "failed"
    this.session = null; // the one to continue, null to start afresh
    this.folder = InputState.new({ placeholder: "Search, or type a path" });
    this.task = InputState.new({ placeholder: "Optional" });
    this.folder.on("change", (_e, cx) => {
      const text = this.folder.value();
      if (text === this.chosen) return;
      this.chosen = null; this.query = text; this.at = text.trim() ? 0 : -1; this.error = ""; this.session = null;
      this.fetch(cx); cx.notify();
    });
    this.folder.on("submit", (_e, cx) => { const row = this.rows()[this.at]; if (row && !this.chosen) this.choose(row, cx); else this.start(cx); });
    this.task.on("submit", (_e, cx) => this.start(cx));
    this.handle = cx.focus_handle();
    if (checking()) return;
    const p = props() ?? {}, there = p.folder && machines().some((m) => m.name === (p.machine ?? null) && (!m.name || m.layout === "ready")); // a device that's off now can't be used
    if (p.task) this.task.set_value(p.task);
    if (there) this.use(p.machine ?? null, cx, p.folder); else this.use(this.machine, cx, pane?.cwd ?? space?.folder);
    this.folder.focus();
    cx.timer.after(300, () => this.folder.focus());
  }

  get on() { return this.machine ?? ""; }
  get home() { return this.homes[this.on] ?? null; }
  last() { return shared(LAST)?.[this.on] ?? {}; }

  /** Switches to a device, with a folder that exists there. */
  use(machine, cx, folder) {
    this.machine = machine; this.error = ""; this.query = ""; this.at = -1; this.agent = this.last().agent ?? "claude"; this.chrome = !!this.last().chrome;
    this.set(folder || this.recent()[0] || "~");
    this.fetch(cx);
  }

  set(path) {
    this.chosen = tilde(path, this.home); this.session = null;
    this.folder.set_value(this.chosen);
    this.folder.set_selected_range({ start: 0, end: this.chosen.length });
  }

  choose(path, cx) { this.set(path); this.error = ""; this.at = this.rows().indexOf(path); this.fetch(cx); this.folder.focus(); cx.notify(); }

  /** Folders used on this device: started here, then those of open spaces and panes. */
  recent() {
    const mine = spaces().filter((s) => s.machine === this.machine), ids = new Set(mine.flatMap((s) => s.tabs.map((t) => t.id)));
    const open = [...panes().filter((p) => ids.has(p.tab)).map((p) => p.cwd), ...mine.map((s) => s.folder)];
    return [...new Set([...(this.last().folders ?? []), ...open].filter((p) => p?.startsWith("/")))];
  }

  rows() { return offer(this.query, this.recent(), this.dirs[this.on] ?? {}, this.home); }

  /** Asks the device for what isn't known yet. */
  fetch(cx) {
    const machine = this.machine, on = this.on;
    const once = (key, job) => {
      if (this.asking.has(key)) return;
      this.asking.add(key);
      cx.spawn(async (cx) => { try { await job(); } catch { this.asking.delete(key); } cx.notify(); });
    };
    if (!this.homes[on]) once("home:" + on, async () => {
      const r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine, timeout: 10000 });
      if (r.stdout.startsWith("/")) { this.homes[on] = r.stdout; if (this.on === on) { if (this.chosen?.startsWith("/")) this.set(this.chosen); this.fetch(cx); } }
    });
    once("agents:" + on, async () => { try { this.agents[on] = (await knownAgents({ on: machine })).filter((a) => a.installed); } catch (e) { this.agents[on] = "failed"; throw e; } });
    const folder = this.chosen && expand(this.chosen, this.home);
    if (folder) once(`sessions:${on}:${folder}`, async () => {
      const key = `${on}:${folder}`;
      try { this.sessions[key] = await this.python(machine, ["list", folder]); } catch (e) { this.sessions[key] = "failed"; throw e; }
    });
    const want = isPath(this.query.trim()) ? [lookIn(this.query, this.home)] : this.recent().map(parent).slice(0, 8);
    for (const dir of new Set(want.filter(Boolean))) once(`dir:${on}:${dir}`, async () => {
      const r = await exec("sh", ["-c", LIST, "sh", dir], { on: machine, timeout: 10000 });
      this.dirs[on] = { ...this.dirs[on], [dir]: r.stdout.split("\n").filter(Boolean).map((n) => n.slice(0, -1)) };
    });
  }

  /** Runs sessions.py on a device and gives back what it printed. */
  async python(machine, args) {
    this.script ??= await readTextFile(`${appHome()}/mods/coffee-bar-new/sessions.py`);
    const r = await exec("python3", ["-c", this.script, ...args], { on: machine, timeout: 20000 });
    if (r.code !== 0) throw new Error(r.stderr);
    return JSON.parse(r.stdout);
  }

  /** The Herdr terminal that already has a session open, if one does. */
  open(s) { const id = s?.terminal && (this.machine ? `${this.machine}/${s.terminal}` : s.terminal); return id && terminals().some((x) => x.address === id && (!x.state || x.state === "live")) ? id : null; }

  /** What the main button will do, and a word about it. */
  plan(space, full) {
    const s = this.session, where = space ? `Opens as a new tab in ${space.name}` : full ? "Opens in a new space" : "";
    if (!s) return ["Start", where];
    if (this.open(s)) return ["Go to it", "Already open in Herdr."];
    if (!s.pid) return ["Resume", where];
    const there = s.app ? "in the Claude app" : "in the other terminal";
    return s.busy ? ["Stop and move", `It's working ${there} now. Moving it stops that.`] : ["Move here", `Closes it ${there}, then opens it here.`];
  }

  picked() { const all = this.agents[this.on]; return Array.isArray(all) ? all.find((a) => a.key === this.agent) ?? all[0] : null; }
  /** An open space for that folder takes the agent as a new tab. */
  space(folder) { return spaces().find((s) => s.machine === this.machine && s.folder === folder); }
  device() { return this.machine ?? "this computer"; }

  start(cx) {
    const agent = this.picked(), folder = expand(this.folder.value(), this.home), machine = this.machine, on = this.on, first = this.task.value().trim(), s = this.session, there = this.open(s);
    if (this.busy) return;
    if (there) { closeOverlay(props()?.overlay); return run("agent.focus", { terminal: there }); }
    this.error = !agent ? "No agent to start on this device." : !folder ? "Choose a folder from the list, or type a path that starts with / or ~." : "";
    if (this.error) return cx.notify();
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", ["-c", 'test -d "$1"', "sh", folder], { on: machine, timeout: 10000 });
        if (r.code !== 0) this.error = `There's no folder ${tilde(folder, this.homes[on])} on ${this.device()}.`;
        else if (s?.pid) {
          // Two programs writing to one session would garble it: go on only once the other has ended.
          const end = await this.python(machine, ["close", String(s.pid), s.id]);
          if (end !== "closed") this.error = "It's still open there. Close it yourself, then try again.";
        } else if (s) {
          const list = await this.python(machine, ["list", folder]), fresh = list.find((x) => x.id === s.id);
          this.sessions[`${on}:${folder}`] = list;
          if (fresh?.pid) { this.session = fresh; this.error = "It has just been opened somewhere else. Press again to move it."; }
        }
      } catch { this.error = `Couldn't reach ${this.device()}.`; }
      this.busy = false;
      if (this.error) return cx.notify();
      const old = shared(LAST) ?? {};
      setShared(LAST, { ...old, [on]: { agent: agent.key, chrome: this.chrome, folders: [folder, ...(old[on]?.folders ?? []).filter((f) => f !== folder)].slice(0, 8) } });
      const under = props()?.remember, kept = shared("coffee-bar.tasks") ?? {};
      if (under) setShared("coffee-bar.tasks", { ...kept, folders: { ...kept.folders, [under]: { machine, folder } } });
      const what = { folder, argv: [...agent.run, ...(agent.key === "claude" && this.chrome ? ["--chrome"] : []), ...(s ? ["--resume", s.id] : [])], ...(first ? { task: first } : {}) }, space = this.space(folder);
      closeOverlay(props()?.overlay);
      if (space) run("tab.new", { space: space.id, ...what }); else run("space.new", { machine: on, ...what });
    });
  }

  browse(cx) {
    cx.spawn(async (cx) => { const path = await pickFolder({ prompt: "Choose" }).catch(() => null); if (path && !this.machine) this.choose(path, cx); });
  }

  key(e, cx) {
    const n = this.rows().length;
    if (e.key === "escape") return closeOverlay(props()?.overlay);
    if (!n || (e.key !== "down" && e.key !== "up")) return;
    this.at = e.key === "down" ? (this.at + 1) % n : (Math.max(this.at, 0) + n - 1) % n;
    this.set(this.rows()[this.at]);
    this.fetch(cx); cx.notify();
  }

  /** The folder's earlier sessions, under "New session". */
  history(t, full) {
    const all = this.sessions[`${this.on}:${full}`], list = Array.isArray(all) ? all : [], now = Date.now();
    const row = (id, on, title, note, loud, click) => h_flex().id(id).w_full().h(ROW).flex_none().px(10).gap(10).items_center().rounded(7).cursor_pointer().when(on, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(click)
      .child(div().flex_1().min_w(0).truncate().text_size(12.8).text_color(on ? t.foreground : t.muted).child(title)).child(div().flex_none().text_size(11.5).text_color(loud ? t.accent : t.dim).child(note));
    const note = (s) => (this.open(s) ? "open in Herdr" : s.pid ? `${s.busy ? "working" : "open"} in ${s.app ? "the Claude app" : "a terminal"}` : `${s.app ? "Claude app, " : ""}${since(now - s.when)}`);
    return v_flex().id("sessions").w_full().h(ROW * SHOWN).overflow_y_scrollbar()
      .child(row("s-new", !this.session, "New session", "", false, (_e, cx) => { this.session = null; this.error = ""; cx.notify(); }))
      .children(list.map((s) => row("s-" + s.id, this.session?.id === s.id, s.title, note(s), !!s.pid, (_e, cx) => { this.session = s; this.error = ""; cx.notify(); })))
      .when(!list.length, (el) => el.child(div().px(10).pt(6).text_size(12.5).text_color(t.dim).child(all === "failed" ? "Couldn't read the earlier sessions there." : all ? "No earlier sessions in this folder." : full && this.chosen ? "Looking for earlier sessions…" : "Choose a folder to see its sessions.")));
  }

  chip(id, label, on, t, click, { icon, off } = {}) {
    return h_flex().id(id).h(30).px(11).gap(7).items_center().flex_none().rounded(8).border(1).text_size(12.5)
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : t.popover).text_color(off ? t.dim : on ? t.foreground : t.muted)
      .when(!off, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_click(click))
      .when(!!icon, (el) => el.child(icon)).child(label);
  }

  render(_cx) {
    const t = theme(), rows = this.rows(), agents = this.agents[this.on], now = this.picked(), full = expand(this.folder.value(), this.home), space = full && this.space(full), [verb, word] = this.plan(space, full);
    const devices = machines().filter((m, i, all) => all.findIndex((x) => x.name === m.name) === i);
    const label = (text) => div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child(text);
    const field = (state) => Input.new(state).h(34).px(10).rounded(8).border(1).border_color(t.input).bg(t.background).text_size(12.8).text_color(t.foreground);
    const button = (id, text, main, click) => h_flex().id(id).h(32).px(14).items_center().flex_none().rounded(8).border(1).border_color(main ? t.solid : t.input).bg(main ? t.solid : t.raised)
      .text_color(main ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer().hover((x) => x.opacity(0.88)).on_click(click).child(text);
    const looking = !rows.length && (this.query.trim() ? "No folder like that yet. A path can start with / or ~." : "Search, or type a path that starts with / or ~.");
    const top = Math.max(0, Math.min(this.at - SHOWN + 2, rows.length - SHOWN)); // the highlighted one always among them
    return v_flex().id("new-agent").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(div().w_full().truncate().text_size(15).font_semibold().child(props()?.title || "New agent"))
      .when(devices.length > 1, (el) => el.child(label("Device")).child(h_flex().flex_wrap().gap(6).children(devices.map((m) => {
        const off = !!m.name && m.layout !== "ready";
        return this.chip("d-" + (m.name ?? ""), (m.name ?? "This computer") + (off ? (m.layout === "loading" ? " (connecting)" : " (offline)") : ""), m.name === this.machine, t, (_e, cx) => { if (m.name !== this.machine) { this.use(m.name, cx); cx.notify(); } }, { off });
      }))))
      .child(label("Agent")).child(h_flex().flex_wrap().gap(6).min_h(30).items_center()
        .children(Array.isArray(agents) ? agents.map((a) => this.chip("a-" + a.key, a.name, a.key === now?.key, t, (_e, cx) => { this.agent = a.key; this.session = null; cx.notify(); },
          { icon: a.icon ? (a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14)) : null })) : [])
        .when(!Array.isArray(agents) || !agents.length, (el) => el.child(div().text_size(12.5).text_color(t.dim).child(agents === "failed" ? "Couldn't check what's installed there." : agents ? "No known agent is installed there." : "Checking what's installed…"))))
      .when(now?.key === "claude", (el) => el.child(h_flex().id("chrome").pt(10).gap(8).items_center().cursor_pointer().on_click((_e, cx) => { this.chrome = !this.chrome; cx.notify(); })
        .child(div().size(16).flex_none().flex().items_center().justify_center().rounded(4).border(1).border_color(this.chrome ? t.solid : t.input).bg(this.chrome ? t.solid : t.background).when(this.chrome, (x) => x.child(svg("mods/workspace-chrome/check.svg").size(11).text_color(t.solid_foreground))))
        .child(div().text_size(12.5).text_color(this.chrome ? t.foreground : t.muted).child("Let it use Chrome")).child(div().text_size(11.5).text_color(t.dim).child("needs the Claude in Chrome extension"))))
      .child(label("Folder")).child(h_flex().w_full().gap(8).items_center().child(div().flex_1().min_w(0).child(field(this.folder))).when(!this.machine, (el) => el.child(button("browse", "Browse…", false, (_e, cx) => this.browse(cx)))))
      .child(v_flex().w_full().h(ROW * SHOWN + 6).pt(6).overflow_hidden()
        .children(rows.slice(top, top + SHOWN).map((path) => h_flex().id("f-" + path).w_full().h(ROW).px(10).gap(8).items_center().rounded(7).cursor_pointer().when(path === rows[this.at] || path === full, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover))
          .on_click((_e, cx) => this.choose(path, cx)).child(div().flex_none().text_size(12.8).child(base(path)))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(tilde(parent(path), this.home)))))
        .when(!!looking, (el) => el.child(div().px(10).pt(6).text_size(12.5).text_color(t.dim).child(looking))))
      .when(now?.key === "claude", (el) => el.child(label("Session")).child(this.history(t, full)))
      .child(label(this.session ? "Next message" : "First task")).child(field(this.task))
      .child(h_flex().pt(18).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(12).text_color(this.error ? t.blocked ?? "#ff7a5c" : t.dim).child(this.error || word))
        .child(button("cancel", "Cancel", false, () => closeOverlay(props()?.overlay)))
        .child(button("start", this.busy ? "One moment…" : verb, true, (_e, cx) => this.start(cx))));
  }
}
