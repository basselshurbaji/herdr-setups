// The Chalkboard: everyone at work on the left, what the chosen one is doing on the right. The café gathers it all and shares it as "coffee-bar.board"; the lines are the agents' own. `v` is the view of main.js.
import { div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { hc, shared, run, window, readTextFile, terminals } from "herdr";
import { exec, home, board } from "./computer.js";
import { crowd, says, since, last, ask, SCRIPT } from "./chalk.js";

const SHEET = { frames: 34, w: 24, h: 32 }; // a barista's pictures: two for each of 17 poses
const people = () => { const live = new Set(terminals().map((x) => x.address)); return crowd(Object.fromEntries(Object.entries(shared("coffee-bar.board") ?? {}).filter(([id, a]) => a.demo || live.has(id)))); };

export function init(v) { v.who = null; v.asked = {}; v.note = ""; v.bad = false; v.stamp = ""; v.up = null; }

export function tick(v, cx) {
  const all = people(), here = v.pane()?.terminal;
  if (!all.some((a) => a.id === v.who)) v.who = (all.find((a) => a.id === here) ?? all[0])?.id ?? null;
  if (v.up === null) { v.up = false; cx.spawn(async (cx) => { v.up = !!(await readTextFile(`${home()}/${SCRIPT}`).catch(() => null)); cx.notify(); }); }
  const stamp = JSON.stringify([all, v.who, Math.floor(Date.now() / 10e3)]); // the last for "3m ago"
  if (stamp !== v.stamp) { v.stamp = stamp; cx.notify(); }
}
export function step(v, by, cx) { const all = people(), i = all.findIndex((a) => a.id === v.who), n = all[Math.max(0, Math.min(all.length - 1, i + by))]; if (n) pick(v, n.id, cx); }
function pick(v, id, cx) { v.who = id; v.note = ""; v.bad = false; cx.notify(); }

/** Asks an agent to write its line. It wakes up for that, so only you can. */
function ask(v, a, cx) {
  if (v.doing) return; v.doing = true; v.note = ""; v.bad = false; cx.notify();
  cx.spawn(async (cx) => {
    const r = await hc(["send", a.id, "--", ask(board())]).catch(() => ({ code: 1, stdout: "", stderr: "" }));
    v.doing = false; v.bad = r.code !== 0; if (!v.bad) v.asked[a.id] = Date.now();
    if (v.who === a.id) v.note = v.bad ? (/"kind":\s*"blocked"/.test(r.stdout + r.stderr) ? "It's asking something now. Answer that first." : "Couldn't send that.") : "";
    cx.notify();
  });
}
const visit = (url) => { if (/^https:\/\//.test(url ?? "")) exec(window()?.platform === "macos" ? "open" : window()?.platform === "windows" ? "explorer" : "xdg-open", [url]).catch(() => {}); };
const face = (a, k) => div().relative().w(16 * k).h(17 * k).flex_none().overflow_hidden().rounded(6).bg(a.status === "idle" ? "#4a4a5c" : "#4d6b5f")
  .child(image(`mods/coffee-bar/art/barista-${a.look}.svg`).absolute().left(-(2 * SHEET.w + 4) * k).top(-1 * k).w(SHEET.w * SHEET.frames * k).h(SHEET.h * k));

export function body(v, t, W, leave) {
  const all = people(), a = all.find((x) => x.id === v.who) ?? all[0], now = Date.now();
  if (!a) return div().flex_1().p(18).text_size(13).text_color(t.dim).child("Nobody is at work. Once an agent is, you see here what it's doing.");
  const row = (x) => h_flex().id("b-" + x.id).w_full().px(10).py(9).gap(10).items_start().rounded(7).cursor_pointer().when(x.id === a.id, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { v.handle.focus(); pick(v, x.id, cx); })
    .child(face(x, 1.9))
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(h_flex().w_full().gap(7).items_center().text_size(12.8).child(div().flex_none().font_medium().text_color(t.foreground).child(x.name)).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(x.now.color).child(x.now.say))
        .when(!!x.folder, (el) => el.child(div().id("bf-" + x.id).flex_none().max_w(130).truncate().text_size(11.5).text_color(t.muted).tooltip(x.folder).child(last(x.folder)))))
      .child(div().w_full().text_size(12.5).text_color(x.line ? t.foreground : t.dim).child(x.line?.say ?? x.title))
      .when(!!x.line, (el) => el.child(div().w_full().truncate().text_size(11.5).text_color(t.dim).child(since(now - x.line.t)))));
  return h_flex().w_full().flex_1().min_h(0).items_start()
    .child(v_flex().id("board-all").w(Math.max(240, W)).h_full().flex_none().p(6).gap(2).border_r(1).border_color(t.border).overflow_y_scrollbar().children(all.map(row)))
    .child(person(v, a, t, now, leave));
}

/** Everything about one agent. */
function person(v, a, t, now, leave) {
  const head = (text) => div().w_full().text_size(12).text_color(t.muted).child(text), part = (title, ...kids) => v_flex().w_full().gap(7).child(head(title)).children(kids.flat());
  const button = (id, label, main, click) => h_flex().id(id).h(30).px(12).items_center().flex_none().rounded(7).border(1).border_color(main ? t.solid : t.input).bg(main ? t.solid : t.raised).text_color(main ? t.solid_foreground : t.foreground).text_size(12.5).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(click).child(label);
  const link = (id, url, tip) => h_flex().id(id).w_full().px(10).py(7).gap(9).items_center().rounded(7).bg(t.raised).text_size(12.8).when(!!url && !a.demo, (el) => el.cursor_pointer().tooltip(tip).hover((s) => s.bg(t.hover)).on_click(() => visit(url)));
  const asked = v.asked[a.id] > (a.line?.t ?? 0) ? v.asked[a.id] : 0, can = v.up && !a.demo && a.id.indexOf("/") < 0;
  const board = v_flex().w_full().px(18).py(15).gap(11).rounded(10).border(3).border_color("#8a5a36").bg("#26352f")
    .children(a.says.length ? [...a.says].reverse().map((x, i) => h_flex().w_full().gap(14).items_start().child(div().flex_1().min_w(0).text_size(i ? 13 : 16).text_color(i ? "#b9c4bb" : "#f3f0e6").child(x.say)).child(div().flex_none().pt(i ? 1 : 4).text_size(11.5).text_color("#8fa096").child(since(now - x.t))))
      : [div().text_size(14).text_color("#b9c4bb").child(v.up || a.demo ? `${a.name} hasn't written anything yet.` : "Agents can't write here yet. To let them, run tools/install.py --board in the coffee-bar folder.")]);
  const work = [a.steps?.[1] && `${a.steps[0]} of ${a.steps[1]} on its to-do list`, a.dirty && `${a.dirty} uncommitted`, a.ahead && `${a.ahead} to push`].filter(Boolean);
  return v_flex().id("board-" + a.id).flex_1().min_w(0).h_full().overflow_y_scrollbar().child(v_flex().w_full().flex_none().max_w(820).p(18).gap(18)
    .child(h_flex().w_full().gap(14).items_center().child(face(a, 3.2))
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(h_flex().w_full().gap(9).items_center().child(div().flex_none().text_size(17).font_semibold().text_color(t.foreground).child(a.name)).child(div().flex_none().text_size(14).font_medium().text_color(a.now.color).child(a.now.say)).child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.muted).child(a.now.what ?? "")))
        .child(div().w_full().truncate().text_size(12.5).text_color(t.muted).child(a.title))
        .child(div().w_full().truncate().text_size(12.5).text_color(t.dim).child([a.folder || a.repo, a.branch].filter(Boolean).join(" · "))))
      .when(!a.demo, (el) => el.child(button("b-reply", "Reply", false, () => run(`coffee-bar.reply:${a.id}`))).when(can && people().filter((x) => !x.demo).length > 1, (y) => y.child(button("b-with", "Collaborate with…", false, () => run(`coffee-bar.collab:${a.id}`)))).child(button("b-open", "Go to session", true, () => { run("agent.focus", { terminal: a.id }); leave(); }))))
    .child(v_flex().w_full().gap(8).child(board)
      .when(can || !!v.note, (el) => el.child(h_flex().w_full().gap(10).items_center().when(can, (y) => y.child(button("b-ask", v.doing ? "Asking…" : asked ? "Ask again" : "Ask for an update", false, (_e, cx) => ask(v, a, cx))))
        .child(div().flex_1().min_w(0).text_size(12).text_color(v.bad ? t.blocked : t.muted).child(v.note || (asked ? `Asked ${since(now - asked)}.` : ""))))))
    .when(a.track.length > 0, (el) => el.child(h_flex().w_full().gap(5).children(a.track.map((x) => v_flex().flex_1().min_w(0).gap(4).child(div().w_full().h(4).rounded(2).bg(x.state === "now" ? a.now.color : x.state === "past" ? a.now.color + "70" : t.raised)).child(div().text_size(11.5).text_color(x.state === "now" ? t.foreground : t.dim).child(x.say))))))
    .when(a.prs.length > 0, (el) => el.child(part("Pull requests", a.prs.map((p, i) => link(`b-pr-${i}`, p.url, "Open on GitHub").child(div().flex_none().font_medium().text_color(t.foreground).child(p.called)).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(p.title)).when(p.open > 0, (y) => y.child(div().flex_none().text_color("#dcbf7c").child(says(p.open, "comment")))).child(div().flex_none().text_color(p.color).child(p.says))))))
    .when(!!a.task, (el) => el.child(part("Task", link("b-task", a.task.url, `Open in ${a.task.name}`).child(div().flex_none().font_medium().text_color(t.foreground).child(a.task.name)).child(div().text_color(a.task.color).child(a.task.says)))))
    .when(a.crew.length > 0, (el) => el.child(part("Subagents", a.crew.map((what) => div().w_full().truncate().text_size(12.8).text_color(t.foreground).child(what)))))
    .when(work.length > 0, (el) => el.child(part("Work in hand", div().text_size(12.8).text_color(t.foreground).child(work.join(" · "))))));
}
export const note = () => { const n = people().length; return [n ? says(n, "agent") : ""]; };
export const tools = () => null;
