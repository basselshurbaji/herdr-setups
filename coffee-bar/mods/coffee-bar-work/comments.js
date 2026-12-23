// The Pull Request view. Overview: what it says, how it stands, the comments on it as a whole. Review comments: its unresolved review threads. Pick some, hand them to the agent, reply, resolve. Without a pull request, asks the agent to open one. `v` is the view of main.js.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView } from "gpui-base";
import { exec, hc, shared, setShared, settings, window } from "herdr";
import { THREADS, RESOLVE, REOPEN, REPLY, COMMENT, threads, spot, handed, brief, code, work, place } from "./threads.js";
import { diffRows } from "./work.js";

const EVERY = 20000;
const ago = (ms) => { const m = Math.floor(ms / 6e4); return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };
const gh = async (query, vars) => { const r = await exec("gh", ["api", "graphql", "-f", query, ...Object.entries(vars).flatMap(([k, x]) => ["-f", `${k}=${x}`])], { timeout: 20000 }); if (r.code !== 0) throw new Error(/auth|login/i.test(r.stderr) ? "GitHub needs a sign-in: run gh auth login." : "GitHub didn't accept that."); return r.stdout; };

/** { main, list: [{ url, repo, number, title, done, open }] }: the PRs of the agent you're on, open ones first (`done` is how a finished one ended), and the link of the one it's on now. The café finds them out and shares them. */
const linked = (v) => shared("coffee-bar.threads")?.[v.pane()?.terminal] ?? null;

/** How many review comments are unresolved on all of them. */
export const unresolved = (v) => (linked(v)?.list ?? []).reduce((n, x) => n + x.open, 0);

/** { text, repo, branch, dirty, ahead }: the request for a pull request, when there's work for one. From the café too. */
const offered = (v) => shared("coffee-bar.offers")?.[v.pane()?.terminal] ?? null;

export function init(v, cx) {
  v.asked = {}; v.more = InputState.new({ placeholder: "Add something, like the base branch or \"as a draft\" (optional)" }); v.more.on("submit", (_e, cx) => request(v, cx));
  v.pr = null; v.ticked = new Set(); v.split = false; v.undo = []; v.part = "about";
  v.word = InputState.new({ placeholder: "Comment on GitHub" }); v.word.on("change", (_e, cx) => cx.notify()); v.word.on("submit", (_e, cx) => comment(v, cx));
  v.reply = InputState.new({ placeholder: "Reply on GitHub" }); v.reply.on("change", (_e, cx) => cx.notify()); v.reply.on("submit", (_e, cx) => answer(v, cx));
  v.extra = InputState.new({ placeholder: "Add a note for the agent (optional)" }); v.extra.on("submit", (_e, cx) => hand(v, cx));
}

/** The PR to show. It stays the same while you look, also when the agent goes on to another one; after you were away it's the one the agent is on, unless you had begun something. */
function which(v, who) {
  const has = linked(v), now = Date.now(), ask = shared("coffee-bar.pr-pick"), begun = v.ticked.size > 0 || [v.reply, v.word, v.more].some((x) => !!x.value().trim());
  if (who !== v.who || (now - (v.seen ?? 0) > 2000 && !begun)) { v.hold = null; v.fresh = false; }
  v.seen = now;
  if (ask?.terminal === who && ask.at !== v.askAt && now - ask.at < 5000) { v.askAt = ask.at; v.fresh = false; if (typeof ask.url === "string") v.hold = ask.url; } // from a ticket's "3 comments"
  if (v.due?.who === who && has?.main && !v.due.had.includes(has.main)) { v.hold = has.main; v.fresh = false; v.due = null; } // the one you asked for is there
  if (!offered(v)) v.fresh = false;
  return (v.hold = has?.list?.length ? v.hold ?? has.main : null);
}

