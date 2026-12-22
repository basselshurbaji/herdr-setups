import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { READ, parts, deed } from "../mods/coffee-bar-work/transcript.js";
const say = (type, content, more) => JSON.stringify({ type, uuid: "u" + Math.random(), message: { role: type, content }, ...more });
const LOG = [say("user", "Fix it"), say("user", "<system-reminder>x", { isMeta: true }), JSON.stringify({ type: "attachment", x: '"type":"user"' }), say("assistant", [{ type: "thinking", thinking: "" }]),
  say("assistant", [{ type: "text", text: "On it" }, { type: "tool_use", id: "t1", name: "Bash", input: { command: "npm test\nx", description: "Run tests" } }]), say("user", [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: [{ type: "text", text: "\u001b[31mno\u001b[0m" }] }]),
  say("assistant", [{ type: "tool_use", id: "t2", name: "SubagentHandback", input: { message: "Done" } }])].join("\n") + "\n";
test("a subagent's log becomes what was asked, said, done and reported", () => {
  const dir = mkdtempSync(tmpdir() + "/peek-"), f = dir + "/agent-a.jsonl", read = (size) => execFileSync("sh", ["-c", READ, "sh", f, size], { encoding: "utf8" });
  writeFileSync(f, LOG); let r = parts(read(""), ""); assert.equal(r.what, ""); assert.equal(r.over, false);
  assert.deepEqual(r.items.map((x) => x.kind), ["task", "say", "do", "report"]); assert.deepEqual([r.items[2].tool, r.items[2].what, r.items[2].out, r.items[2].bad], ["Bash", "Run tests", "no", true]);
  writeFileSync(dir + "/agent-a.meta.json", '{"description":"Mend","finished":true}'); r = parts(read(r.size), r.size); assert.deepEqual([r.items, r.what, r.over], [null, "Mend", true]);
  assert.throws(() => execFileSync("sh", ["-c", READ, "sh", dir + "/none.jsonl", ""], { stdio: "pipe" }));
});
test("tools in a few words", () => { assert.deepEqual(deed("Read", { file_path: "/a/b.js" }), { tool: "Read", what: "b.js" }); assert.equal(deed("mcp__github__get_pr", {}).tool, "github get pr"); });
