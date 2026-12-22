import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS, HATS, COLUMNS, columnOf, lift, wordFor, told, glimpse, shownEffort, openPicks, commands, choose, GRACE } from "../mods/coffee-bar/effort.js";
import { demoAgents } from "../mods/coffee-bar/demo.js";
const hook = (effort, at = 0) => ({ effort, effortT: at }), both = (e) => [e.level, e.ultra];
test("only what Claude Code told is claimed", () => {
  for (const act of [null, {}, { effort: "odd" }, { effort: "ultra" }, { ultra: true }]) assert.equal(told(act), null);
  assert.deepEqual(both(told(hook("high"))), ["high", false]); assert.deepEqual(shownEffort(null, null), { level: null, ultra: false, pending: false }); assert.deepEqual(shownEffort(null, { level: { value: "odd" } }), { level: null, ultra: false, pending: false });
});
test("whoever told last is right: the hook at a step, the screen right after a change", () => {
  assert.equal(told(hook("xhigh", 100), { level: "max", levelAt: 200 }).level, "max"); assert.equal(told(hook("xhigh", 300), { level: "max", levelAt: 200 }).level, "xhigh"); assert.equal(told(null, { level: "low", levelAt: 1 }).level, "low");
});
test("Ultra is on beside any level, also one that isn't known", () => {
  assert.deepEqual(both(told(hook("medium", 5), { ultra: true, ultraAt: 9 })), ["medium", true]); assert.deepEqual(both(told(null, { ultra: true })), [null, true]); assert.deepEqual(both(told(hook("max"), { ultra: false })), ["max", false]); assert.equal(told(null, { ultra: false }), null);
  assert.deepEqual([wordFor({ level: "high", ultra: true }), wordFor({ level: "max" }), wordFor({ level: null, ultra: true }), wordFor({})], ["High + Ultra", "Max", "Ultra", ""]);
});
test("what the screen showed for a moment is kept", () => {
  const max = glimpse(undefined, { level: "max", ultra: false }, 10); assert.deepEqual(glimpse(max, { ultra: true }, 20), { level: "max", levelAt: 10, ultra: true, ultraAt: 20 });
  assert.deepEqual(glimpse(max, {}, 20), max); assert.deepEqual(glimpse(max, { level: "words" }, 20), max);
});
test("a choice shows at once, and is pending until it is told", () => {
  const low = { level: "low", ultra: false }, max = { level: { value: "max", at: 1 } }, ultra = { ultra: { value: true, at: 1 } };
  assert.deepEqual(shownEffort(null, max), { level: "max", ultra: false, pending: true }); assert.deepEqual(shownEffort(low, max), { level: "max", ultra: false, pending: true }); assert.deepEqual(shownEffort({ level: "max", ultra: false }, max), { level: "max", ultra: false, pending: false });
  assert.deepEqual(shownEffort(low, ultra), { level: "low", ultra: true, pending: true }); assert.deepEqual(shownEffort({ level: "low", ultra: true }, { ultra: { value: false, at: 1 } }), { level: "low", ultra: false, pending: true }); assert.deepEqual(shownEffort(low, { ...max, ...ultra }), { level: "max", ultra: true, pending: true });
  assert.deepEqual(shownEffort(low, undefined), { ...low, pending: false }); assert.deepEqual(shownEffort(low, { key: "max", at: 1 }), { ...low, pending: false }); // as the version before kept it
});
test("what gets typed: the level and Ultra, each on its own", async () => {
  assert.deepEqual(commands({ ultra: true }), ["/effort ultracode"]); assert.deepEqual(commands({ ultra: false }), ["/effort ultracode off"]); assert.deepEqual(commands({ level: "low" }), ["/effort low"]); assert.deepEqual(commands({ level: "max", ultra: true, at: 5 }), ["/effort ultracode", "/effort max"]);
  assert.deepEqual(commands({ level: "; rm" }), []); assert.deepEqual(commands({ ultra: "yes" }), []); assert.deepEqual(commands({}), []);
  const sent = [], ok = async (a) => { sent.push(a); return { code: 0, stdout: "", stderr: "" }; };
  assert.equal(await choose("t7", { level: "high" }, ok), ""); assert.deepEqual(sent, [["send", "t7", "--", "/effort high"]]);
  assert.match(await choose("t7", { ultra: false }, async () => ({ code: 1, stdout: "", stderr: '{"kind": "blocked"}' })), /asking something/);
  assert.match(await choose("t7", { level: "high" }, async () => { throw new Error(); }), /No word back/);
});
test("the demo has levels we know", () => { for (const a of demoAgents(0)) assert.ok(LEVELS.some((l) => l.key === a.effort)); });
test("the mods that draw effort have the same copy", async () => { // a mod can't import from another
  const { readFileSync } = await import("node:fs"), at = (m, f) => readFileSync(new URL(`../mods/${m}/${f}`, import.meta.url), "utf8");
  for (const f of ["effort.js", "effort-art.js"]) for (const m of ["coffee-bar-effort"]) assert.equal(at(m, f), at("coffee-bar", f)); });
