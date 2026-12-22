// Your open tasks. Pick one and the New agent dialog opens with it written in, in the folder used last for that project.
// Works in any layout with mod.open {"name":"coffee-bar-tasks"}, beside coffee-bar-new. Props, all optional: { tracker, agents: { task key: terminal } }.
// Asana needs a personal access token in ~/.config/coffee-bar/asana-token, GitHub the gh command. For Jira and Linear, paste a link.
// Setting, optional, in ~/.config/coffee-bar/settings.json: { "tasks": { "start": "your own first message, with {url} and {name}" } }.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, props, closeOverlay, openOverlay, theme, readTextFile, writeTextFile, home, shared, setShared, layoutOptions, window, checking } from "herdr";
import { START, NAMES, API, FIELDS, ISSUES, fromAsana, fromGitHub, order, sift, pasted, dueSays, fill } from "./tasks.js";

const KEPT = "coffee-bar.tasks"; // shared key: { folders: { "tracker:project": { machine, folder } } }, written by coffee-bar-new
const TONE = { bad: "#f08a70", wait: "#dcbf7c" };

export default class CoffeeBarTasks extends View {
  init(_props, cx) {
    this.list = null; this.error = ""; this.needs = false; this.busy = false; this.start = START;
    this.tracker = props()?.tracker ?? layoutOptions().tracker;
    this.search = InputState.new({ placeholder: "Search, or paste the link of any task" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.search.on("submit", (_e, cx) => { const all = this.found(); if (all.length === 1) this.pick(all[0], cx); });
    this.token = InputState.new({ placeholder: "Paste the token here" }); this.token.set_masked(true);
    this.token.on("submit", (_e, cx) => this.save(cx));
    this.handle = cx.focus_handle(); this.search.focus();
    if (checking()) return;
    cx.spawn(async (cx) => { await this.load(); cx.notify(); });
  }

  get file() { return `${home()}/.config/coffee-bar/asana-token`; }

  async load() {
    try { this.start = JSON.parse((await readTextFile(`${home()}/.config/coffee-bar/settings.json`)) ?? "{}").tasks?.start || START; } catch { /* the default will do */ }
    if (this.tracker === "asana") {
      const token = (await readTextFile(this.file).catch(() => null))?.trim();
      if (!token) { this.needs = true; return; }
      try { this.list = order(await this.asana(token)); } catch (e) { this.needs = e.message === "401"; this.error = this.needs ? "Asana didn't accept the saved token." : "Couldn't ask Asana. Check your connection."; }
    } else if (this.tracker === "github") {
      try { const r = await exec("gh", ISSUES, { timeout: 30000 }); if (r.code !== 0) throw new Error(r.stderr); this.list = order(fromGitHub(r.stdout)); } catch { this.error = "Couldn't ask GitHub. This needs the gh command, signed in."; }
    }
  }

  async get(token, path) {
    const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).data;
  }
  async asana(token) {
    const me = await this.get(token, "/users/me?opt_fields=workspaces.gid"), all = await Promise.all(me.workspaces.map((w) => this.get(token, `/tasks?assignee=me&workspace=${w.gid}&completed_since=now&limit=100&opt_fields=${FIELDS}`)));
    return fromAsana(all.flat());
  }

  /** Tries the token first, and keeps it only if Asana takes it. Readable only by the person. */
  save(cx) {
    const token = this.token.value().trim();
    if (!token || this.busy) return;
    this.busy = true; this.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.list = order(await this.asana(token));
        const made = await exec("sh", ["-c", 'umask 077; mkdir -p "$(dirname "$1")" && touch "$1" && chmod 600 "$1"', "sh", this.file]);
        if (made.code !== 0) throw new Error("save");
        await writeTextFile(this.file, token + "\n", (await readTextFile(this.file)) ?? null);
        await exec("chmod", ["600", this.file]);
        this.needs = false; this.token.set_value(""); this.search.focus();
      } catch (e) { this.error = e.message === "401" ? "Asana didn't accept that token." : this.list ? "The token works, but it couldn't be saved." : "Couldn't ask Asana. Check your connection."; if (this.list) this.needs = false; }
      this.busy = false; cx.notify();
    });
  }

  found() { const link = pasted(this.search.value()); return link ? [this.list?.find((x) => x.url === link.url) ?? link] : sift(this.list ?? [], this.search.value()); }

  /** To the agent already on it, or to New agent with the task written in. */
  pick(x) {
    const there = props()?.agents?.[x.key], place = x.place ? `${this.tracker}:${x.place}` : null, last = place ? shared(KEPT)?.folders?.[place] : null;
    closeOverlay(props()?.overlay);
    if (there) return run("agent.focus", { terminal: there });
    openOverlay({ mod: "coffee-bar-new", kind: "dialog", width: 540, props: { title: x.name || "New agent on a task", task: fill(this.start, x), remember: place, ...(last ?? {}) } });
  }

  open(url) { if (/^https:\/\//.test(url)) exec(window()?.platform === "macos" ? "open" : window()?.platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {}); }

  render(_cx) {
    const t = theme(), text = this.search.value(), found = this.found(), name = NAMES[this.tracker], lists = ["asana", "github"].includes(this.tracker);
    const none = (words) => div().px(10).py(8).text_size(12.5).text_color(t.dim).child(words);
    const button = (id, label, click) => h_flex().id(id).h(26).px(10).items_center().flex_none().rounded(7).border(1).border_color(t.input).bg(t.raised).text_size(12).text_color(t.foreground).cursor_pointer().hover((x) => x.bg(t.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); click(cx); }).child(label);
    const field = (state) => Input.new(state).h(34).px(10).rounded(8).border(1).border_color(t.input).bg(t.background).text_size(12.8).text_color(t.foreground);
    const row = (x) => { const due = dueSays(x.due), there = props()?.agents?.[x.key];
      return h_flex().id("t-" + x.key).w_full().px(10).py(7).gap(12).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Open the task").on_click(() => this.open(x.url))
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().w_full().truncate().text_size(13).text_color(t.foreground).child(x.name || x.url))
          .child(h_flex().w_full().gap(6).text_size(11.5).text_color(t.dim).child(div().min_w(0).truncate().child(x.name ? `${x.place || "No project"}${x.number ? ` #${x.number}` : ""}` : "From the link you pasted")).when(!!due, (el) => el.child(div().flex_none().text_color(TONE[due[1]] ?? t.dim).child(due[0])))))
        .child(button("b-" + x.key, there ? "Go to agent" : "Start agent", () => this.pick(x))); };
    return v_flex().id("tasks").track_focus(this.handle).on_key_down((e) => { if (e.key === "escape") closeOverlay(props()?.overlay); }).size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground)
      .child(h_flex().w_full().flex_none().gap(8).items_center().child(div().text_size(15).font_semibold().child(name ? `Your ${name} tasks` : "Start from a task"))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(this.error ? TONE.bad : t.dim).child(this.error)))
      .child(div().w_full().flex_none().child(field(this.search)))
      .when(this.needs && !pasted(text), (el) => el.child(v_flex().w_full().flex_none().p(14).gap(10).rounded(8).bg(t.raised)
        .child(div().text_size(13).child("To list your tasks, Asana needs a personal access token. You make it once; it's kept on this computer only."))
        .child(h_flex().w_full().gap(8).items_center().child(button("make", "1. Create one on Asana", () => this.open("https://app.asana.com/0/my-apps"))).child(div().flex_1().min_w(0).child(field(this.token))).child(button("save", this.busy ? "Checking…" : "2. Save", (cx) => this.save(cx))))
        .child(div().text_size(12).text_color(t.dim).child("Without one, paste a task's link above."))))
      .child(v_flex().id("list").w_full().flex_1().min_h(0).overflow_y_scrollbar().border_t(1).border_color(t.border).pt(6).children(found.map(row))
        .when(!found.length && !this.needs && !this.error, (el) => el.child(none(!name ? "Choose where your tasks are in Settings > Look > Tasks, or paste a task's link above." : !lists ? `${name} can't be listed yet. Paste a task's link above and an agent starts from it.` : !this.list ? `Asking ${name}…` : text.trim() ? "None match." : "Nothing assigned to you. Enjoy your coffee.")))
        .when(!text.trim() && (this.list?.length ?? 0) >= 100, (el) => el.child(none("Only the first 100 of each workspace are shown."))));
  }
}
