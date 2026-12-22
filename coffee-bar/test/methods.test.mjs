import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
// A second method of the same name silently replaces the first one.
test("no view has two methods of one name", () => {
  const mods = new URL("../mods/", import.meta.url);
  for (const mod of readdirSync(mods)) for (const file of readdirSync(new URL(mod + "/", mods)).filter((f) => f === "main.js")) {
    const names = [...readFileSync(new URL(`${mod}/${file}`, mods), "utf8").matchAll(/^ {2}(?:async |get )?(\w+)\(.*\) \{/gm)].map((m) => m[1]);
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], mod); } });
