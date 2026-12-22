// Chooses how hard an agent thinks: a level, and Ultra beside it. Popup with props { terminal, name, look }.
// ←/→ and Enter, or a click, set a level and close it. Space, or a click, switches Ultra and leaves it open. Esc closes.
// The café then types /effort into that agent, only when you choose.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, shared, setShared, layoutOptions } from "herdr";
import { LEVELS, ULTRA, shownEffort } from "./effort.js";
import { wearing } from "./effort-art.js";

export default class CoffeeBarEffort extends View {
  init(_props, cx) {
    const now = this.now().level; this.at = Math.max(0, LEVELS.findIndex((l) => l.key === now));
    this.handle = cx.focus_handle(); this.handle.focus();
  }
  seen() { return shared("coffee-bar.efforts")?.[props()?.terminal] ?? null; }
  pick() { return shared("coffee-bar.effort-picks")?.[props()?.terminal] ?? null; }
  now() { return shownEffort(this.seen(), this.pick()); }
  close() { const id = props()?.overlay; if (id) closeOverlay(id); }

  /** Leaves the typing to the café, as this popup may be gone before it's done. `change` is { level } or { ultra }. */
  set(change) {
    const id = props()?.terminal, at = Date.now(); if (!id) return;
    const put = (key, more) => { const all = shared(key) ?? {}; setShared(key, { ...all, [id]: { ...all[id], ...more } }); };
    put("coffee-bar.effort-asks", { ...change, at });
    put("coffee-bar.effort-picks", Object.fromEntries(Object.entries(change).map(([k, value]) => [k, { value, at }])));
  }
  level(key) { if (this.now().level !== key || this.pick()?.level) this.set({ level: key }); this.close(); }
  ultra() { this.set({ ultra: !this.now().ultra }); }

  render(_cx) {
    const t = theme(), now = this.now(), still = layoutOptions().animations === false, on = LEVELS[this.at], n = LEVELS.length;
    return v_flex().id("effort").track_focus(this.handle).w_full().min_h(0).p(12).gap(10).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "right") this.at = (this.at + 1) % n; else if (e.key === "left") this.at = (this.at + n - 1) % n; else if (e.key === "space") { if (!e.is_held) this.ultra(); }
        else if (e.key === "enter") return this.level(on.key); else if (e.key === "escape") return this.close(); else return;
        cx.notify();
      })
      .child(h_flex().w_full().gap(8).items_center().child(div().text_size(13).font_semibold().child("Effort")).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(props()?.name ?? "")))
      .child(h_flex().w_full().gap(4).children(LEVELS.map((l, i) => v_flex().id("e-" + l.key).flex_1().min_w(0).pt(6).pb(7).gap(5).items_center().rounded(8).border(1).cursor_pointer()
        .border_color(l.key === now.level ? l.color : t.popover).bg(i === this.at ? t.selected : t.popover).on_hover((over, cx) => { if (over && this.at !== i) { this.at = i; cx.notify(); } }).on_click(() => this.level(l.key))
        .child(wearing("c-" + l.key, { level: l.key, ultra: now.ultra }, props()?.look ?? 0, 2.5, still)).child(div().text_size(11.5).whitespace_nowrap().text_color(l.key === now.level ? l.color : i === this.at ? t.foreground : t.muted).child(l.name)))))
      .child(v_flex().w_full().gap(3).child(div().w_full().text_size(12.5).child(on.say))
        .child(div().w_full().text_size(11).text_color(t.dim).child(on.key === "max" ? "For this session only." : "Claude Code also keeps this one for new sessions.")))
      .child(this.mode(t, now.ultra, still));
  }

  /** Ultra: on or off, whatever the level. */
  mode(t, on, still) {
    const knob = div().id("ultra-knob").absolute().top(2).left(on ? 18 : 2).size(16).rounded_full().bg(on ? "#fffaf0" : t.muted);
    return h_flex().id("ultra").w_full().px(12).py(9).gap(12).items_center().rounded(8).border(1).border_color(on ? ULTRA.color : t.border).cursor_pointer().hover((x) => x.bg(t.hover)).tooltip(on ? "Switch it off (Space)" : "Switch it on (Space)").on_click((_e, cx) => { this.ultra(); cx.notify(); })
      .child(v_flex().flex_1().min_w(0).gap(2).child(h_flex().gap(7).items_center().child(div().text_size(12.5).font_semibold().text_color(on ? ULTRA.color : t.foreground).child(ULTRA.name)).child(div().text_size(11).text_color(t.dim).child("goes with any level, for this session only")))
        .child(div().w_full().text_size(11.5).text_color(t.muted).child(ULTRA.say)))
      .child(div().relative().flex_none().w(36).h(20).rounded_full().bg(on ? ULTRA.color : t.selected).child(still ? knob : knob.transition("left", { duration: 140, easing: "ease-out" })));
  }
}
