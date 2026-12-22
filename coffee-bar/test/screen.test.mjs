import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync as read } from "node:fs";
import { parse, waiting } from "../mods/coffee-bar-reply/screen.js";
const screen = (n) => read(new URL(`screens/${n}.txt`, import.meta.url), "utf8"), keys = (p) => p.options.map((o) => o.key).join("");
test("the café and the reply dialog read screens the same way", () => assert.equal(read(new URL("../mods/coffee-bar/screen.js", import.meta.url), "utf8"), read(new URL("../mods/coffee-bar-reply/screen.js", import.meta.url), "utf8")));
test("a question with choices, without the one that needs typing", () => { const p = parse(screen("question")); assert.equal(p.question, "Tea or coffee?"); assert.deepEqual(p.options, [{ key: "1", label: "Tea", more: "Go with tea." }, { key: "2", label: "Coffee", more: "Go with coffee." }]); });
test("a permission says what it's for", () => { const p = parse(screen("permission")); assert.equal(p.about, "Create the empty made.txt file"); assert.equal(keys(p), "1234"); assert.ok(p.lines.some((l) => l.includes("touch made.txt"))); assert.ok(!p.lines.some((l) => l.includes("auto mode"))); });
test("another command is another question, a moved cursor isn't", () => { const s = screen("permission");
  assert.notEqual(parse(s).id, parse(s.replace("touch made.txt", "rm made.txt")).id);
  assert.equal(parse(s).id, parse(s.replace("❯ 1. Yes", "  1. Yes").replace("  4. No", "❯ 4. No")).id); });
test("a finished turn shows the answer, not the empty prompt", () => { const r = "─".repeat(40); assert.deepEqual(parse(`⏺ All done.\n\n\n\n${r}\n❯ \n${r}\n  ? for shortcuts\n`).lines, ["⏺ All done."]); });
test("no choices: an idle prompt, a list in an answer, tick boxes", () => {
  assert.equal(keys(parse(screen("idle"))), ""); assert.equal(parse(screen("idle")).id, "");
  assert.equal(keys(parse("Two ways:\n 1. Rewrite it\n 2. Leave it\n\n❯ ")), "");
  const p = parse("Which?\n ❯ 1. [ ] A\n   2. [x] B\n"); assert.equal(keys(p), ""); assert.ok(p.id); });
test("questions first, then finished turns, longest wait first", () => assert.deepEqual(waiting([{ status: "done", since: 1 }, { status: "blocked", since: 9 }, { status: "idle", since: 0 }, { status: "blocked", since: 5 }]).map((a) => a.since), [5, 9, 1]));
