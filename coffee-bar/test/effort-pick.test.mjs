// The picker, the café and the screen together: a level chosen in the popup arrives, though the popup is gone at once, and one typed in the terminal shows.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const names = "agents panes terminals machines exec shared setShared theme run home props readTextFile settings window checking layoutOptions openOverlay closeOverlay nextCommand spaces updates hc setBadge notify appHome".split(" ");
const stub = { "gpui-kit": "export class View {} export const div = () => {}, image = div, svg = div;", "gpui-base": "export const v_flex = () => {}, h_flex = v_flex;", herdr: names.map((n) => `export const ${n} = (...a) => globalThis.H.${n}?.(...a);`).join("") };
register("data:text/javascript," + encodeURIComponent(`const s = ${JSON.stringify(stub)}; export const resolve = (n, c, next) => (s[n] ? { url: "stub:" + n, shortCircuit: true } : next(n, c)); export const load = (u, c, next) => (u.startsWith("stub:") ? { format: "module", source: s[u.slice(5)], shortCircuit: true } : next(u, c));`));

const store = {}, typed = [], told = []; let closed = 0, answer = { code: 0, stdout: "", stderr: "" }, screen = "", crew = [];
globalThis.H = { shared: (k) => store[k], setShared: (k, v) => (store[k] = v), props: () => ({ terminal: "t1", overlay: "o" }), closeOverlay: () => closed++, notify: (n) => told.push(n), agents: () => crew, layoutOptions: () => ({}),
  hc: async (args) => { if (args[0] === "read") return { code: 0, stdout: screen, stderr: "" }; await new Promise((r) => setTimeout(r, 5)); typed.push(args.at(-1)); return answer; } };
const Picker = (await import("../mods/coffee-bar-effort/main.js")).default, Cafe = (await import("../mods/coffee-bar/main.js")).default;
const pick = (key) => { const p = new Picker(); p.init({}, { focus_handle: () => ({ focus() {} }) }); p.set(key); }, cafe = Object.assign(Object.create(Cafe.prototype), { typing: new Set(), asking: new Set(), known: {}, acts: {} });
const start = (seen) => { for (const k in store) delete store[k]; typed.length = told.length = closed = 0; store["coffee-bar.efforts"] = { t1: { at: 1, ...seen } }; };

test("from Ultra to a level: both commands, once, though the popup has closed", async () => {
  start({ key: "ultra" }); pick("medium"); assert.equal(closed, 1); assert.deepEqual(typed, []);
  await Promise.all([cafe.setEfforts(), cafe.setEfforts()]); await cafe.setEfforts(); assert.deepEqual(typed, ["/effort ultracode off", "/effort medium"]);
});
test("changing your mind before it is typed still switches Ultra off", async () => {
  start({ key: "ultra" }); pick("medium"); pick("high"); await cafe.setEfforts(); assert.deepEqual(typed, ["/effort ultracode off", "/effort high"]);
});
test("a level that never arrived can be chosen again, the current one does nothing", async () => {
  start({ key: "low" }); pick("low"); await cafe.setEfforts(); assert.deepEqual(typed, []);
  pick("max"); await cafe.setEfforts(); pick("max"); await cafe.setEfforts(); assert.deepEqual(typed, ["/effort max", "/effort max"]);
});
test("when it can't be typed you hear so, and the old level shows again", async () => {
  start({ key: "low" }); answer = { code: 1, stdout: "", stderr: "" }; pick("max"); await cafe.setEfforts(); answer = { code: 0, stdout: "", stderr: "" };
  assert.equal(told.length, 1); assert.deepEqual(store["coffee-bar.effort-picks"], {}); assert.equal(cafe.typing.size, 0);
});
test("a choice from before a restart is not typed", async () => {
  start({ key: "low" }); store["coffee-bar.effort-asks"] = { t1: { key: "max", at: Date.now() - 60e3 } }; await cafe.setEfforts(); assert.deepEqual(typed, []); assert.equal(cafe.typing.size, 0);
});
test("typed in the terminal in the middle of an answer: the hat follows, though no step tells the hook", async () => {
  start({ key: "xhigh" }); const line = "─".repeat(60), hana = { address: "t1", app: "claude" }, hat = async (edge, under) => { screen = `⏺ Once upon a time\n${edge}\n❯ \n${line}\n  auto mode on · esc to interrupt${under}\n`; for (const k in cafe.known) cafe.known[k].at = 0; await Promise.all(cafe.levels()); return cafe.effortOf(hana).key; };
  crew = [hana, { address: "vps/t7", app: "claude" }, { address: "t2", app: "codex" }]; cafe.acts = { t1: { effort: "xhigh", effortT: Date.now() - 60e3 } };
  assert.equal(await hat(line, ""), "xhigh"); assert.equal(await hat(line, "   Set effort level to max (this session only): Maximum"), "max"); assert.equal(await hat(line, ""), "max");
  assert.equal(await hat(`${line} ultracode ─`, ""), "ultra"); assert.equal(await hat(line, ""), "max"); assert.deepEqual(Object.keys(cafe.known), ["effort:t1"]);
  crew = []; cafe.levels(); assert.deepEqual(cafe.known, {}); // another session in that terminal starts afresh
});
test("Ultra seen on the screen is switched off for a level, whatever the picker knew", async () => {
  start({ key: "low" }); cafe.known = { "effort:t1": { value: { ultra: true } } }; pick("max"); await cafe.setEfforts(); assert.deepEqual(typed, ["/effort ultracode off", "/effort max"]);
});
