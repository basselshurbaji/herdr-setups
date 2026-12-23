// Windows, as far as it can be told from here: folders, sh and Python through computer.js, and that a Mac and Linux are left as they are.
import test from "node:test"; import assert from "node:assert/strict"; import { existsSync, readFileSync as read, readdirSync } from "node:fs"; import { registerHooks } from "node:module"; import { execFileSync } from "node:child_process";
const H = (globalThis.H = {}), mods = new URL("../mods/", import.meta.url), names = "exec home appHome panes spaces focused pickFolder window settings".split(" ");
registerHooks({ resolve: (s, c, n) => (s === "herdr" ? { url: "stub:herdr", shortCircuit: true } : n(s, c)), load: (u, c, n) => (u === "stub:herdr" ? { format: "module", shortCircuit: true, source: names.map((x) => `export const ${x} = (...a) => globalThis.H.${x}(...a);`).join("\n") } : n(u, u.endsWith(".js") ? { ...c, format: "module" } : c)) });
const PC = await import("../mods/coffee-bar/computer.js"), F = await import("../mods/coffee-bar-new/folders.js"), { ask } = await import("../mods/coffee-bar-work/chalk.js"), { together } = await import("../mods/coffee-bar/notes.js");
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" }), gone = () => { throw new Error("program not found"); };
/** A computer; `has` says which programs answer. Gives back what was run. */
function on(platform, has = {}, wsl) {
  const ran = []; globalThis.coffeeBarFound && Object.keys(globalThis.coffeeBarFound).forEach((k) => delete globalThis.coffeeBarFound[k]);
  const h = platform === "windows" ? "C:\\Users\\Ann O'Dea" : "/home/ann";
  Object.assign(H, { window: () => ({ platform }), settings: () => ({ wsl }), home: () => h, appHome: () => h + (platform === "windows" ? "\\.config\\herdr-app" : "/.config/herdr-app"), panes: () => [{ tab: 1, cwd: h }], spaces: () => [{ id: 1, folder: h }, { id: 2 }], focused: () => null, pickFolder: async () => h,
    exec: async (cmd, args, o) => { ran.push([cmd, args, o]); return (has[cmd] ?? (() => ok()))(args); } });
  return ran;
}
const GIT = (at) => ({ git: () => ok(at + "\n") });

test("every mod has the same copy, and none goes around it", () => {
  const one = read(new URL("coffee-bar/computer.js", mods), "utf8");
  for (const m of readdirSync(mods)) for (const f of readdirSync(new URL(m + "/", mods)).filter((x) => x.endsWith(".js") && x !== "computer.js")) {
    const text = read(new URL(`${m}/${f}`, mods), "utf8"), took = text.match(/import \{([^}]*)\} from "herdr"/)?.[1].split(",").map((x) => x.trim()) ?? [];
    if (existsSync(new URL(`${m}/computer.js`, mods))) { assert.equal(read(new URL(`${m}/computer.js`, mods), "utf8"), one, m); assert.deepEqual(took.filter((x) => names.slice(0, 7).includes(x)), [], `${m}/${f}`); }
    else if (m !== "coffee-bar-toast") assert.ok(!/exec\("(sh|python3)"/.test(text), `${m}/${f}`); } });
test("a Mac, Linux, and Windows using WSL run everything as it's written", async () => {
  for (const [p, wsl] of [["macos"], ["linux"], ["windows", { distro: "Ubuntu" }]]) { const ran = on(p, {}, wsl), o = { cwd: "/code/a\\b" }; await PC.exec("sh", ["-c", "pwd"], o); await PC.exec("python3", ["-c", "1"], o);
    assert.deepEqual(ran, [["sh", ["-c", "pwd"], o], ["python3", ["-c", "1"], o]]); assert.match(PC.board(), /^python3 ~/); assert.equal(PC.slashes("a\\b"), "a\\b"); } });
test("on Windows folders have one kind of slash", async () => {
  on("windows"); const h = "C:/Users/Ann O'Dea"; assert.equal(PC.home(), h); assert.equal(PC.appHome(), h + "/.config/herdr-app"); assert.deepEqual(PC.panes(), [{ tab: 1, cwd: h }]); assert.deepEqual(PC.spaces(), [{ id: 1, folder: h }, { id: 2 }]); assert.equal(PC.focused(), null); assert.equal(await PC.pickFolder(), h);
  for (const p of ["/a", "C:/a", "d:/"]) assert.ok(PC.full(p), p); for (const p of ["a", "C:", null, undefined, "https://x"]) assert.ok(!PC.full(p), String(p)); });
