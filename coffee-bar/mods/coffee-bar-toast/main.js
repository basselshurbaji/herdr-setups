// Herdr's notifications, also sent to the system while you're in another app. Use it in any layout: "toast": "coffee-bar-toast".
// A layout can offer a switch for it: options.alerts, on unless false.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, window, exec, layoutOptions, checking, appHome } from "herdr";
import { VERSION, HELPER, SEND } from "./notifier.js";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };
// The words go in as arguments, never as part of the script.
const MAC = ["-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)", "-e", "end run"];

export default class CoffeeBarToast extends View {
  init() {
    const w = window(), p = props() ?? {};
    if (checking() || !w || w.active || layoutOptions().alerts === false || !p.title) return;
    const title = String(p.title).slice(0, 120), body = String(p.body ?? "").slice(0, 240);
    if (w.platform === "macos") {
      const notice = JSON.stringify({ title, body, action: p.action }), plain = () => exec("osascript", [...MAC, title, body]).catch(() => {}); // a click on this one does nothing
      exec("sh", ["-c", SEND, "sh", `${appHome()}/coffee-bar`, VERSION, HELPER, notice, appHome()], { timeout: 15000 }).then((r) => { if (r.code !== 0) { console.error(r.stderr); plain(); } }).catch(plain);
    }
    if (w.platform === "linux") exec("notify-send", ["--app-name=Herdr", "--", title, body]).catch(() => {});
  }

  render(_cx) {
    const t = theme(), p = props() ?? {}, text = (value) => (p.fitHeight ? div().child(value) : div().truncate().child(String(value).split("\n", 1)[0]));
    return h_flex().id("toast").w_full().px(18).gap(12).items_center().bg(t.popover).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(!!p.fitHeight, (el) => el.min_h(70).flex_none().py(12)).when(!p.fitHeight, (el) => el.h_full())
      .on_click(() => { if (p.action?.name) run(p.action.name, p.action.args ?? {}); closeOverlay(p.overlay); })
      .child(p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]))
      .child(v_flex().flex_1().min_w(0).overflow_hidden().child(text(p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
        .when(!!p.body, (el) => el.child(text(p.body).text_size(12).text_color(t.muted))));
  }
}
