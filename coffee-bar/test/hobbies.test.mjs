import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { HOBBIES, hobbyOf, pick } from "../mods/coffee-bar/hobbies.js";
import { hire } from "../mods/coffee-bar/names.js";
import { LOOKS } from "../mods/coffee-bar/logic.js";
const ids = (n) => Array.from({ length: n }, (_, i) => "t" + i), n = HOBBIES.length;
test("everyone gets a different hobby until the list runs out", () => {
  for (const r of [() => 0, () => 0.5, () => 0.999, () => 1]) assert.equal(new Set(Object.values(hire({}, ids(n), r)).map((c) => c.hobby)).size, n);
  const twice = Object.values(hire({}, ids(n * 2), () => 0.3)).map((c) => c.hobby); for (const h of HOBBIES) assert.equal(twice.filter((k) => k === h.key).length, 2);
});
test("it is drawn by lot", () => { assert.equal(pick([], () => 0), HOBBIES[0].key); assert.equal(pick([], () => 0.99), HOBBIES.at(-1).key); });
test("it is kept, and a crew from before hobbies gets them without losing name or face", () => {
  const old = { t0: { name: "Abla", arabic: "عبلة", look: 2 } }, a = hire(old, ["t0"], () => 0);
  assert.deepEqual(a.t0, { ...old.t0, hobby: HOBBIES[0].key }); assert.equal(old.t0.hobby, undefined);
  assert.equal(hire(a, ["t0"], () => 0.9), a);
  assert.ok(hobbyOf(hire({ t0: { ...old.t0, hobby: "gone" } }, ["t0"], () => 0).t0.hobby));
});
test("each has words and a picture", () => {
  assert.equal(new Set(HOBBIES.map((h) => h.key)).size, n); for (const h of HOBBIES) assert.ok(h.say && h.ms >= 100);
  LOOKS.forEach((_, i) => assert.ok(existsSync(new URL(`../mods/coffee-bar/art/hobby-${i}.svg`, import.meta.url))));
});
