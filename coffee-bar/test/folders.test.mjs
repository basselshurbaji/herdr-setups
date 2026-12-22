import test from "node:test";
import assert from "node:assert/strict";
import { expand, tilde, lookIn, offer } from "../mods/coffee-bar-new/folders.js";
const H = "/home/me", dirs = { "/home/me": ["code", "Music", ".config"], "/home/me/code": ["shop", "shop-web", "blog"], "/": ["etc"] };
test("typed paths", () => {
  assert.equal(expand("~/code/", H), "/home/me/code"); assert.equal(expand("/", H), "/"); assert.equal(expand("code", H), null); assert.equal(expand("~", null), null);
  assert.equal(tilde("/home/me/code", H), "~/code"); assert.equal(tilde("/home/melon", H), "/home/melon");
});
test("completing a path", () => {
  assert.equal(lookIn("~/co", H), H); assert.equal(lookIn("~/code/", H), "/home/me/code"); assert.equal(lookIn("/e", H), "/"); assert.equal(lookIn("x", H), null);
  assert.deepEqual(offer("~/CO", [], dirs, H), ["/home/me/code"]);
  assert.deepEqual(offer("~/code/", [], dirs, H).length, 3);
  assert.deepEqual(offer("~/", [], dirs, H), ["/home/me/code", "/home/me/Music"]);
  assert.deepEqual(offer("~/.c", [], dirs, H), ["/home/me/.config"]);
  assert.deepEqual(offer("/e", [], dirs, H), ["/etc"]);
});
test("searching finds recent folders and their neighbours", () => {
  const recent = ["/home/me/code/blog"];
  assert.deepEqual(offer("", recent, dirs, H), recent);
  assert.deepEqual(offer("shop", recent, dirs, H), ["/home/me/code/shop", "/home/me/code/shop-web"]);
  assert.deepEqual(offer("web", recent, dirs, H), ["/home/me/code/shop-web"]);
});
