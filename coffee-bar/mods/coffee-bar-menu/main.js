// The menu behind a ticket's three dots, opened as a popup with props { items: [{ label, command, icon }] }.
// ↑/↓ move, Enter runs, Esc or a click beside it closes.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme } from "herdr";

export default class CoffeeBarMenu extends View {
  init(_props, cx) { this.at = 0; this.handle = cx.focus_handle(); this.handle.focus(); }

  choose(item) { closeOverlay(props()?.overlay); if (item) run(item.command); }

  render(_cx) {
    const t = theme(), items = props()?.items ?? [], n = items.length || 1;
    return v_flex().id("menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % n;
        else if (e.key === "up") this.at = (this.at + n - 1) % n;
        else if (e.key === "enter") this.choose(items[this.at]);
        else if (e.key === "escape") closeOverlay(props()?.overlay);
        else return;
        cx.notify();
      })
      .children(items.map((item, i) => h_flex().id(`mi-${i}`).h(31).px(8).gap(9).rounded(7).items_center().cursor_pointer().text_color(t.foreground)
        .when(i === this.at, (el) => el.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => this.choose(item))
        .child(svg(`mods/coffee-bar-menu/${item.icon}.svg`).size(14).flex_none().text_color(t.muted)).child(div().flex_1().child(item.label))));
  }
}