export function tick(v, cx) {
  const who = v.pane()?.terminal ?? null, url = which(v, who), offer = JSON.stringify([offered(v), linked(v)]);
  if (who !== v.who) { v.who = who; v.note = ""; v.bad = false; v.more.set_value(""); cx.notify(); }
  if (offer !== v.offer) { v.offer = offer; cx.notify(); }
  if (url !== v.url) { v.url = url; v.pr = null; v.ticked.clear(); v.undo = []; v.pickd = null; v.reply.set_value(""); v.word.set_value(""); v.part = "about"; v.note = ""; v.error = ""; v.at = 0; cx.notify(); }
  if (globalThis.coffeeBarWork?.threads > Date.now() && v.part !== "threads") { v.part = "threads"; cx.notify(); } // from a ticket's "3 comments"
  if (!url || v.busy || v.doing || Date.now() - v.at < EVERY) return;
  v.busy = true; cx.spawn(async (cx) => { await load(v); v.busy = false; cx.notify(); });
}

async function load(v) {
  const url = v.url;
  try {
    const pr = threads(await gh(THREADS, { url })); if (v.url !== url) return;
    if (!pr) throw new Error("Couldn't read that pull request.");
    v.pr = pr; v.error = ""; const ids = new Set(pr.list.map((x) => x.id));
    for (const id of v.ticked) if (!ids.has(id)) v.ticked.delete(id);
    if (!ids.has(v.pickd)) choose(v, pr.list[0]?.id ?? null);
    const all = shared("coffee-bar.threads") ?? {}, next = Object.fromEntries(Object.entries(all).map(([k, x]) => [k, { ...x, list: (x.list ?? []).map((y) => (y.url === url ? { ...y, open: pr.list.length } : y)) }]));
    if (JSON.stringify(next) !== JSON.stringify(all)) setShared("coffee-bar.threads", next);
  } catch (e) { if (v.url === url) v.error = e?.message || "Couldn't ask GitHub."; }
  if (v.url === url) v.at = Date.now();
}
function choose(v, id) { if (v.pickd !== id) { v.pickd = id; v.reply.set_value(""); } }
const picked = (v) => (v.pr?.list ?? []).filter((x) => v.ticked.has(x.id));

/** One thing at a time; what goes wrong is said at the bottom. */
function act(v, cx, job) {
  if (v.doing) return;
  v.doing = true; v.note = ""; v.bad = false; cx.notify();
  cx.spawn(async (cx) => { try { await job(); } catch (e) { v.note = e?.message || "That didn't work."; v.bad = true; } v.doing = false; cx.notify(); });
}

function answer(v, cx) {
  const body = v.reply.value().trim(), id = v.pickd; if (!body || !id) return;
  act(v, cx, async () => { await gh(REPLY, { id, body }); if (v.pickd === id) v.reply.set_value(""); v.note = "Replied."; await load(v); });
}

/** Says something about the pull request as a whole. */
function comment(v, cx) {
  const body = v.word.value().trim(), id = v.pr?.about.id, url = v.url; if (!body || !id) return;
  act(v, cx, async () => { await gh(COMMENT, { id, body }); if (v.url === url) v.word.set_value(""); v.note = "Commented."; await load(v); });
}

function resolve(v, list, cx) {
  const can = list.filter((x) => x.canResolve); if (!can.length) return;
  act(v, cx, async () => {
    v.undo = [];
    try { for (const x of can) { await gh(RESOLVE, { id: x.id }); v.undo.push(x.id); } } finally { await load(v); }
    v.note = `Resolved ${can.length}.${can.length < list.length ? ` ${list.length - can.length} you can't resolve.` : ""}`;
  });
}
function reopen(v, cx) { const ids = v.undo; act(v, cx, async () => { try { for (const id of ids) { await gh(REOPEN, { id }); v.undo = v.undo.filter((x) => x !== id); } } finally { await load(v); } v.note = "Unresolved again."; }); }

/** Types a message to the agent of a pane. Herdr refuses it while a question is on its screen. */
async function send(pane, text) {
  if (!pane?.program?.agent) throw new Error("There's no agent in this tab.");
  const r = await hc(["send", pane.terminal, "--", text]);
  if (r.code !== 0) throw new Error(/"kind":\s*"blocked"/.test(r.stdout + r.stderr) ? "It's asking something now. Answer that first." : "Couldn't send that.");
}

/** Asks the agent you're on to open a pull request. */
function request(v, cx) {
  const offer = offered(v), pane = v.pane(), had = (linked(v)?.list ?? []).map((x) => x.url); if (!offer) return;
  act(v, cx, async () => { await send(pane, [offer.text, v.more.value().trim()].filter(Boolean).join(" ")); v.asked[pane.terminal] = Date.now(); v.due = { who: pane.terminal, had }; if (v.who === pane.terminal) v.more.set_value(""); });
}

