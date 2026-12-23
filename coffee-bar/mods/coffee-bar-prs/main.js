// Pull requests waiting for your review and your own open ones, across repos. Goes on with the Claude Code session that worked on one, or starts one.
// Works in any layout with mod.open {"name":"coffee-bar-prs"}. Needs `gh`, signed in.
// Settings, all optional, in ~/.config/coffee-bar/settings.json under "pullRequests": { hide, folders, start }.
// Finding earlier sessions uses sessions.py of coffee-bar-new. Without that mod every PR gets a new session.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, props, closeOverlay, theme, agents, knownAgents, readTextFile, shared, setShared, window, checking, terminals } from "herdr";
import { exec, spaces, panes, home, pickFolder, appHome, full, slashes } from "./computer.js";
import { gh } from "./github.js";
import { START, offer, request, answer, says, ago, fill, tabName, folders, slug, sift, tally, short } from "./prs.js";

const KEPT = "coffee-bar.prs"; // shared key: { folders, view }: folders picked by hand and the filters are kept
const latest = (globalThis.coffeeBarPrs ??= {}); // { list }: the last answer shows at once. Not shared, as Herdr would keep the titles in a file
const TONE = { bad: "#f08a70", wait: "#dcbf7c", good: "#9dbf86" };
// The folders given, then their neighbours, each with where it was cloned from.
const FIND = '{ for d in "$@"; do printf "%s\\n" "$d"; done; for d in "$@"; do dirname "$d"; done | sort -u | while read -r p; do [ "$p" = "$HOME" ] || [ "$p" = / ] || ls -1d "$p"/*/ 2>/dev/null | head -200; done; } | while read -r d; do d=${d%/}; [ -e "$d/.git" ] && r=$(git -C "$d" remote get-url origin 2>/dev/null) && printf "%s\\t%s\\n" "$d" "$r"; done';

const plain = (text) => Object.assign(new Error(text), { plain: true }); // words for people. Whatever else goes wrong isn't shown as it is