test("every level has a hat, and one on fire", () => { assert.deepEqual(Object.keys(HATS), COLUMNS); assert.deepEqual([columnOf({ level: "max" }), columnOf({ level: "max", ultra: true }), columnOf({ level: null }), columnOf({ level: null, ultra: true })], [5, 11, 0, 6]);
  for (const key of COLUMNS) assert.ok(lift({ level: key, ultra: true }) > lift({ level: key })); assert.equal(lift({}), 0);
  const cells = readFileSync(new URL("../mods/coffee-bar/art/effort-hats.svg", import.meta.url), "utf8").match(/<svg x=/g).length; assert.equal(cells, COLUMNS.length * 4); });
test("the picker finds the right drawing", async () => { const { POSES } = await import("../mods/coffee-bar/logic.js"), art = readFileSync(new URL("../mods/coffee-bar/effort-art.js", import.meta.url), "utf8");
  assert.ok(art.includes(`ORDER = ${POSES.indexOf("order") * 2}, SHEET = ${POSES.length * 2};`)); });
const left = (pick, was, seen, now = 200) => Object.keys(openPicks({ t1: pick }, was, { t1: seen }, now).t1 ?? {}).join(), late = 101 + GRACE;
test("a level goes once it's answered, or its session is over", () => {
  const max = { level: { value: "max", at: 100 } };
  assert.equal(left(max, {}, null, late), "level"); assert.equal(left(max, { t1: { level: "low" } }, null), ""); // not known yet, and ended
  assert.equal(left(max, {}, told(hook("low", 50)), late), "level"); assert.equal(left(max, {}, told(hook("low", 150))), "level"); assert.equal(left(max, {}, told(hook("max", 150))), ""); assert.equal(left(max, {}, told(hook("low", 150)), late), "");
  assert.equal(left({ level: { value: "low", at: 100 } }, {}, told(hook("low", 50))), "level"); // the same as it told before, but another choice may be on its way
});
test("Ultra is answered by the screen, and the level on its own", () => {
  const on = { ultra: { value: true, at: 100 } }, two = { level: { value: "max", at: 100 }, ...on }, at = (act, ultra, t = 150) => told(act, { ultra, ultraAt: t });
  assert.equal(left(on, {}, at(hook("max", 150), false)), "ultra"); assert.equal(left(on, {}, at(hook("max", 50), true)), ""); assert.equal(left(on, {}, at(hook("max", 50), false), late), ""); assert.equal(left(on, {}, at(hook("max", 150), true, 50)), "ultra");
  assert.equal(left(two, {}, at(hook("low", 50), true)), "level"); assert.equal(left(two, {}, at(hook("max", 150), false)), "ultra"); assert.equal(left(two, {}, at(hook("max", 150), true)), ""); assert.equal(left({ key: "max", at: 100 }, {}, at(hook("low", 50), false)), "");
});
