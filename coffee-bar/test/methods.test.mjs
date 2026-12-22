import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
// A second method of the same name silently replaces the first one, and so does a value kept under a method's name: calling that breaks the view.
test("no view has two methods, or a method and a value, of one name", () => {
  const mods = new URL("../mods/", import.meta.url);
  for (const mod of readdirSync(mods)) for (const file of readdirSync(new URL(mod + "/", mods)).filter((f) => f === "main.js")) {
    const text = readFileSync(new URL(`${mod}/${file}`, mods), "utf8"), names = [...text.matchAll(/^ {2}(?:async |get )?(\w+)\(.*\) \{/gm)].map((m) => m[1]);
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], mod);
    const kept = new Set([...text.matchAll(/this\.(\w+)\s*(?:=(?![=>])|\?\?=|\|\|=)/g)].map((m) => m[1])); assert.deepEqual(names.filter((n) => kept.has(n)), [], mod); } });
