import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync as read } from "node:fs";
import { parse, waiting, effortOn } from "../mods/coffee-bar-reply/screen.js";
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
test("the prompt tells the effort: the level for a moment, Ultra all the time", () => {
  const r = "─".repeat(48), at = (edge, under, above = "⏺ All done.") => effortOn(`${above}\n${edge}\n❯\u00a0\n${r}\n  ⏵⏵ auto mode on (shift+tab to cycle) · ← 1 agent${under}\n`), none = { level: undefined, ultra: false }, on = `${r} ultracode ─`, named = `${r} grinder-test ─`;
  assert.deepEqual(at(r, "    ◈ max · /effort"), { level: "max", ultra: false }); assert.deepEqual(at(r, ""), none); assert.deepEqual(at(on, ""), { level: undefined, ultra: true });
  assert.deepEqual(at(on, "\n                  ◉ xhigh · ultracode · /effort"), { level: "xhigh", ultra: true }); assert.deepEqual(at(r, "   Set effort level to max (this session only): Maximum capability"), { level: "max", ultra: false });
  assert.deepEqual(at(named, ""), { level: undefined, ultra: undefined }); assert.deepEqual(at(named, "   ○ low · ultracode · /effort"), { level: "low", ultra: true }); assert.deepEqual(at(named, "   ○ low · /effort"), { level: "low", ultra: false });
  assert.deepEqual(at(r, "", `${on}\n❯ hi\n${r}\n ◈ max · /effort`), none); // an older prompt, quoted in an answer
  for (const s of ["", null, "$ ls", screen("permission"), screen("question")]) assert.deepEqual(effortOn(s), {}); });
test("a prompt with a word on its edge is still not an answer", () => { const r = "─".repeat(40); assert.deepEqual(parse(`⏺ All done.\n\n${r} ultracode ─\n❯ \n${r}\n  ? for shortcuts\n`).lines, ["⏺ All done."]); });
