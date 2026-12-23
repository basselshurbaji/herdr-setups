import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync as read } from "node:fs";
import { parse, step, waiting, effortOn } from "../mods/coffee-bar-reply/screen.js";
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
test("one key answers a choice, a permission and a plan, and nothing else", () => {
  for (const [n, one] of Object.entries({ question: true, permission: true, plan: true, typing: false, many: false, "many-submit": false, tabs: false, "tabs-many": false, "tabs-end": false, narrow: false, idle: false })) assert.equal(parse(screen(n)).oneKey, one, n); });
test("a plan is shown whole, and asks for feedback in words", () => { const p = parse(screen("plan")); assert.equal(p.about, "Approve its plan?"); assert.equal(keys(p), "12"); assert.deepEqual(p.typed, { key: "3", text: "", on: false });
  assert.ok(p.lines.some((l) => l.includes("append a third line"))); assert.notEqual(p.id, parse(screen("plan").replace("line three", "line four")).id); });
test("tick boxes: what's ticked, what's written, where it's sent", () => { const p = parse(screen("many")), q = parse(screen("many-submit"));
  assert.equal(p.question, "Which toppings?"); assert.equal(keys(p), ""); assert.deepEqual(p.ticks[1], { key: "2", label: "Sugar", more: "Adds sugar", on: false }); assert.deepEqual([p.go, p.cursor, p.typed.text], ["Submit", "1", ""]);
  assert.deepEqual(q.ticks.map((o) => o.on), [false, false, true]); assert.deepEqual(q.typed, { key: "4", text: "hi 2y", on: true }); assert.equal(q.cursor, "go"); assert.equal(parse(screen("many-typing")).cursor, "4"); assert.equal(p.id, q.id); });
test("several questions: which are answered, then all of them", () => { const p = parse(screen("tabs")), q = parse(screen("tabs-many")), end = parse(screen("tabs-end"));
  assert.deepEqual(p.tabs, ["Size", "Toppings", "Cup"].map((name) => ({ name, done: false }))); assert.equal(p.question, "Which size?"); assert.equal(keys(p), "12"); assert.equal(q.tabs[0].done, true); assert.equal(q.go, "Next");
  assert.equal(end.question, "Send these answers?"); assert.equal(end.typed, null); assert.equal(keys(end), "12"); assert.ok(end.lines.some((l) => l.includes("Large"))); });
test("in a narrow terminal long lines are whole again", () => { const p = parse(screen("narrow")); assert.equal(p.question, "Which of these long things should be done before the release goes out to everyone?");
  assert.equal(p.ticks[0].label, "Update the changelog and the migration notes for people on old versions"); assert.match(p.ticks[0].more, /^Takes about .* merged$/); assert.equal(p.ticks[1].more, "Slow"); });
test("a choice, also from the row you write in, where a number would be written", () => { assert.deepEqual(step(parse(screen("question")), { pick: "2" }), { keys: ["2"], last: true }); assert.deepEqual(step(parse(screen("typing")), { pick: "2" }), { keys: ["up"] });
  assert.deepEqual(step(parse(screen("permission")), { pick: "4" }), { keys: ["4"], last: true }); assert.equal(step(parse(screen("many")), { pick: "1" }), null); });
test("a written answer: go to its row, then paste, never over someone's words", () => {
  assert.deepEqual(step(parse(screen("question")), { ticks: [], text: "Water" }), { keys: ["3"] }); assert.deepEqual(step(parse(screen("typing")), { ticks: [], text: "Water" }), { paste: "Water", last: true });
  assert.equal(step(parse(screen("many-typing")), { ticks: ["1"], text: "" }), null); assert.equal(step(parse(screen("permission")), { ticks: [], text: "Water" }), null); assert.equal(step(parse(screen("many")), { ticks: [], text: "" }), null); });
// Behaves as Claude Code 2.1.357 did: numbers tick only from a tick box, a paste there or on Submit is not for us to try.
function pretend(on, cursor) { const s = { on: new Set(on), cursor, text: "", sent: false }; s.draw = () => { const c = (r) => (s.cursor === r ? "❯" : " "), b = (k) => (s.on.has(k) ? "✔" : " ");
  return `${"─".repeat(60)}\n  Ask · T\n\n  Which?\n  ${c("1")} 1. [${b("1")}] A\n           a\n  ${c("2")} 2. [${b("2")}] B\n           b\n  ${c("3")} 3. [${b("3")}] ${s.text || "Type something else"}\n  ${c("go")}    Submit\n\n  esc to cancel\n`; };
  s.do = (x) => { const rows = ["1", "2", "3", "go"], i = rows.indexOf(s.cursor); if (x.paste) { assert.equal(s.cursor, "3"); s.text = x.paste; s.on.add("3"); s.cursor = "go"; return; }
    for (const k of x.keys) if (k === "down") s.cursor = rows[Math.min(i + 1, 3)]; else if (k === "up") s.cursor = rows[Math.max(i - 1, 0)]; else if (k === "enter") { assert.equal(s.cursor, "go"); s.sent = true; } else { assert.ok(i < 2, "a number while writing"); s.on.has(k) ? s.on.delete(k) : s.on.add(k); } };
  return s; }
test("from any state it ends with what you chose, sent once", () => { for (const on of [[], ["1"], ["1", "2"]]) for (const at of ["1", "2", "3", "go"]) for (const ticks of [[], ["1"], ["2"], ["1", "2"]]) for (const text of ["", "2 more"]) { if (!text && !ticks.length) continue;
  const s = pretend(on, at), want = { ticks, text, pasted: false }; let x, n = 0; while (!s.sent && n++ < 20) { x = step(parse(s.draw()), want); assert.ok(x); s.do(x); if (x.paste) want.pasted = true; assert.equal(!!x.last, s.sent); }
  assert.ok(s.sent); assert.deepEqual([...s.on].sort(), [...ticks, ...(text ? ["3"] : [])]); assert.equal(s.text, text); } });
