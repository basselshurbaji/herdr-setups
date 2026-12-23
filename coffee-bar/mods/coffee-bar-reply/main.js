// Answers an agent without leaving what you're doing: shows the end of its screen, then sends a choice or a message.
// Works in any layout and for agents on any machine. Props, all optional: { terminal, title, quick: ["Continue"], text, name, mates: [{ id, name, call, about }], collab }; `text` is a message ready to send, to which something can be added.
// `mates` are the agents it can be asked to work with, `collab` puts that first.
// Without a terminal it takes the agent that has waited longest.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, hc, run, props, closeOverlay, theme, checking, home, readTextFile } from "herdr";
import { parse, waiting } from "./screen.js";
import { together } from "./notes.js";

export default class CoffeeBarReply extends View {
  init(_props, cx) {
    this.id = props()?.terminal ?? (waiting(agents())[0] ?? agents().find((a) => a.focused))?.address ?? null;
    this.screen = null; this.error = ""; this.busy = false; this.pressed = 0;
    this.mates = []; this.mate = undefined; // who it should work with: one of `mates`, null for whoever it chooses, undefined for nobody
    this.input = InputState.new({ placeholder: props()?.text ? "Add something (optional)" : "Write a message" });
    this.input.on("submit", (_e, cx) => this.send(this.message(), cx));
    this.handle = cx.focus_handle();
    if (props()?.text || props()?.collab) this.input.focus(); else this.handle.focus();
    if (checking() || !this.id) return;
    // Only with the Chalkboard, as that's where they find each other.
    if (props()?.mates?.length) cx.spawn(async (cx) => { if (!(await readTextFile(`${home()}/.claude/hooks/coffee-bar-board.py`).catch(() => null))) return; this.mates = props().mates; if (props().collab) this.mate = this.mates.length === 1 ? this.mates[0] : null; cx.notify(); });
    cx.spawn(async (cx) => { await this.look(cx); });
    cx.timer.every(1000, (cx) => { cx.spawn(async (cx) => { await this.look(cx); }); });
  }

  get agent() { return agents().find((a) => a.address === this.id); }
  message() { if (this.mate !== undefined) return together(this.mate?.call ?? null, this.input.value()); return [props()?.text, this.input.value().trim()].filter(Boolean).join(" "); }
  close() { closeOverlay(props()?.overlay); }
  visit() { this.close(); run("agent.focus", { terminal: this.id }); }

  async read() { const r = await hc(["read", this.id]); if (r.code !== 0) throw new Error(r.stderr); return parse(r.stdout); }

  async look(cx) {
    if (this.reading) return;
    this.reading = true;
    try {
      const next = await this.read();
      if (JSON.stringify(next) !== JSON.stringify(this.screen)) { this.screen = next; cx.notify(); }
    } catch { if (!this.screen) { this.error = "Couldn't read its screen."; cx.notify(); } }
    this.reading = false;
    // An answer was given and it moved on: nothing left to do here.
    if (this.pressed && Date.now() - this.pressed > 700 && this.agent?.status !== "blocked") this.close();
  }