/** Gives the picked threads to the agent you're on, which may split them over subagents of its own. */
function hand(v, cx) {
  const list = picked(v), pane = v.pane(); if (!list.length || !v.pr) return;
  act(v, cx, async () => {
    const name = v.called(); await send(pane, brief(list, { url: v.pr.url, branch: v.pr.branch, note: v.extra.value(), split: v.split }));
    const now = Object.fromEntries(list.map((x) => [x.id, { at: Date.now(), to: name }])), old = Object.entries(shared("coffee-bar.sent") ?? {}).filter(([id]) => !(id in now));
    setShared("coffee-bar.sent", Object.fromEntries([...old, ...Object.entries(now)].slice(-200)));
    v.note = `Sent to ${name}.`; v.ticked.clear(); v.extra.set_value("");
  });
}

export function step(v, by, cx) { if (v.part !== "threads" || v.fresh) return; const l = v.pr?.list ?? [], i = l.findIndex((x) => x.id === v.pickd), n = l[Math.max(0, Math.min(l.length - 1, i + by))]; if (n) { choose(v, n.id); cx.notify(); } }
const visit = (url) => { if (/^https:\/\//.test(url)) exec(window()?.platform === "macos" ? "open" : window()?.platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {}); };

const INKS = ["#e0a458", "#93b56e", "#7fa8c9", "#d98c7a", "#b796c9", "#6fb3a4"];
const ink = (name) => INKS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % INKS.length];
const words = (id, text) => TextView.markdown(id, text).selectable(true).on_link_click((url, cx) => { if (/^https?:/i.test(url)) cx.open_url(url); });
/** One comment: who, in a circle, and what they said in a bubble whose corner points at them. `rich`: with its formatting. */
function bubble(c, t, rich) {
  return h_flex().w_full().gap(10).items_start()
    .child(h_flex().size(28).flex_none().items_center().justify_center().rounded_full().bg(ink(c.by) + "33").text_size(12.5).font_semibold().text_color(ink(c.by)).child(c.by.slice(0, 1).toUpperCase()))
    .child(v_flex().flex_initial().min_w(0).max_w(620).px(13).py(9).gap(4).bg(t.raised).border(1).border_color(t.border).rounded(12).rounded_tl(3)
      .child(h_flex().gap(8).text_size(12).child(div().text_color(t.foreground).font_medium().child(c.by)).when(!!c.did, (el) => el.child(div().text_color(t.muted).child(c.did))).child(div().text_color(t.dim).child(ago(Date.now() - c.at))))
      .when(!!rich && !!c.text, (el) => el.child(div().w_full().min_w(0).text_size(13).text_color(t.foreground).child(words("w-" + c.id, c.text))))
      .children(rich ? [] : c.text.split("\n").map((l) => div().w_full().min_h(19).text_size(13).text_color(t.foreground).child(l || "\u00a0"))));
}

/** The row to choose from: every PR of the session, and a new one if there's work for it. Not there when it would hold one thing only. */
function choice(v, t) {
  const list = linked(v)?.list ?? [], offer = list.length ? offered(v) : null; if (list.length + (offer ? 1 : 0) < 2) return null;
  const pill = (id, on, tip, click) => h_flex().id(id).h(26).px(10).gap(6).items_center().flex_none().rounded(6).border(1).border_color(on ? t.accent : t.border).bg(on ? t.selected : t.background).text_size(12.5).text_color(on ? t.foreground : t.muted).cursor_pointer().tooltip(tip).hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { v.note = ""; v.bad = false; click(); tick(v, cx); cx.notify(); });
  return h_flex().w_full().flex_none().flex_wrap().px(14).py(8).gap(6).items_center().border_b(1).border_color(t.border)
    .children(list.map((x) => pill("pr-" + x.url, !v.fresh && x.url === v.url, `${x.title || x.repo}${x.open ? `. ${x.open} unresolved` : ""}`, () => { v.fresh = false; v.hold = x.url; }).child(div().child(`${x.repo} #${x.number}`))
      .when(!!x.done, (el) => el.child(div().text_color(t.dim).child(x.done))).when(x.open > 0, (el) => el.child(div().text_color(t.accent).child(String(x.open))))))
    .when(!!offer, (el) => el.child(pill("pr-new", !!v.fresh, `Open a pull request for ${place(offer)}`, () => { v.fresh = true; }).max_w(420).child(div().min_w(0).truncate().child(`+ Open in ${place(offer)}`))));
}
export function body(v, t, W) {
  const row = choice(v, t), rest = page(v, t, W);
  return row ? v_flex().w_full().flex_1().min_h(0).child(row).child(rest) : rest;
}

