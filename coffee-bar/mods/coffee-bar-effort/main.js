// Chooses how hard an agent thinks. Popup with props { terminal, name, look }. ←/→ move, Enter or a click sets it, Esc closes.
// It types /effort into that agent, only when you choose.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { hc, props, closeOverlay, theme, shared, setShared, layoutOptions } from "herdr";
import { LEVELS, choose, shownEffort } from "./effort.js";
import { wearing } from "./effort-art.js";

export default class CoffeeBarEffort extends View {
  init(_props, cx) {
    const now = this.now().key; this.at = Math.max(0, LEVELS.findIndex((l) => l.key === now)); this.busy = false; this.error = "";
    this.handle = cx.focus_handle(); this.handle.focus();
  }
  seen() { return shared("coffee-bar.efforts")?.[props()?.terminal] ?? null; }
  pick() { return shared("coffee-bar.effort-picks")?.[props()?.terminal] ?? null; }
  now() { return shownEffort(this.seen(), this.pick(), Date.now()); }
  close() { const id = props()?.overlay; if (id) closeOverlay(id); }

  set(key, cx) {
    const id = props()?.terminal; if (this.busy || !id) return;
    if (this.now().key === key) return this.close();
    this.busy = true; this.error = ""; this.at = LEVELS.findIndex((l) => l.key === key); cx.notify();
    cx.spawn(async (cx) => {
      // Noted before it is typed, as typing can wait for your draft: choosing again meanwhile must not type it twice.
      const ultra = this.now().key === "ultra", old = this.pick(), note = (pick) => { const { [id]: _, ...rest } = shared("coffee-bar.effort-picks") ?? {}; setShared("coffee-bar.effort-picks", pick ? { ...rest, [id]: pick } : rest); };
      note({ key, at: Date.now() }); this.error = await choose(id, key, ultra, hc);
      this.busy = false;
      if (this.error) { note(old); return cx.notify(); }
      this.close();
    });
  }

  render(_cx) {
    const t = theme(), now = this.now(), still = layoutOptions().animations === false, on = LEVELS[this.at], n = LEVELS.length;
    return v_flex().id("effort").track_focus(this.handle).w_full().min_h(0).p(12).gap(10).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "right") this.at = (this.at + 1) % n; else if (e.key === "left") this.at = (this.at + n - 1) % n;
        else if (e.key === "enter") return this.set(on.key, cx); else if (e.key === "escape") return this.close(); else return;
        cx.notify();
      })
      .child(h_flex().w_full().gap(8).items_center().child(div().text_size(13).font_semibold().child("Effort")).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(props()?.name ?? "")))
      .child(h_flex().w_full().gap(4).children(LEVELS.map((l, i) => v_flex().id("e-" + l.key).flex_1().min_w(0).pt(6).pb(7).gap(5).items_center().rounded(8).border(1).cursor_pointer()
        .border_color(l.key === now.key ? l.color : t.popover).bg(i === this.at ? t.selected : t.popover).on_hover((over, cx) => { if (over && this.at !== i) { this.at = i; cx.notify(); } }).on_click((_e, cx) => this.set(l.key, cx))
        .child(wearing("c-" + l.key, l.key, props()?.look ?? 0, 2.3, still)).child(div().text_size(11.5).whitespace_nowrap().text_color(l.key === now.key ? l.color : i === this.at ? t.foreground : t.muted).child(l.name)))))
      .child(div().w_full().text_size(12.5).text_color(this.error ? t.blocked : t.foreground).child(this.error || (this.busy ? "Setting it…" : on.say)))
      .child(div().w_full().text_size(11).text_color(t.dim).child(on.key === "max" || on.key === "ultra" ? "For this session only." : "Claude Code also keeps this one for new sessions."));
  }
}
