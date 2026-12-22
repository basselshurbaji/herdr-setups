import test from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process"; import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { lineOf, files, masks, grepArgs, plainArgs, marker, hits, recents, parts, around } from "../mods/coffee-bar-find/find.js";
const P = ["mods/coffee-bar-work/main.js", "mods/coffee-bar-work/work.js", "mods/coffee-bar/main.js", "src/UserProfileView.ts", "src/superuser.ts", "README.md"], first = (q, l) => files(q, P, l)[0]?.path;
test("file names", () => {
  assert.equal(first("work"), "mods/coffee-bar-work/work.js"); assert.equal(first("UPV"), "src/UserProfileView.ts"); assert.equal(first("userprof"), "src/UserProfileView.ts"); assert.equal(first("readme:12"), "README.md");
  assert.equal(first("bar-work main"), "mods/coffee-bar-work/main.js"); assert.equal(first("coffee-bar/main"), "mods/coffee-bar/main.js"); assert.equal(first("main.js", ["mods/coffee-bar-work/main.js"]), "mods/coffee-bar-work/main.js");
  assert.match(first("cbwork"), /coffee-bar-work/); assert.deepEqual(files("zzz", P), []); assert.deepEqual(lineOf("a.js:12:3"), { words: "a.js", line: 12 }); assert.equal(lineOf("a.js").line, null); });
test("recent files", () => assert.deepEqual(recents(["README.md", "gone.js"], ["README.md", "src/superuser.ts"], P, ""), [{ path: "README.md" }, { path: "src/superuser.ts", note: "changed" }]));
test("around a match", () => { assert.deepEqual(parts("    let ab = 1;", 8, 2), ["let ", "ab", " = 1;"]); assert.ok(parts("x".repeat(200) + "ab", 200, 2)[0].startsWith("…")); assert.deepEqual(around("a\nb\nc\nd\ne\n", 5, 3).map((l) => l.n), [3, 4, 5]); });
test("what git and grep really answer", () => {
  const d = mkdtempSync(join(tmpdir(), "find-")), sh = (cmd, args) => { try { return execFileSync(cmd, args, { cwd: d, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch (e) { return e.stdout ?? ""; } };
  try {
    mkdirSync(join(d, "src")); writeFileSync(join(d, ".gitignore"), "skip.js\n"); writeFileSync(join(d, "skip.js"), "hello\n"); writeFileSync(join(d, "src/a b.js"), "// class HelloNote\nexport class HelloWorld {\n  say() { return 'a:hello.'; }\n}\nexport const helloKey = 1;\n"); writeFileSync(join(d, "b.go"), "func (s *Srv) Hello() {}\n"); writeFileSync(join(d, "c.py"), "def othello():\n  pass # Hello 42\n");
    sh("git", ["init", "-q"]);
    const text = (q, o = {}) => hits(sh("git", grepArgs(q, o)), marker(q, o)), at = (l) => l.map((x) => `${x.path}:${x.line}:${x.col}`).sort();
    assert.equal(text("hello").length, 7); assert.deepEqual(at(text("hello", { exact: true, word: true })), ["src/a b.js:3:20"]); assert.deepEqual(at(text("hello.", {})), ["src/a b.js:3:20"]);
    assert.deepEqual(at(text("Hello \\d+", { regex: true })), ["c.py:2:9"]); assert.deepEqual(at(text("hello", { mask: "*.py" })), ["c.py:1:6", "c.py:2:9"]); assert.equal(text("hello", { mask: "!src, !py" }).length, 1); assert.equal(text("hello", { only: "src/a b.js" }).length, 4); assert.deepEqual(text("-e nothing"), []);
    assert.ok(hits(sh("grep", plainArgs("hello", { mask: "*.py" })), marker("hello")).every((x) => x.path === "c.py" && x.line)); assert.deepEqual(masks("*.js, !test"), ["*.js", ":(exclude)*test*"]);
  } finally { rmSync(d, { recursive: true, force: true }); } });
