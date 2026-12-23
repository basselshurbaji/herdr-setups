// Search in the project, as in a JetBrains editor: files by name, text, recent files. Opened by coffee-bar-work, which shows what is chosen.
// Props: { mode, cwd, on, only }: the kind to begin with, the folder and its device, and one file to stay in.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { run, props, closeOverlay, theme, settings, readTextFile, shared, setShared, checking } from "herdr";
import { exec } from "./computer.js";
import { MODES, MAX, lineOf, files, grepArgs, plainArgs, marker, hits, recents, parts, around } from "./find.js";

const ROW = 27, LINE = 20, SHOWN = 13, ROOM = 2000000;
const kept = (globalThis.coffeeBarFind ??= { text: "", opts: {}, mask: "" }); // the next search begins where this one ended
const ASK = { files: "File name, or name:line", text: "Text in files", recent: "Recent files" };

export default class CoffeeBarFind extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.mode = p.mode ?? "files"; this.only = p.only ?? null; this.rows = []; this.at = 0; this.said = ""; this.paths = null; this.turn = 0; this.texts = {}; this.opts = { ...kept.opts };
    this.input = InputState.new({ placeholder: "Search" }); this.mask = InputState.new({ placeholder: "Only in, like *.js or !test" });
    this.list = VirtualListScrollHandle.new(); this.handle = cx.focus_handle();
    if (checking()) return;
    this.mask.set_value(kept.mask);
    if (this.mode !== "recent") { this.input.set_value(kept.text); this.input.set_selected_range({ start: 0, end: kept.text.length }); }
    this.input.on("change", (_e, cx) => { if (this.mode !== "recent") kept.text = this.input.value(); this.look(cx, 130); });
    this.mask.on("change", (_e, cx) => { kept.mask = this.mask.value(); this.look(cx, 250); });
    for (const i of [this.input, this.mask]) i.on("submit", (_e, cx) => this.open(cx));
    this.input.focus(); cx.timer.after(200, () => { if (!this.touched) this.input.focus(); });
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", ["-c", 'git rev-parse --show-toplevel 2>/dev/null || { [ "$PWD" = "$HOME" ] || [ "$PWD" = / ] && echo "~" || { echo; pwd; }; }'], { cwd: p.cwd, on: p.on, timeout: 10000 }), out = r.stdout.replace(/\n$/, "");
        if (!p.cwd || out === "~") { this.said = "Go to an agent or terminal in a project first. The whole home folder is too much to search."; this.off = true; return cx.notify(); }
        this.git = !out.startsWith("\n"); this.root = out.trim();
      } catch { this.said = "Couldn't read this folder."; this.off = true; return cx.notify(); }
      this.look(cx, 0);
    });
  }

  ask(cmd, args) { return exec(cmd, args, { cwd: this.root, on: props()?.on, timeout: 30000 }); }
  /** Output cut off at a size, so a search for "e" stays quick. */
  async short(cmd, args) { const r = await this.ask("sh", ["-c", `"$@" | head -c ${ROOM}`, "sh", cmd, ...args]); return { ...r, cut: r.stdout.length >= ROOM * 0.9 }; }

  async names() {
    if (this.paths) return;
    if (!this.git) { this.changed = []; const r = await this.short("find", [".", "-type", "f", "-not", "-path", "*/.*", "-not", "-path", "*/node_modules/*"]); this.paths = r.stdout.split("\n").filter(Boolean).map((x) => x.slice(2)); return; }
    const [all, gone, now] = await Promise.all([["ls-files", "-co", "--exclude-standard", "-z"], ["ls-files", "-d", "-z"], ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]].map((a) => this.ask("git", a)));
    const none = new Set(gone.stdout.split("\0"));
    this.changed = now.stdout.split("\0").filter(Boolean).map((x) => x.slice(3)); this.paths = [...new Set(all.stdout.split("\0"))].filter((x) => x && !none.has(x));
  }

  /** Searches once typing pauses; an answer that comes late is dropped. */
  look(cx, wait) {
    const turn = ++this.turn; if (this.off || !this.root) return;
    cx.timer.after(wait, (cx) => { if (turn === this.turn) cx.spawn(async (cx) => {
      let got; try { got = await this.search(); } catch { got = { rows: [], said: "The search didn't finish. Try something more specific." }; }
      if (turn !== this.turn) return;
      this.rows = got.rows; this.said = got.said ?? ""; this.at = 0; if (this.rows.length) this.list.scroll_to_item(0); this.peek(cx); cx.notify();
    }); });
  }

  async search() {
    const text = this.input.value(), q = text.trim(), none = (rows) => ({ rows, said: rows.length ? "" : "Nothing found." });
    if (this.mode === "files" || this.mode === "recent") {
      await this.names(); const lately = shared("coffee-bar.recent")?.[`${props()?.on ?? ""}:${this.root}`] ?? [];
      if (this.mode === "recent") { const rows = recents(lately, this.changed, this.paths, q); return { rows, said: rows.length ? "" : q ? "Nothing found." : "No files opened here yet, and none with changes." }; }
      return q ? none(files(q, this.paths, lately)) : { rows: recents(lately, this.changed, this.paths, "") , said: "" };
    }
    if (q.length < 2) return { rows: [], said: "Type at least 2 characters." };
    const o = { ...this.opts, mask: this.mask.value(), only: this.only }, mark = marker(text, o);
    let r = this.git ? await this.short("git", grepArgs(text, o)) : await this.short("grep", plainArgs(text, o));
    if (/pcre/i.test(r.stderr)) r = await this.short("git", grepArgs(text, o, "-E"));
    if (!r.stdout && o.regex && r.stderr.trim()) return { rows: [], said: "That pattern isn't complete yet." };
    const all = hits(r.stdout, mark, r.cut); this.total = `${all.length}${r.cut ? "+" : ""}`;
    return none(all.slice(0, MAX));
  }

  /** Reads the chosen file for the preview. */
  peek(cx) {
    const x = this.rows[this.at]; if (!x || this.texts[x.path] !== undefined) return;
    this.texts[x.path] = null;
    cx.spawn(async (cx) => { let t; try { t = await readTextFile(`${this.root}/${x.path}`, { on: props()?.on }); } catch {} this.texts[x.path] = t && !t.includes("\0") ? t : ""; cx.notify(); });
  }

  open(cx) {
    const x = this.rows[this.at]; if (!x) return;
    setShared("coffee-bar.open", { file: x.path, line: x.line ?? (this.mode === "files" ? lineOf(this.input.value()).line : null), col: x.col ?? 0, len: x.len ?? 0 });
    run("coffee-bar-work.open"); closeOverlay(props()?.overlay);
  }

  to(mode, cx) {
    if (mode === this.mode) return;
    if (this.mode === "recent" && !this.input.value()) this.input.set_value(kept.text);
    this.mode = mode; this.rows = []; this.said = ""; this.input.focus(); this.look(cx, 0); cx.notify();
  }

  key(e, cx) {
    const n = this.rows.length, step = { down: 1, up: -1, pagedown: 10, pageup: -10 }[e.key];
    if (e.key === "escape") return closeOverlay(props()?.overlay);
    if (e.key === "tab") { const i = MODES.findIndex(([id]) => id === this.mode); cx.stop_propagation(); return this.to(MODES[(i + (e.shift || e.modifiers?.shift ? MODES.length - 1 : 1)) % MODES.length][0], cx); }
    if (!step || !n) return;
    this.at = Math.abs(step) === 1 ? (this.at + step + n) % n : Math.max(0, Math.min(n - 1, this.at + step));
    this.list.scroll_to_item(this.at, "center"); this.peek(cx); cx.notify();
  }

  row(x, i, t) {
    const at = x.path.lastIndexOf("/"), name = x.path.slice(at + 1), dir = at < 0 ? "" : x.path.slice(0, at);
    const el = h_flex().w_full().h(ROW).px(10).gap(10).items_center().rounded(6).cursor_pointer().text_size(12.8).when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover));
    if (this.mode === "text") return el.child(this.code(x.text, x.col, x.len, t).flex_1()).child(div().flex_none().max_w(280).truncate().text_size(11.5).text_color(t.dim).child(`${name}:${x.line}`));
    return el.child(div().flex_none().max_w(360).truncate().text_color(t.foreground).child(name)).child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(dir)).when(!!x.note, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.accent).child(x.note)));
  }

  code(text, col, len, t) {
    const [a, b, c] = parts(text, col, len);
    return h_flex().min_w(0).overflow_hidden().whitespace_nowrap().font_family(settings().font_family ?? "JetBrains Mono").text_size(12).text_color(t.muted)
      .child(div().flex_none().child(a)).when(!!b, (el) => el.child(div().flex_none().rounded(3).bg(t.accent + "40").text_color(t.foreground).child(b))).child(div().flex_none().child(c));
  }

  preview(t) {
    const x = this.rows[this.at], text = x && this.texts[x.path], line = x?.line ?? (this.mode === "files" ? lineOf(this.input.value()).line : null) ?? 1;
    const lines = text ? around(text, line, SHOWN) : [];
    return v_flex().w_full().h(LINE * SHOWN + 46).flex_none().border_t(1).border_color(t.border).bg(t.background)
      .child(h_flex().w_full().h(32).flex_none().px(14).items_center().text_size(12).text_color(t.dim).child(div().min_w(0).truncate().child(x?.path ?? "")))
      .children(lines.map((l) => { const on = l.n === line && !!x.line; return h_flex().w_full().h(LINE).items_center().overflow_hidden().whitespace_nowrap().font_family(settings().font_family ?? "JetBrains Mono").text_size(12).when(on, (el) => el.bg(t.selected))
        .child(div().w(52).pr(12).flex_none().text_right().text_color(t.dim).child(String(l.n))).child(div().flex_none().text_color(on ? t.foreground : t.muted).child(l.text.replace(/\t/g, "    ").slice(0, 300) || " ")); }))
      .when(!!x && text === "", (el) => el.child(div().px(14).text_size(12.5).text_color(t.dim).child("No preview for this file.")));
  }

  render(_cx) {
    const t = theme(), text = this.mode === "text", n = this.rows.length;
    const field = (state) => Input.new(state).h(34).px(10).rounded(8).border(1).border_color(t.input).bg(t.background).text_size(13).text_color(t.foreground);
    const flip = (id, label, tip) => { const on = !!this.opts[id]; return h_flex().id("o-" + id).h(34).w(36).flex_none().items_center().justify_center().rounded(8).border(1).border_color(on ? t.accent : t.border).bg(on ? t.selected : t.popover).text_size(12.5).text_color(on ? t.foreground : t.muted)
      .cursor_pointer().tooltip(tip).hover((x) => x.bg(t.hover)).on_click((_e, cx) => { this.opts[id] = !on; kept.opts = { ...this.opts }; this.input.focus(); this.look(cx, 0); cx.notify(); }).child(label); };
    return v_flex().id("find").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).w_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .child(h_flex().w_full().px(14).pt(12).gap(4).items_center()
        .children(MODES.map(([id, label]) => { const on = id === this.mode; return h_flex().id("m-" + id).h(26).px(11).items_center().flex_none().rounded(6).text_size(12.5).when(on, (el) => el.bg(t.selected)).text_color(on ? t.foreground : t.muted).cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => this.to(id, cx)).child(label); }))
        .child(div().flex_1()).child(div().flex_none().max_w(320).truncate().text_size(12).text_color(t.dim).child(this.root?.split("/").pop() ?? "")))
      .child(h_flex().w_full().px(14).py(10).gap(6).items_center()
        .child(div().flex_1().min_w(0).child(field(this.input)))
        .when(text, (el) => el.child(flip("exact", "Cc", "Match case")).child(flip("word", "W", "Whole words")).child(flip("regex", ".*", "Regular expression")))
        .when(text && !this.only, (el) => el.child(div().w(210).flex_none().child(field(this.mask))))
        .when(text && !!this.only, (el) => el.child(h_flex().id("only").h(34).max_w(240).px(10).gap(7).items_center().flex_none().rounded(8).bg(t.selected).text_size(12.5).cursor_pointer().tooltip("Search all files instead").on_click((_e, cx) => { this.only = null; this.look(cx, 0); cx.notify(); })
          .child(div().min_w(0).truncate().child(`In ${this.only.split("/").pop()}`)).child(svg("mods/workspace-chrome/x.svg").size(12).flex_none().text_color(t.muted)))))
      .child(div().relative().w_full().h(ROW * 9 + 8).flex_none().px(8).pb(8)
        .when(n > 0, (el) => el.child(v_virtual_list("find-rows", n, ROW, (i) => String(i), (r) => this.rows.slice(r.start, r.end).map((x, i) => this.row(x, r.start + i, t))).track_scroll(this.list)
          .on_item_click((key, cx) => { const i = +key; if (i === this.at && this.touched) return this.open(cx); this.touched = true; this.at = i; this.peek(cx); this.input.focus(); cx.notify(); }).size_full()).child(Scrollbar.vertical("find-rows").absolute().inset_0()))
        .when(!n, (el) => el.child(div().px(10).pt(6).text_size(12.8).text_color(t.dim).child(this.said || (this.root ? ASK[this.mode] : "Looking…")))))
      .child(this.preview(t))
      .child(h_flex().w_full().h(32).flex_none().px(14).items_center().border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim)
        .child(div().flex_1().child("↑ ↓ choose   Enter open   Tab next kind   Esc close"))
        .child(div().flex_none().child(!n ? "" : text ? (n < parseInt(this.total) ? `First ${n} of ${this.total}` : `${this.total} found`) : `${n}${n === MAX ? "+" : ""} found`)));
  }
}
