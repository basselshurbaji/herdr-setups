// A look at a subagent's session: what it was asked, what it says and does, live. Only for reading. `v` is the view of main.js.
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView } from "gpui-base";
import { shared, setShared, settings } from "herdr";
import { exec } from "./computer.js";
import { READ, parts } from "./transcript.js";

const EVERY = 1500;
/** { terminal, id, name, log } of the subagent you clicked in the café, while you're on its agent. */
export const peek = (v) => { const p = shared("coffee-bar.peek"); return p && p.terminal === v.pane()?.terminal ? p : null; };

export function init(v) { v.end = ScrollHandle.new(); v.items = []; v.wide = new Set(); }

export function tick(v, cx) {
  const p = peek(v), log = p?.log ?? null;
  if (log !== v.log) { v.log = log; v.items = []; v.size = ""; v.what = ""; v.over = false; v.error = ""; v.at = 0; v.busy = false; v.wide.clear(); cx.notify(); }
  if (!log || v.busy || Date.now() - v.at < EVERY) return;
  v.busy = true;
  cx.spawn(async (cx) => {
    const r = await exec("sh", ["-c", READ, "sh", log, v.size], { timeout: 10000 }).catch(() => ({ code: 1 }));
    if (v.log !== log) return;
    v.busy = false; v.at = Date.now();
    if (r.code !== 0) { v.error = "Its session can't be read. Claude Code may have removed it."; cx.notify(); return; }
    const { size, what, over, items } = parts(r.stdout, v.size); if (!items && what === v.what && over === v.over && !v.error) return;
    const at = v.end.offset().y + v.end.viewport_size().height >= v.end.content_size().height - 40; // still at the end: stay there
    Object.assign(v, { size, what, over, error: "" }); if (items) { v.items = items; if (at) v.end.scroll_to_item(items.length); }
    cx.notify();
  });
}

export const note = (v) => (v.log ? [v.what, v.over ? "finished" : v.size ? "working" : ""] : []);

export function tools(v, t, leave) {
  return !v.log ? null : h_flex().id("close-peek").h(24).px(9).items_center().flex_none().rounded(6).border(1).border_color(t.border).text_size(12).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
    .on_click(() => { setShared("coffee-bar.peek", null); leave(); }).child("Close");
}

export function body(v, t) {
  if (!v.log || v.error || !v.items.length) return div().flex_1().p(18).text_size(13).text_color(t.dim).child(!v.log ? "Click a subagent in the café to see its session here." : v.error || "Reading its session…");
  const mono = settings().font_family ?? "JetBrains Mono", toggle = (id) => (_e, cx) => { v.wide.has(id) ? v.wide.delete(id) : v.wide.add(id); cx.notify(); };
  const lines = (id, text, few, all) => { const l = text.split("\n"), n = v.wide.has(id) ? all : few; return { rows: l.slice(0, n), more: l.length - n }; };
  const block = (rows, more, color) => v_flex().w_full().min_w(0).font_family(mono).text_size(11.5).text_color(color).children(rows.map((l) => div().w_full().min_h(17).child(l || "\u00a0"))).when(more > 0, (el) => el.child(div().text_color(t.dim).child(`… ${more} more lines`)));
  const item = (x) => {
    if (x.kind === "say") return div().w_full().text_size(13).text_color(t.foreground).child(TextView.markdown("m-" + x.id, x.text).raw_html(false).selectable(true));
    if (x.kind === "do") { const o = lines(x.id, x.out, 3, 80), open = v.wide.has(x.id);
      return v_flex().id("d-" + x.id).w_full().px(10).py(7).gap(4).rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(toggle(x.id))
        .child(h_flex().w_full().gap(8).items_center().text_size(12.5).child(div().size(6).flex_none().rounded_full().bg(x.bad ? t.blocked : x.done ? t.done : t.working)).child(div().flex_none().font_medium().text_color(t.foreground).child(x.tool)).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(x.what)))
        .when(open && !!x.full, (el) => el.child(div().w_full().pl(14).child(block(x.full.split("\n").slice(0, 80), 0, t.muted)))).when(!!x.out, (el) => el.child(div().w_full().pl(14).child(block(o.rows, o.more, t.dim)))); }
    const task = x.kind === "task", o = lines(x.id, x.text, task ? 4 : 1e4, 1e4);
    return v_flex().id("d-" + x.id).w_full().px(13).py(10).gap(5).rounded(10).bg(t.raised).border(1).border_color(task ? t.border : t.accent).child(div().text_size(12).text_color(t.dim).child(task ? "Asked" : "Its report"))
      .when(task, (el) => el.cursor_pointer().on_click(toggle(x.id)).child(v_flex().w_full().text_size(13).text_color(t.foreground).children(o.rows.map((l) => div().w_full().min_h(18).child(l || "\u00a0"))).when(o.more > 0, (y) => y.child(div().text_color(t.dim).child(`… ${o.more} more lines`)))))
      .when(!task, (el) => el.child(div().w_full().text_size(13).text_color(t.foreground).child(TextView.markdown("m-" + x.id, x.text).raw_html(false).selectable(true))));
  };
  return v_flex().id("peek").w_full().flex_1().min_h(0).overflow_y_scrollbar().track_scroll(v.end).children(v.items.map((x) => div().w_full().flex_none().px(16).pt(10).child(item(x)))).child(div().h(16).flex_none());
}