export default class CoffeeBarPrs extends View {
  init(_props, cx) {
    this.kept = shared(KEPT) ?? {}; this.list = latest.list ?? null; this.error = ""; this.shut = ""; this.note = ""; this.started = new Set(); this.config = {};
    this.sessions = null; // PR link -> the newest session that worked on it, once looked through
    this.view = { tab: "review", review: {}, mine: {}, ...this.kept.view }; // which list, and per list { repo, author }
    this.search = InputState.new({ placeholder: "Title, number, or a state such as conflicts" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.handle = cx.focus_handle(); this.search.focus();
    if (checking()) return;
    if (this.kept.list) this.keep({}); // from an earlier version
    this.found = this.find();
    this.looked = this.look();
    cx.spawn(async (cx) => { await this.looked; cx.notify(); });
    cx.spawn(async (cx) => { await this.load(); cx.notify(); });
  }

  async load() {
    try { this.config = JSON.parse((await readTextFile(`${home()}/.config/coffee-bar/settings.json`)) ?? "{}").pullRequests ?? {}; } catch { this.note = "There's a typo in settings.json, so it was left out."; }
    try {
      const said = await gh(exec, request(this.config.hide), { timeout: 30000 });
      this.list = latest.list = answer(said);
    } catch (e) { this.shut = e?.message || "GitHub didn't answer as expected."; }
  }
  /** Changes the list or its filters, and remembers it. What was typed is not kept. */
  show(tab, more, cx) { this.view = { ...this.view, tab, [tab]: { ...this.view[tab], ...more } }; this.keep({ view: this.view }); cx.notify(); }
  keep(more) { const { list: _, ...old } = shared(KEPT) ?? {}; this.kept = { ...old, ...more }; setShared(KEPT, this.kept); }

  /** Where each repo is on this computer: next to anything open or used lately. */
  async find() {
    const here = new Set(spaces().filter((s) => !s.machine).flatMap((s) => [s.folder, ...s.tabs.flatMap((t) => panes().filter((p) => p.tab === t.id).map((p) => p.cwd))]));
    for (const f of shared("coffee-bar.new")?.[""]?.folders ?? []) here.add(f);
    const dirs = [...here].filter(full);
    if (!dirs.length) return {};
    try { return folders((await exec("sh", ["-c", FIND, "sh", ...dirs], { timeout: 20000 })).stdout); } catch { return {}; }
  }

  async folder(p) {
    const key = p.repo.toLowerCase(), own = Object.entries(this.config.folders ?? {}).find(([k]) => k.toLowerCase() === key)?.[1]?.replace(/^~(?=\/|$)/, home());
    const known = slashes(own) ?? this.kept.folders?.[key] ?? (await this.found)[key];
    if (known) return known;
    const dir = await pickFolder({ prompt: `Use for ${p.repo}` });
    if (!dir) return null;
    const r = await exec("git", ["-C", dir, "remote", "get-url", "origin"], { timeout: 5000 });
    if (slug(r.stdout) !== key) throw plain(`That folder isn't ${p.repo}.`);
    this.keep({ folders: { ...this.kept.folders, [key]: dir } });
    return dir;
  }

  /** Runs sessions.py, which reads Claude Code's own logs, and gives back what it printed. */
  async python(...args) {
    this.script ??= await readTextFile(`${appHome()}/mods/coffee-bar-new/sessions.py`);
    const r = await exec("python3", ["-c", this.script, ...args], { timeout: 30000 });
    if (r.code !== 0) throw new Error(r.stderr);
    return JSON.parse(r.stdout);
  }
  async look() { try { this.sessions = await this.python("prs"); } catch { this.sessions ??= {}; } }

  /** The agent already on it: one started here, a session whose own PR this is, or the one that worked on it last. */
  on(p) {
    const id = this.sessions?.[p.url]?.terminal;
    return agents().find((a) => a.tab_name === tabName(p))?.address ?? props()?.agents?.[p.url] ?? (id && terminals().some((x) => x.address === id && (!x.state || x.state === "live")) ? id : null);
  }

  /** Goes on with the PR's session, or starts one that reads the PR first. */
  start(p, cx) {
    const name = tabName(p), saw = this.sessions?.[p.url];
    if (this.started.has(name)) return;
    this.started.add(name); this.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        // Look again: it may have been opened or closed since.
        await this.looked; this.looked = this.look(); await this.looked;
        const s = this.sessions[p.url], there = this.on(p);
        if (there) return this.go(there);
        if (s?.pid && (s.id !== saw?.id || s.pid !== saw?.pid || s.busy !== saw?.busy)) throw plain("It's open somewhere else. Press again to move it here.");
        const all = (await knownAgents().catch(() => { throw plain("Couldn't check which agents are installed. Try again."); })).filter((a) => a.installed), last = shared("coffee-bar.new")?.[""]?.agent, claude = all.find((a) => a.key === "claude");
        const old = s && claude, agent = old ? claude : all.find((a) => a.key === last) ?? claude ?? all[0];
        if (!agent) throw plain("No agent is installed here.");
        const folder = old ? s.folder : await this.folder(p);
        if (!folder) return;
        // Two programs writing to one session would garble it: go on only once the other has ended.
        if (old && s.pid && (await this.python("close", String(s.pid), s.id)) !== "closed") throw plain("It's still open there. Close it yourself, then try again.");
        const what = { folder, argv: [...agent.run, ...(old ? ["--resume", s.id] : [])], ...(old ? {} : { task: fill(this.config.start ?? START, p) }) }, space = spaces().find((x) => !x.machine && x.folder === folder);
        closeOverlay(props()?.overlay);
        if (space) run("tab.new", { space: space.id, name, ...what }); else run("space.new", { machine: "", tab: name, ...what });
      } catch (e) { this.error = e?.plain ? e.message : "Couldn't start it."; } finally { this.started.delete(name); cx.notify(); }
    });
  }
  go(terminal) { closeOverlay(props()?.overlay); run("agent.focus", { terminal }); }

  open(url) { if (/^https:\/\//.test(url)) exec(window()?.platform === "macos" ? "open" : window()?.platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {}); }

  row(p, kind, t) {
    const [words, tone] = says(p), there = this.on(p), busy = !there && this.started.has(tabName(p)), [label, tip] = offer({ there, session: this.sessions?.[p.url], known: !!this.sessions });
    return h_flex().id(`${kind}-${p.url}`).w_full().px(10).py(7).gap(12).items_center().rounded(7).cursor_pointer().hover((x) => x.bg(t.hover)).tooltip("Open on GitHub").on_click(() => this.open(p.url))
      .child(v_flex().flex_1().min_w(0).gap(2).child(div().w_full().truncate().text_size(13).text_color(t.foreground).child(p.title))
        .child(h_flex().w_full().gap(6).text_size(11.5).text_color(t.dim).child(div().min_w(0).truncate().child(`${p.repo.split("/")[1]} #${p.number}${kind === "review" ? ` by ${p.author}` : ""}, ${ago(Date.now() - p.updated)}`))
          .child(div().flex_none().text_color(TONE[tone] ?? t.muted).child(words)).when(p.open > 0, (el) => el.child(div().flex_none().text_color(TONE.wait).child(`${p.open} unresolved`)))))
      .child(h_flex().id(`b-${kind}-${p.url}`).h(26).px(10).items_center().flex_none().rounded(7).border(1).border_color(t.input).bg(t.raised).text_size(12).text_color(busy ? t.dim : t.foreground).hover((x) => x.bg(t.hover)).tooltip(tip)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); if (there) this.go(there); else this.start(p, cx); })
        .child(busy ? "Opening…" : label));
  }

  /** One row of chips. Pressing the chosen one lets go of it. */
  chips(name, key, list, t) {
    const tab = this.view.tab, chosen = this.view[tab][key], all = tally(list, key, chosen), repos = all.map(([v]) => v);
    if (all.length < 2 && !chosen) return null; // nothing to choose between
    return h_flex().w_full().gap(8).items_start().child(div().w(46).pt(4).flex_none().text_size(12).text_color(t.dim).child(name))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(5).children(all.map(([v, n]) => { const on = v === chosen;
        return h_flex().id(`${key}-${v}`).h(25).px(9).gap(6).items_center().flex_none().rounded(7).border(1).border_color(on ? t.accent : t.border).bg(on ? t.selected : t.popover).text_size(12).text_color(on ? t.foreground : t.muted)
          .cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => this.show(tab, { [key]: on ? null : v }, cx))
          .child(key === "repo" ? short(v, repos) : v).child(div().text_color(t.dim).child(String(n))); })));
  }

  render(_cx) {
    const t = theme(), l = this.list, tab = this.view.tab, all = l?.[tab] ?? [], text = this.search.value(), { repo, author } = this.view[tab], found = sift(all, { repo, author, text }), total = l?.counts[tab === "review" ? 0 : 1] ?? 0;
    const none = (words) => div().px(10).py(8).text_size(12.5).text_color(t.dim).child(words), filtered = !!(repo || author || text.trim());
    const pick = (id, label, n) => h_flex().id("tab-" + id).h(28).px(11).gap(6).items_center().flex_none().rounded(7).bg(tab === id ? t.selected : t.popover).text_size(13).text_color(tab === id ? t.foreground : t.muted).cursor_pointer().hover((x) => x.bg(t.hover))
      .on_click((_e, cx) => this.show(id, {}, cx)).child(label).when(!!l, (el) => el.child(div().text_color(t.dim).child(String(n))));
    // Each row counts what the other filters leave, so a number is what pressing it gives.
    const repos = this.chips("Repo", "repo", sift(all, { author, text }), t), authors = tab === "review" ? this.chips("Author", "author", sift(all, { repo, text }), t) : null;
    return v_flex().id("prs").track_focus(this.handle).on_key_down((e) => { if (e.key === "escape") closeOverlay(props()?.overlay); }).size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground)
      .child(h_flex().w_full().flex_none().gap(4).items_center().child(pick("review", "For review", l?.counts[0])).child(pick("mine", "Yours", l?.counts[1]))
        .child(div().flex_1().min_w(0).truncate().px(8).text_size(12).text_color(this.error ? TONE.bad : t.dim).child(this.error || this.note)))
      .child(Input.new(this.search).h(34).flex_none().px(10).rounded(8).border(1).border_color(t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .when(!!repos || !!authors, (el) => el.child(v_flex().w_full().flex_none().gap(7).px(2).when(!!repos, (x) => x.child(repos)).when(!!authors, (x) => x.child(authors))))
      .child(v_flex().id("list").w_full().flex_1().min_h(0).overflow_y_scrollbar().border_t(1).border_color(t.border).pt(6)
        .when(!!this.shut, (el) => el.child(div().w_full().px(10).py(8).text_size(13).text_color(l ? TONE.wait : t.foreground).child(`${this.shut} ${l ? "This is the list from last time." : "After that, open this again."}`)))
        .when(!l && !this.shut, (el) => el.child(none("Asking GitHub…")))
        .children(found.map((p) => this.row(p, tab === "review" ? "review" : "check", t)))
        .when(!!l && !found.length, (el) => el.child(none(filtered && all.length ? "None match." : tab === "review" ? "Nothing to review. Enjoy your coffee." : "No open pull requests.")))
        .when(total > all.length, (el) => el.child(none(`Showing the ${all.length} updated last, of ${total}.`))))
      .when(filtered && all.length > 0, (el) => el.child(h_flex().w_full().flex_none().px(10).items_center().text_size(12).text_color(t.dim).child(div().flex_1().child(`${found.length} of ${all.length}`))
        .child(div().id("clear").px(8).py(3).rounded(6).text_color(t.muted).cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => { this.search.set_value(""); this.show(tab, { repo: null, author: null }, cx); }).child("Clear filters"))));
  }
}
