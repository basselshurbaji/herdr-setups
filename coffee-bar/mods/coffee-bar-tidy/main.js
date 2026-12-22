// "Who can go home?": a list to tick, then one command with the ticked ids.
// Props: { items: [{ id, name, label, why, note }], command }. Runs `<command>:<id>,<id>`.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme } from "herdr";

export default class CoffeeBarTidy extends View {
  init(_props, cx) { this.off = new Set(); this.handle = cx.focus_handle(); this.handle.focus(); }

  go(ids) { closeOverlay(props()?.overlay); if (ids.length) run(`${props().command}:${ids.join(",")}`); }

  render(_cx) {
    const t = theme(), items = props()?.items ?? [], on = items.filter((i) => !this.off.has(i.id));
    const button = (id, text, main, click) => h_flex().id(id).h(32).px(14).items_center().flex_none().rounded(8).border(1).border_color(main ? t.solid : t.input).bg(main ? t.solid : t.raised)
      .text_color(main ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer().hover((x) => x.opacity(0.88)).on_click(click).child(text);
    return v_flex().id("tidy").track_focus(this.handle).on_key_down((e) => { if (e.key === "escape") this.go([]); }).w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(div().text_size(15).font_semibold().child("Ready to go home"))
      .child(div().pt(6).pb(12).text_size(12.5).text_color(t.muted).child("Closes these sessions. Your files stay as they are, and Claude Code sessions can be resumed from New agent."))
      .child(v_flex().id("list").w_full().max_h(340).overflow_y_scrollbar().gap(2).children(items.map((i) => { const yes = !this.off.has(i.id);
        return h_flex().id("t-" + i.id).w_full().px(8).py(7).gap(10).items_center().rounded(7).cursor_pointer().hover((x) => x.bg(t.hover))
          .on_click((_e, cx) => { if (yes) this.off.add(i.id); else this.off.delete(i.id); cx.notify(); })
          .child(div().size(16).flex_none().flex().items_center().justify_center().rounded(4).border(1).border_color(yes ? t.solid : t.input).bg(yes ? t.solid : t.background)
            .when(yes, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(11).text_color(t.solid_foreground))))
          .child(div().flex_none().text_size(13).child(i.name)).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(i.label))
          .child(div().flex_none().text_size(12).text_color(t.dim).child([i.why, i.note].filter(Boolean).join(", "))); })))
      .child(h_flex().pt(16).gap(8).justify_end().child(button("cancel", "Cancel", false, () => this.go([]))).when(on.length > 0, (el) => el.child(button("go", `Close ${on.length}`, true, () => this.go(on.map((i) => i.id))))));
  }
}