function page(v, t, W) {
  const list = v.pr?.list ?? [], sent = shared("coffee-bar.sent"), x = list.find((y) => y.id === v.pickd), some = picked(v), n = some.length, name = v.called();
  const empty = !v.url ? (!v.pane()?.program?.agent ? "There's no agent in this tab." : "No pull request yet, and no work to open one for. Once there is one, its review comments show here.") : v.error || (!v.pr ? "Asking GitHub…" : !list.length ? "No unresolved review comments." : "");
  const field = (state) => Input.new(state).h(30).px(10).rounded(7).border(1).border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground);
  const button = (id, label, can, main, click) => h_flex().id(id).h(30).px(12).items_center().flex_none().rounded(7).border(1).border_color(main && can ? t.solid : t.input).bg(main && can ? t.solid : t.raised).text_color(!can ? t.dim : main ? t.solid_foreground : t.foreground).text_size(12.5)
    .when(can, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(click)).child(label);
  const box = (id, on, click) => h_flex().id(id).size(16).flex_none().items_center().justify_center().rounded(4).border(1).border_color(on ? t.accent : t.input).bg(on ? t.accent : t.background).cursor_pointer().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); click(); cx.notify(); }).when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(11).text_color(t.accent_foreground)));
  const row = (y) => { const to = handed(y, sent), on = v.ticked.has(y.id);
    return h_flex().id("c-" + y.id).w_full().px(10).py(8).gap(10).items_start().rounded(6).cursor_pointer().when(y.id === v.pickd, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { v.handle.focus(); choose(v, y.id); cx.notify(); })
      .child(div().pt(1).flex_none().child(box("t-" + y.id, on, () => (on ? v.ticked.delete(y.id) : v.ticked.add(y.id)))))
      .child(v_flex().flex_1().min_w(0).gap(2).child(h_flex().w_full().gap(8).text_size(12.5).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(spot(y))).when(y.outdated, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("outdated"))).when(!!to, (el) => el.child(div().flex_none().text_size(11).text_color(t.accent).child(`sent to ${to}`))))
        .child(div().w_full().truncate().text_size(12).text_color(t.muted).child(`${y.comments[0].by}: ${y.comments[0].text.replace(/\s+/g, " ")}`))); };
  const offer = offered(v), asked = v.asked[v.pane()?.terminal], ask = offer && v_flex().w_full().max_w(680).gap(12)
    .child(v_flex().gap(4).child(div().text_size(15).font_semibold().text_color(t.foreground).child(v.url ? `Open ${offer.repo ? "a" : "another"} pull request${offer.repo ? ` in ${offer.repo}` : ""}` : "No pull request yet")).child(div().text_size(12.5).text_color(t.muted).child(work(offer))))
    .child(div().w_full().px(12).py(10).rounded(8).bg(t.raised).border(1).border_color(t.border).text_size(13).text_color(t.foreground).child(offer.text))
    .child(div().w_full().child(field(v.more)))
    .child(h_flex().w_full().gap(10).items_center().child(button("open-pr", asked ? `Ask ${name} again` : `Ask ${name} to open it`, !v.doing, !asked, (_e, cx) => request(v, cx)))
      .child(div().flex_1().min_w(0).text_size(12).text_color(v.bad ? t.blocked : t.muted).child(v.doing ? "One moment…" : v.note || (asked ? `Asked ${ago(Date.now() - asked)}. It shows here once it's open.` : ""))));
  if (ask && (!v.url || v.fresh)) return v_flex().w_full().flex_1().min_h(0).child(div().w_full().p(18).child(ask));
  if (v.pr && !v.error && v.part === "about") return overview(v, t, { field, button });
  if (empty) return div().flex_1().p(18).text_size(13).text_color(t.dim).child(empty);

  const size = settings().font_size ?? 12, h = Math.ceil(size * 1.7), every = n === list.length;
  const talk = x && v_flex().flex_1().min_w(0).h_full()
    .child(h_flex().w_full().h(36).flex_none().px(14).gap(10).items_center().border_b(1).border_color(t.border).child(div().flex_1().min_w(0).truncate().text_size(12.8).text_color(t.foreground).child(`${x.path}${x.line ? `:${x.line}` : ""}`))
      .child(div().id("gh").flex_none().text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => visit(x.comments[0].url)).child("Open on GitHub")))
    .child(v_flex().id("talk-" + x.id).w_full().flex_1().min_h(0).overflow_y_scrollbar()
      .child(v_flex().w_full().flex_none().py(6).border_b(1).border_color(t.border).overflow_hidden().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
        .children(code(x.hunk, diffRows).map((r) => h_flex().w_full().h(h).items_center().whitespace_nowrap().when(r.kind === "+", (el) => el.bg("#93b56e1f")).when(r.kind === "-", (el) => el.bg("#e2694f1f")).child(div().w(52).pr(12).flex_none().text_right().text_color(t.dim).child(String(r.now ?? r.old ?? ""))).child(div().flex_none().child(r.text)))))
      .child(v_flex().w_full().flex_none().px(14).pt(14).gap(12).children(x.comments.map((c) => bubble(c, t))))
      .child(div().h(12).flex_none()))
    .child(h_flex().w_full().flex_none().p(8).gap(8).items_center().border_t(1).border_color(t.border).when(x.canReply, (el) => el.child(div().flex_1().min_w(0).child(field(v.reply))).child(button("reply", "Reply", !!v.reply.value().trim() && !v.doing, false, (_e, cx) => answer(v, cx)))).when(!x.canReply, (el) => el.child(div().flex_1()))
      .when(x.canResolve, (el) => el.child(button("resolve", "Resolve", !v.doing, false, (_e, cx) => resolve(v, [x], cx)))));
  return v_flex().w_full().flex_1().min_h(0)
    .child(h_flex().w_full().flex_1().min_h(0).items_start()
      .child(v_flex().w(W).h_full().flex_none().border_r(1).border_color(t.border)
        .child(h_flex().w_full().h(36).flex_none().px(16).gap(10).items_center().border_b(1).border_color(t.border).child(box("t-all", every, () => { if (every) v.ticked.clear(); else for (const y of list) v.ticked.add(y.id); })).child(div().text_size(12).text_color(t.muted).child(n ? `${n} of ${list.length} picked` : `${list.length} unresolved${v.pr.more ? " in the first 100" : ""}`)))
        .child(v_flex().id("threads").w_full().flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(2).children(list.map(row))))
      .when(!!talk, (el) => el.child(talk)))
    .child(v_flex().w_full().flex_none().p(8).gap(8).border_t(1).border_color(t.border)
      .child(h_flex().w_full().gap(6).items_center()
        .child(h_flex().id("split").h(26).px(6).gap(8).items_center().flex_none().rounded(6).text_size(12).text_color(v.split ? t.foreground : t.muted).cursor_pointer().tooltip("The agent gives each comment to a subagent of its own, in this session").on_click((_e, cx) => { v.split = !v.split; cx.notify(); })
          .child(box("split-box", v.split, () => { v.split = !v.split; })).child("One subagent per comment"))
        .child(div().flex_1().min_w(0).truncate().px(6).text_size(12).text_color(v.bad ? t.blocked : t.muted).child(v.doing ? "One moment…" : v.note || (n ? "" : "Pick comments on the left to send or resolve them."))))
      .child(h_flex().w_full().gap(8).items_center().child(div().flex_1().min_w(0).child(field(v.extra)))
        .child(button("resolve-all", n ? `Resolve ${n}` : "Resolve", n > 0 && !v.doing, false, (_e, cx) => resolve(v, some, cx)))
        .child(button("hand", n ? `Send ${n} to ${name}` : `Send to ${name}`, n > 0 && !v.doing, true, (_e, cx) => hand(v, cx)))));
}
/** The pull request as a whole. */
function overview(v, t, { field, button }) {
  const p = v.pr.about, n = v.pr.list.length, ink = { good: "#93b56e", bad: t.blocked, wait: "#e8b45a" }, line = () => div().w_full().h(1).flex_none().bg(t.border);
  return v_flex().w_full().flex_1().min_h(0)
    .child(v_flex().id("about-" + v.pr.number).w_full().flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().w_full().flex_none().max_w(860).p(18).gap(14)
      .child(v_flex().w_full().gap(6)
        .child(h_flex().w_full().gap(6).text_size(13).child(div().font_medium().text_color(t.accent).child(v.pr.repo)).child(div().text_color(t.muted).child(`#${v.pr.number}`)))
        .child(h_flex().w_full().gap(12).items_start().child(div().flex_1().min_w(0).text_size(17).font_semibold().text_color(t.foreground).child(p.title))
          .child(div().id("gh-pr").flex_none().pt(3).text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => visit(v.pr.url)).child("Open on GitHub")))
        .child(h_flex().w_full().flex_wrap().gap(12).text_size(12.5).children(p.says.map(([text, how]) => div().flex_none().text_color(ink[how] ?? t.muted).child(text)))
          .child(h_flex().flex_none().gap(6).child(div().text_color(ink.good).child(`+${p.add}`)).child(div().text_color("#e2694f").child(`−${p.del}`)).child(div().text_color(t.muted).child(`in ${p.files} file${p.files === 1 ? "" : "s"}`))))
        .child(div().w_full().text_size(12.5).text_color(t.dim).child(`${p.by} · ${p.from} → ${p.to} · opened ${ago(Date.now() - p.at)}`)))
      .child(line())
      .child(p.body ? div().w_full().min_w(0).text_size(13.5).text_color(t.foreground).child(words("about-body-" + v.pr.number, p.body)) : div().text_size(13).text_color(t.dim).child("No description."))
      .child(line())
      .when(n > 0, (el) => el.child(h_flex().id("to-threads").w_full().px(13).py(10).gap(10).items_center().rounded(8).border(1).border_color(t.border).bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { v.part = "threads"; cx.notify(); })
        .child(div().flex_1().min_w(0).text_size(13).text_color(t.foreground).child(`${n} unresolved review comment${n === 1 ? "" : "s"}`)).child(div().flex_none().text_size(12).text_color(t.muted).child("Show"))))
      .when(p.earlier, (el) => el.child(div().text_size(12).text_color(t.dim).child("Earlier comments are on GitHub.")))
      .children(p.talk.length ? p.talk.map((c) => bubble(c, t, true)) : [div().text_size(13).text_color(t.dim).child("No general comments.")])))
    .child(h_flex().w_full().flex_none().p(8).gap(8).items_center().border_t(1).border_color(t.border).child(div().flex_1().min_w(0).child(field(v.word)))
      .when(!!v.note || v.doing, (el) => el.child(div().max_w(300).truncate().text_size(12).text_color(v.bad ? t.blocked : t.muted).child(v.doing ? "One moment…" : v.note)))
      .child(button("comment", "Comment", !!v.word.value().trim() && !v.doing, false, (_e, cx) => comment(v, cx))));
}

/** In the bar: Overview or Review comments, ask GitHub again now, and take back the last resolving. There also when no comments are left. */
export function tools(v, t) {
  const small = (id, label, click) => h_flex().id(id).h(24).px(9).items_center().flex_none().rounded(6).border(1).border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(click).child(label);
  const part = (id, label) => { const on = v.part === id; return h_flex().id("p-" + id).h(24).px(9).items_center().flex_none().rounded(6).border(1).border_color(on ? t.accent : t.border).text_size(12).text_color(on ? t.foreground : t.muted).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { v.part = id; cx.notify(); }).child(label); };
  const n = v.pr?.list.length;
  return h_flex().flex_none().gap(6).when(!!v.pr && !v.fresh, (el) => el.child(part("about", "Overview")).child(part("threads", n ? `Review comments ${n}` : "Review comments"))).when(v.undo?.length > 0 && !v.doing, (el) => el.child(small("undo", `Undo resolving ${v.undo.length}`, (_e, cx) => reopen(v, cx))))
    .when(!!v.url, (el) => el.child(small("refresh", v.busy ? "Refreshing…" : "Refresh", (_e, cx) => { if (!v.busy) { v.at = 0; tick(v, cx); cx.notify(); } })));
}
