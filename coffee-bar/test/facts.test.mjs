import test from "node:test";
import assert from "node:assert/strict";
import { gitFacts, prFacts, prSays, asanaSays, chips, money } from "../mods/coffee-bar/facts.js";
const pr = (more) => prFacts({ number: 1, state: "OPEN", isDraft: false, reviewDecision: "", mergeable: "MERGEABLE", statusCheckRollup: [], ...more });
test("git status", () => assert.deepEqual(gitFacts("# branch.oid a\n# branch.head fix\n# branch.ab +2 -1\n1 .M x\n? y\n"), { branch: "fix", ahead: 2, behind: 1, dirty: 2 }));
test("the most pressing thing about a PR", () => {
  assert.equal(prSays(pr({ statusCheckRollup: [{ conclusion: "FAILURE" }, { status: "IN_PROGRESS", conclusion: "" }], reviewDecision: "APPROVED" }))[0], "1 check failing");
  assert.equal(prSays(pr({ statusCheckRollup: [{ status: "IN_PROGRESS", conclusion: "" }] }))[0], "checks running");
  assert.equal(prSays(pr({ statusCheckRollup: [{ state: "SUCCESS" }, { conclusion: "SKIPPED" }], reviewDecision: "APPROVED" }))[0], "approved");
  assert.equal(prSays(pr({ isDraft: true }))[0], "draft");
  assert.equal(prSays(pr({ mergeable: "CONFLICTING" }))[0], "has conflicts");
  assert.equal(prSays(pr({ state: "MERGED", statusCheckRollup: [{ conclusion: "FAILURE" }] }))[0], "merged");
});
test("Asana links and tasks", () => {
  const now = new Date(2026, 11, 22, 23);
  assert.equal(asanaSays(null)[0], "linked");
  assert.equal(asanaSays({ completed: true })[0], "done");
  assert.equal(asanaSays({ due_on: "2026-12-20" }, now)[0], "open, 2d overdue");
  assert.equal(asanaSays({ due_on: "2026-12-23" }, now)[0], "open, due tomorrow");
});
test("no facts, no chips", () => assert.deepEqual(chips({}), []));
test("cost is short, shown only when known, and turns amber at your amount", () => {
  assert.deepEqual([0, 0.004, 0.42, 24.578, 131.2].map(money), ["$0.00", "<$0.01", "$0.42", "$24.58", "$131"]);
  const cost = (f) => chips(f).find((c) => c.id === "cost");
  assert.equal(cost({ context: 5e3 }), undefined); assert.equal(cost({ cost: null }), undefined); assert.equal(cost({ cost: 0 }).text, "$0.00");
  assert.equal(cost({ cost: 9 }).color, cost({ cost: 9, costWarn: 10 }).color); assert.notEqual(cost({ cost: 10, costWarn: 10 }).color, cost({ cost: 9, costWarn: 10 }).color); });
test("someone else's PR is approved once you approved it", () => { const by = (login, state = "APPROVED") => ({ author: { login }, state }), p = (me, ...latestReviews) => prSays(prFacts({ state: "OPEN", reviewDecision: "APPROVED", author: { login: "kim" }, latestReviews }, me))[0];
  assert.equal(p("sam", by("lee")), "open, needs review"); assert.equal(p("sam", by("lee"), by("sam")), "approved"); assert.equal(p("sam", by("lee"), by("sam", "COMMENTED")), "open, needs review"); assert.equal(p("kim", by("lee")), "approved"); });

test("a stopped subagent's log ends by saying so", async () => { const { cutOff } = await import("../mods/coffee-bar/facts.js"), row = (content) => JSON.stringify({ type: "user", message: { role: "user", content } });
  assert.ok(cutOff(row([{ type: "text", text: "[Request interrupted by user]" }]))); assert.ok(cutOff(row("[Request interrupted by user for tool use]")));
  for (const x of ["", "{", "null", row([{ type: "tool_result", content: "[Request interrupted by user]" }]), row("It said [Request interrupted by user]")]) assert.ok(!cutOff(x), x); });
