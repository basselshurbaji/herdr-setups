import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS, HATS, told, glimpse, shownEffort, openPicks, commands, choose, GRACE } from "../mods/coffee-bar/effort.js";
import { demoAgents } from "../mods/coffee-bar/demo.js";
const hook = (effort, at = 0) => ({ effort, effortT: at });
test("only what Claude Code told is claimed", () => {
  for (const act of [null, {}, { effort: "odd" }, { effort: "ultra" }, { ultra: true }]) assert.equal(told(act), null);
  assert.equal(told(hook("high")).key, "high"); assert.deepEqual(shownEffort(null, null), { key: null, pending: false }); assert.deepEqual(shownEffort(null, { key: "odd" }), { key: null, pending: false });
});
test("whoever told last is right: the hook at a step, the screen right after a change", () => {
  assert.equal(told(hook("xhigh", 100), { level: "max", at: 200 }).key, "max"); assert.equal(told(hook("xhigh", 300), { level: "max", at: 200 }).key, "xhigh"); assert.equal(told(null, { level: "low", at: 1 }).key, "low");
  const on = told(hook("medium", 5), { ultra: true, ultraAt: 9 }); assert.deepEqual([on.key, on.level], ["ultra", "medium"]); assert.equal(told(null, { ultra: true }).key, "ultra"); assert.equal(told(hook("medium"), { ultra: false }).key, "medium");
});
test("what the screen showed for a moment is kept", () => {
  const max = glimpse(undefined, { level: "max", ultra: false }, 10); assert.deepEqual(glimpse(max, { ultra: true }, 20), { level: "max", at: 10, ultra: true, ultraAt: 20 });
  assert.deepEqual(glimpse(max, {}, 20), max); assert.deepEqual(glimpse(max, { level: "words" }, 20), max);
});
test("a choice shows at once, and is pending until it is told", () => {
  assert.deepEqual(shownEffort(null, { key: "max" }), { key: "max", pending: true }); assert.deepEqual(shownEffort({ key: "low" }, { key: "max" }), { key: "max", pending: true });
  assert.deepEqual(shownEffort({ key: "max" }, { key: "max" }), { key: "max", pending: false }); assert.deepEqual(shownEffort({ key: "low" }, undefined), { key: "low", pending: false });
});
test("what gets typed", async () => {
  assert.deepEqual(commands("ultra"), ["/effort ultracode"]); assert.deepEqual(commands("low", true), ["/effort ultracode off", "/effort low"]); assert.deepEqual(commands("; rm"), []);
  const sent = [], ok = async (a) => { sent.push(a); return { code: 0, stdout: "", stderr: "" }; };
  assert.equal(await choose("t7", "high", false, ok), ""); assert.deepEqual(sent, [["send", "t7", "--", "/effort high"]]);
  assert.match(await choose("t7", "high", true, async () => ({ code: 1, stdout: "", stderr: '{"kind": "blocked"}' })), /asking something/);
  assert.match(await choose("t7", "high", false, async () => { throw new Error(); }), /No word back/);
});
test("the demo has levels we know", () => { for (const a of demoAgents(0)) assert.ok(LEVELS.some((l) => l.key === a.effort)); });
test("the mods that draw effort have the same copy", async () => { // a mod can't import from another
  const { readFileSync } = await import("node:fs"), at = (m, f) => readFileSync(new URL(`../mods/${m}/${f}`, import.meta.url), "utf8");
  for (const f of ["effort.js", "effort-art.js"]) for (const m of ["coffee-bar-effort"]) assert.equal(at(m, f), at("coffee-bar", f)); });
test("every level has a hat", () => { assert.deepEqual(Object.keys(HATS), LEVELS.map((l) => l.key)); });
test("the picker finds the right drawing", async () => { const { POSES } = await import("../mods/coffee-bar/logic.js"), art = readFileSync(new URL("../mods/coffee-bar/effort-art.js", import.meta.url), "utf8");
  assert.ok(art.includes(`ORDER = ${POSES.indexOf("order") * 2}, SHEET = ${POSES.length * 2};`)); });
test("a choice goes once it's answered, or its session is over", () => {
  const left = (key, was, seen, now = 200) => Object.keys(openPicks({ t1: { key, at: 100 } }, was, { t1: seen }, now)).length, late = 101 + GRACE;
  assert.equal(left("max", {}, null, late), 1); assert.equal(left("max", { t1: { key: "low" } }, null), 0); // not known yet, and ended
  assert.equal(left("max", {}, told(hook("low", 50)), late), 1); assert.equal(left("max", {}, told(hook("low", 150))), 1); assert.equal(left("max", {}, told(hook("max", 150))), 0); assert.equal(left("max", {}, told(hook("low", 150)), late), 0);
  assert.equal(left("low", {}, told(hook("low", 50))), 1); // the same as it told before, but another choice may be on its way
});
test("Ultra is answered by the screen, whatever the level", () => {
  const left = (key, act, screen, now = 200) => Object.keys(openPicks({ t1: { key, at: 100 } }, {}, { t1: told(act, screen) }, now)).length, late = 101 + GRACE;
  assert.equal(left("ultra", hook("max", 150), { ultra: false, ultraAt: 150 }), 1); assert.equal(left("ultra", hook("max", 50), { ultra: true, ultraAt: 150 }), 0); assert.equal(left("ultra", hook("max", 50), { ultra: false, ultraAt: 150 }, late), 0);
  assert.equal(left("max", hook("low", 50), { ultra: true, ultraAt: 150 }), 1); assert.equal(left("max", hook("max", 150), { ultra: true, ultraAt: 150 }), 1); assert.equal(left("max", hook("max", 150), { ultra: false, ultraAt: 150 }), 0);
});
