// The Reply dialog against a terminal that behaves as Claude Code's does: what you chose arrives once, and nothing does when the question has changed.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const names = "agents panes terminals machines exec shared setShared theme run home props readTextFile settings window checking layoutOptions openOverlay closeOverlay nextCommand spaces updates hc setBadge notify appHome focused pickFolder".split(" ");
const stub = { "gpui-kit": "export class View {} export const div = () => {}, image = div, svg = div;", "gpui-base": "export const v_flex = () => {}, h_flex = v_flex, Input = {}, InputState = { new: () => { let v = \"\"; return { on() {}, focus() {}, value: () => v, set_value: (x) => (v = x) }; } };", herdr: names.map((n) => `export const ${n} = (...a) => globalThis.H.${n}?.(...a);`).join("") };
register("data:text/javascript," + encodeURIComponent(`const s = ${JSON.stringify(stub)}; export const resolve = (n, c, next) => (s[n] ? { url: "stub:" + n, shortCircuit: true } : next(n, c)); export const load = (u, c, next) => (u.startsWith("stub:") ? { format: "module", source: s[u.slice(5)], shortCircuit: true } : next(u, c));`));

const ROWS = ["1", "2", "3", "go"]; let term, crew, closed = 0;
const draw = (s) => { const c = (r) => (s.cursor === r ? "❯" : " "), b = (k) => (s.many ? `[${s.on.has(k) ? "✔" : " "}] ` : "");
  return `${"─".repeat(60)}\n  Ask · T\n\n  ${s.asks}\n  ${c("1")} 1. ${b("1")}A\n       a\n  ${c("2")} 2. ${b("2")}B\n       b\n  ${c("3")} 3. ${b("3")}${s.text || "Type something else"}\n${s.many ? `  ${c("go")}    Submit\n` : ""}\n  esc to cancel\n`; };
const press = (k) => { const s = term, i = ROWS.indexOf(s.cursor); if (s.deaf) return; if (k === "down") s.cursor = ROWS[Math.min(i + 1, 3)]; else if (k === "up") s.cursor = ROWS[Math.max(i - 1, 0)]; else if (k === "enter") { assert.equal(s.cursor, "go"); s.sent++; crew[0].status = "working"; }
  else if (!s.many) { if (s.cursor === "3") s.text += k; else if (k === "3") s.cursor = "3"; else { s.picked = k; s.sent++; crew[0].status = "working"; } } else { assert.ok(i < 2); if (!s.on.delete(k)) s.on.add(k); } s.after?.(k); };
globalThis.H = { props: () => ({ terminal: "t1", overlay: "o" }), agents: () => crew, closeOverlay: () => closed++, checking: () => true, home: () => "/h",
  hc: async (args) => { const [what, ...rest] = args; if (what === "read") return { code: 0, stdout: draw(term), stderr: "" };
    if (what === "keys") rest.slice(1).forEach((k) => setTimeout(() => press(k), 3)); // it shows a moment after hc is back
    else { assert.deepEqual(rest.slice(0, 3), ["--force", "t1", "--"]); assert.equal(term.cursor, "3"); term.text = rest[3]; if (term.many) { term.on.add("3"); term.cursor = "go"; } else { term.sent++; crew[0].status = "working"; } }
    return { code: 0, stdout: "", stderr: "" }; } };
const Reply = (await import("../mods/coffee-bar-reply/main.js")).default;
async function open(state) { term = { on: new Set(), cursor: "1", text: "", sent: 0, asks: "Which?", ...state }; crew = [{ address: "t1", status: "blocked" }]; const jobs = [], cx = { focus_handle: () => ({ focus() {}, is_focused: () => d.away !== true }), notify() {}, sleep: () => new Promise((r) => setTimeout(r, 4)), spawn: (f) => jobs.push(f(cx)) };
  const d = new Reply(); d.init({}, cx); d.show(await d.read()); return { d, cx, done: async () => { await Promise.all(jobs); await new Promise((r) => setTimeout(r, 9)); } }; }

test("ticks and your own words arrive together, once", async () => { const { d, cx, done } = await open({ many: true, on: new Set(["1"]) }); assert.deepEqual([...d.ticked], ["1"]);
  d.key({ key: "1" }, cx); d.key({ key: "2" }, cx); d.answer.set_value(" 2 more\nplease "); d.reply(cx); d.reply(cx); await done(); assert.equal(d.error, ""); assert.deepEqual([...term.on].sort(), ["2", "3"]); assert.equal(term.text, "2 more please"); assert.equal(term.sent, 1); });
test("your own answer to a single choice", async () => { const { d, cx, done } = await open(); d.answer.set_value("Water"); d.reply(cx); await done(); assert.equal(term.text, "Water"); assert.equal(term.sent, 1); });
test("a number picks a choice, but not while you write", async () => { const { d, cx, done } = await open(); d.away = true; d.key({ key: "2" }, cx); await done(); assert.equal(term.sent, 0); d.away = false; d.key({ key: "2" }, cx); await done(); assert.equal(term.picked, "2"); });
test("a choice while something is being written there leaves that alone", async () => { const { d, cx, done } = await open({ cursor: "3", text: "hm" }); d.pick(d.screen.options[0], cx); await done(); assert.equal(term.picked, "1"); assert.equal(term.text, "hm"); });
test("nothing is sent once the question has changed, before or halfway", async () => { let { d, cx, done } = await open({ many: true }); d.tick("1", cx); term.asks = "Delete it?"; d.reply(cx); await done(); assert.match(d.error, /has changed/); assert.equal(term.on.size, 0); assert.equal(d.ticked.size, 0);
  ({ d, cx, done } = await open({ many: true, after() { this.asks = "Delete it?"; } })); d.tick("1", cx); d.reply(cx); await done(); assert.match(d.error, /has changed/); assert.equal(term.sent, 0); });
test("it says so when nothing is chosen, someone is writing there, or it doesn't react", async () => { let { d, cx, done } = await open({ many: true }); d.reply(cx); assert.match(d.error, /Tick something/);
  ({ d, cx, done } = await open({ text: "mine", cursor: "3" })); d.answer.set_value("Water"); d.reply(cx); await done(); assert.match(d.error, /Something else is written/); assert.equal(term.text, "mine");
  ({ d, cx, done } = await open({ many: true, deaf: true })); d.tick("1", cx); d.reply(cx); await done(); assert.match(d.error, /didn't react/); assert.equal(term.sent, 0); });