  /** Picks an answer, but only if the question on the screen is still the one shown here. */
  pick(option, cx) {
    if (this.busy) return;
    this.busy = true; this.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const now = await this.read();
        if (this.agent?.status !== "blocked" || !now.id || now.id !== this.screen?.id) { this.screen = now; this.error = "Its question has changed. Have another look."; }
        else { const r = await hc(["keys", this.id, option.key]); if (r.code === 0) this.pressed = Date.now(); else this.error = "Couldn't send that. Open the terminal to answer."; }
      } catch { this.error = "Couldn't reach it. Open the terminal to answer."; }
      this.busy = false; cx.notify();
    });
  }

  /** Types a message. Herdr refuses it if a question has come up meanwhile, so it can't answer one by accident. */
  send(text, cx) {
    text = text.trim();
    if (!text || this.busy) return;
    this.busy = true; this.error = ""; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", this.id, "--", text]);
        if (r.code === 0) return this.close();
        this.error = /"kind":\s*"blocked"/.test(r.stdout + r.stderr) ? "It's asking something now. Answer that first." : "Couldn't send that. Open the terminal instead.";
      } catch { this.error = "No word back. Check the terminal before sending it again."; }
      this.busy = false; cx.notify();
    });
  }

  key(e, cx) {
    if (e.key === "escape") return this.close();
    const o = this.agent?.status === "blocked" && this.screen?.options.find((o) => o.key === e.key);
    if (o) this.pick(o, cx);
  }

  /** "Collaborate with": everyone it could be, and whoever it chooses. Press again for nobody. */
  choose(t) {
    const chip = (id, label, tip, mate) => { const on = this.mate === mate; return h_flex().id(id).h(28).px(11).items_center().flex_none().rounded_full().border(1).border_color(on ? t.accent : t.input).bg(on ? t.selected : t.raised).text_size(12.5).text_color(on ? t.foreground : t.muted).cursor_pointer().hover((x) => x.text_color(t.foreground)).tooltip(tip)
      .on_click((_e, cx) => { this.mate = on ? undefined : mate; this.input.focus(); cx.notify(); }).child(label); };
    const says = this.mate === undefined ? "" : this.mate ? `Asks it to message ${this.mate.name} and agree who does what first. Write what it's about, or just send.` : "It looks at the Chalkboard, picks whose work fits best and tells you who. Write what it's about, or just send.";
    return v_flex().w_full().flex_none().gap(6).child(h_flex().w_full().gap(6).items_center().flex_wrap().child(div().flex_none().pr(4).text_size(12.5).text_color(t.muted).child("Collaborate with"))
      .children(this.mates.map((m) => chip("w-" + m.id, m.name, m.about || m.name, m))).when(this.mates.length > 1, (el) => el.child(chip("w-any", `Let ${props()?.name ?? "it"} choose`, "It picks from the Chalkboard", null))))
      .when(!!says, (el) => el.child(div().w_full().text_size(12).text_color(t.dim).child(says)));
  }

  render(_cx) {
    const t = theme(), a = this.agent, asked = a?.status === "blocked", options = asked ? this.screen?.options ?? [] : [], quick = props()?.quick ?? ["Continue", "Yes"];
    const button = (id, text, main, click) => h_flex().id(id).min_h(32).px(14).py(6).items_center().flex_none().rounded(8).border(1).border_color(main ? t.solid : t.input).bg(main ? t.solid : t.raised)
      .text_color(main ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer().hover((x) => x.opacity(0.88)).on_click(click).child(text);
    const note = !a ? "Nobody is waiting for you." : asked ? (options.length ? "" : this.screen ? "Answer this one in its terminal." : "") : a.status === "working" ? "It's working. Your message waits its turn." : "";
    return v_flex().id("reply").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).size_full().p(18).gap(12).bg(t.popover).text_color(t.foreground)
      .child(div().w_full().flex_none().truncate().text_size(15).font_semibold().child(props()?.title ?? (a ? a.pane_name || a.title || a.program?.name : "Reply")))
      .when(!!a, (el) => el.child(v_flex().id("screen").w_full().flex_1().min_h(0).overflow_y_scrollbar().px(12).py(10).rounded(8).bg(t.background).font_family("Menlo").text_size(11.5)
        .children((this.screen?.lines ?? ["Reading its screen…"]).map((l) => div().w_full().flex_none().min_h(16).text_color(t.muted).child(l || "\u00a0")))))
      .when(options.length > 0, (el) => el.child(v_flex().w_full().flex_none().gap(6).children(options.map((o) => h_flex().id("o-" + o.key).w_full().px(12).py(8).gap(10).items_start().rounded(8).border(1).border_color(t.input).bg(t.raised)
        .cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => this.pick(o, cx))
        .child(div().flex_none().text_size(12.5).text_color(t.dim).child(o.key)).child(v_flex().flex_1().min_w(0).gap(2).text_size(12.8).child(o.label).when(!!o.more, (el) => el.child(div().text_color(t.muted).child(o.more))))))))
      .when(!!a && !asked && !!props()?.text, (el) => el.child(div().w_full().flex_none().px(12).py(10).rounded(8).bg(t.raised).text_size(13).child(props().text)))
      .when(!!a && !asked, (el) => el.child(Input.new(this.input).h(34).flex_none().px(10).rounded(8).border(1).border_color(t.input).bg(t.background).text_size(12.8).text_color(t.foreground)))
      .when(!!a && !asked && this.mates.length > 0, (el) => el.child(this.choose(t)))
      .child(h_flex().w_full().flex_none().gap(8).items_center().flex_wrap()
        .when(!!a && !asked && this.mate === undefined, (el) => el.children(props()?.text ? [] : quick.slice(0, 4).map((q, i) => button("q-" + i, q, false, (_e, cx) => this.send(q, cx)))))
        .child(div().flex_1().min_w(0).text_size(12).text_color(this.error ? t.blocked : t.dim).child(this.error || (this.busy ? "Sending…" : note)))
        .when(!!a, (el) => el.child(button("visit", "Open terminal", false, () => this.visit())))
        .child(!!a && !asked ? button("send", "Send", true, (_e, cx) => this.send(this.message(), cx)) : button("close", "Close", false, () => this.close())));
  }
}
