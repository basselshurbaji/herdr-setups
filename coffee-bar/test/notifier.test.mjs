import test from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process"; import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { VERSION, HELPER, SEND } from "../mods/coffee-bar-toast/notifier.js";
const mac = { skip: process.platform !== "darwin" };
// `open` is left out, so no notification appears.
test("makes the app and leaves the notice, whatever is in it", mac, () => { const d = mkdtempSync(join(tmpdir(), "cb ")), n = { title: `a "b" $(x) '`, body: "é\n`y`", action: { name: "agent.focus", args: { terminal: "t1" } } };
  try { const send = () => execFileSync("sh", ["-c", SEND.replace("/usr/bin/open -g", "true"), "sh", d, VERSION, HELPER, JSON.stringify(n), "/h"]); send(); const app = join(d, "Coffee Bar.app");
    execFileSync("codesign", ["--verify", app]); assert.match(execFileSync("plutil", ["-p", join(app, "Contents/Info.plist")], { encoding: "utf8" }), /dev\.herdr\.layout\.coffee-bar/); assert.equal(readFileSync(join(app, "Contents/Resources/version"), "utf8"), VERSION);
    const [f] = readdirSync(join(d, "notices")), got = JSON.parse(readFileSync(join(d, "notices", f), "utf8")); assert.deepEqual({ title: got.title, body: got.body, action: got.action }, n); assert.equal(got.home, "/h"); assert.ok(got.herdr && got.pid > 0);
    assert.deepEqual(readdirSync(d).filter((x) => x.startsWith(".new")), []); assert.ok(existsSync(app)); } finally { rmSync(d, { recursive: true, force: true }); } });
