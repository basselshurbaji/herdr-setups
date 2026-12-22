import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS, told, shownEffort, commands, choose, GRACE } from "../mods/coffee-bar/effort.js";
import { demoAgents } from "../mods/coffee-bar/demo.js";
const seen = (effort, at = 0, ultra) => told({ effort, effortT: at, ultra });
test("only what the hook told is claimed", () => {
  for (const act of [null, {}, { effort: "odd" }, { effort: "ultra" }, { ultra: true }]) assert.equal(told(act), null);
  assert.equal(seen("high").key, "high"); assert.deepEqual([seen("medium", 0, true).key, seen("medium", 0, true).level], ["ultra", "medium"]);
  assert.deepEqual(shownEffort(null, null, 0), { key: null, pending: false });
});
test("a choice is pending until the hook says the same", () => {
  const pick = { key: "max", at: 1000 };
  assert.deepEqual(shownEffort(null, pick, 9e9), { key: "max", pending: true });
  assert.deepEqual(shownEffort(seen("low", 500), pick, 9e9), { key: "max", pending: true });
  assert.deepEqual(shownEffort(seen("low", 1500), pick, 2000), { key: "max", pending: true });
  assert.deepEqual(shownEffort(seen("low", 9e6), pick, 1001 + GRACE), { key: "low", pending: false });
  assert.deepEqual(shownEffort(seen("max", 1500), pick, 2000), { key: "max", pending: false });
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
test("every level has a hat", async () => { const { HATS, LEVELS } = await import("../mods/coffee-bar/effort.js"); assert.deepEqual(Object.keys(HATS), LEVELS.map((l) => l.key)); });
test("the picker finds the right drawing", async () => { const { POSES } = await import("../mods/coffee-bar/logic.js"), art = readFileSync(new URL("../mods/coffee-bar/effort-art.js", import.meta.url), "utf8");
  assert.ok(art.includes(`ORDER = ${POSES.indexOf("order") * 2}, SHEET = ${POSES.length * 2};`)); });