test("on Windows sh is the one that comes with Git", async () => {
  for (const at of ["C:/Program Files/Git/mingw64/libexec/git-core", "C:\\Program Files\\Git\\clangarm64\\libexec\\git-core", "C:/Program Files/Git/usr/libexec/git-core"]) { const ran = on("windows", GIT(at)); await PC.exec("sh", ["-c", "echo hi", "sh", "x"]); await PC.exec("sh", ["-c", "echo"]);
    assert.equal(ran.filter((r) => r[0] === "git").length, 1); assert.equal(ran[1][0], "C:/Program Files/Git/bin/sh.exe"); assert.deepEqual(ran[1][1].slice(2), ["sh"]); assert.ok(ran[1][1][1].includes("; set -- 'x'; ")); assert.ok(ran[1][1][1].endsWith("; echo hi")); }
  on("windows", { git: gone }); await assert.rejects(PC.exec("sh", ["-c", "x"])); H.exec = async () => ok("C:/Git/mingw64/libexec/git-core"); await PC.exec("sh", ["-c", "x"]); // Git was installed meanwhile
  const ran = on("windows"); await PC.exec("sh", ["-c", "x"], { on: "server" }); assert.deepEqual(ran, [["sh", ["-c", "x"], { on: "server" }]]); });
test("what's put before a script is right in sh, also for a name with a quote in it", async () => {
  const ran = on("windows", GIT("C:/Git/mingw64/libexec/git-core")); await PC.exec("sh", ["-c", 'printf "%s|%s|%s" "$HOME" "$PWD" "$1"', "sh", "it's"]);
  const [flag, script, ...rest] = ran[1][1]; assert.equal(execFileSync("sh", [flag, script.replace("command pwd -W", "echo C:/code"), ...rest], { encoding: "utf8" }), "C:/Users/Ann O'Dea|C:/code|it's"); });
test("on Windows Python is the first name that really runs", async () => {
  let ran = on("windows", { python: () => ({ code: 9009, stdout: "", stderr: "Python was not found; run without arguments to install from the Microsoft Store" }), py: (a) => ok(a.at(-1) === "print(7)" ? "7\r\n" : "") }); await PC.exec("python3", ["-c", "s", "list"]); await PC.exec("python3", ["x"]);
  assert.deepEqual(ran.map((r) => [r[0], ...r[1]]), [["python", "-c", "print(7)"], ["py", "-3", "-c", "print(7)"], ["py", "-3", "-X", "utf8", "-c", "s", "list"], ["py", "-3", "-X", "utf8", "x"]]);
  on("windows", { python: gone, py: gone, python3: gone }); await assert.rejects(PC.exec("python3", ["x"]), /Python isn't installed/); });
test("agents on Windows get a command that both of its shells know", () => { on("windows"); const c = `python -X utf8 "C:/Users/Ann O'Dea/.claude/hooks/coffee-bar-board.py"`; assert.equal(PC.board(), c); assert.ok(ask(PC.board()).includes(c + " say")); assert.ok(together("Aws", "", PC.board()).includes(c)); });
test("typing a folder on a drive", () => { const h = "C:/Users/ann", dirs = { "C:/": ["code", "Users"], "C:/code": ["shop", "Shop-web"], [h]: ["code"] };
  assert.equal(F.expand("C:\\code\\", h), "C:/code"); assert.equal(F.expand("c:", h), "c:/"); assert.equal(F.expand("~\\code", h), h + "/code"); assert.equal(F.parent("C:/code"), "C:/"); assert.equal(F.base("C:/code/shop"), "shop"); assert.equal(F.tilde(h + "/code", h), "~/code");
  assert.deepEqual(F.offer("C:\\co", [], dirs, h), ["C:/code"]); assert.deepEqual(F.offer("C:/code/s", [], dirs, h), ["C:/code/shop", "C:/code/Shop-web"]); assert.ok(!F.isPath("c")); assert.ok(!F.isPath("fix: it")); });
test("the shortcuts are the same ones everywhere, and Herdr's own stay free", () => {
  const [mac, other] = ["KEYS.json", "KEYS.other.json"].map((f) => JSON.parse(read(new URL("coffee-bar/" + f, mods), "utf8"))), does = (k) => Object.entries(k).map(([s, t]) => [s, Object.values(t).sort()]); assert.deepEqual(does(other), does(mac));
  const HERDR = [..."hjkl"].map((k) => "alt-shift-" + k); for (const k of Object.values(other).flatMap(Object.keys)) { assert.ok(!HERDR.includes(k) && !/cmd|ctrl-(shift|alt)|alt-ctrl/.test(k), k); } });
