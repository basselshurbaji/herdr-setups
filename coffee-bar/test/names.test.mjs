import test from "node:test";
import assert from "node:assert/strict";
import { hire, assist, release, repoName, folderName, MEN, WOMEN } from "../mods/coffee-bar/names.js";
import { LOOKS } from "../mods/coffee-bar/logic.js";
const ids = (n) => Array.from({ length: n }, (_, i) => "t" + i);
test("names are unique, sticky, and freed on closing", () => {
  const a = hire({}, ids(16)); assert.equal(new Set(Object.values(a).map((c) => c.name)).size, 16);
  assert.equal(hire(a, ids(16).reverse()), a);
  const b = hire(release(a, (id) => id === "t3"), ["t99"]); assert.ok(!b.t3); assert.deepEqual(b.t4, a.t4); assert.ok(b.t99.name);
  assert.equal(release(a, () => false), a);
});
test("eight agents get eight faces, and names suit them", () => {
  const a = Object.values(hire({}, ids(8))); assert.equal(new Set(a.map((c) => c.look)).size, 8);
  for (const c of a) assert.ok((LOOKS[c.look].bun ? WOMEN : MEN).some((n) => n[0] === c.name && n[1] === c.arabic));
});
test("helpers get names of their own, and keep them", () => {
  const a = assist({}, ["x", "y", "z"], ["Hatim"]), names = Object.values(a).map((n) => n[0]);
  assert.equal(new Set([...names, "Hatim"]).size, 4);
  const b = assist(a, ["z", "w"], ["Hatim"]); assert.equal(b.z, a.z); assert.ok(b.w && !b.x);
});
test("a full house still hires", () => { assert.equal(Object.keys(hire({}, ids(100))).length, 100); });
test("no name is listed twice", () => { for (const i of [0, 1]) assert.equal(new Set([...MEN, ...WOMEN].map((n) => n[i])).size, MEN.length + WOMEN.length); });
test("repo names", () => {
  assert.equal(repoName("/x/shop/.git\n/x/shop\n"), "shop");
  assert.equal(repoName("/x/shop/.git\n/y/worktrees/fix\n"), "shop");
  assert.equal(repoName("/x/app/.git/modules/lib\n/x/app/lib\n"), "lib");
  assert.equal(repoName("/x/tool.git\n"), "tool");
  assert.equal(folderName("/Users/me", "/Users/me"), "~"); assert.equal(folderName("/a/notes/", "/h"), "notes"); assert.equal(folderName(null), "");
});
