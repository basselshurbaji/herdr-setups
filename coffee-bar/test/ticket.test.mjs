import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync as read } from "node:fs"; import { registerHooks } from "node:module";
import { parse } from "../mods/coffee-bar/screen.js"; import { handy, press } from "../mods/coffee-bar/logic.js";
const screen = (n) => read(new URL(`screens/${n}.txt`, import.meta.url), "utf8"), one = (n) => ({ ...parse(screen(n)), oneKey: true });
test("choices stand on the ticket only when one key answers and all of it can be read there", () => {
  for (const n of ["question", "permission"]) { assert.ok(handy(one(n)), n); assert.ok(!handy({ ...one(n), oneKey: false }), n); assert.ok(!handy({ ...one(n), oneKey: undefined }), n); }
  const q = one("question"); assert.ok(!handy(null)); assert.ok(!handy({ ...q, options: [] })); assert.ok(!handy({ ...q, lines: [] })); assert.ok(!handy({ ...q, id: "" }));
  assert.ok(!handy({ ...q, lines: Array(9).fill("a plan") })); assert.ok(!handy({ ...q, lines: ["x".repeat(500)] })); assert.ok(!handy({ ...q, options: [{ key: "1", label: "y".repeat(300) }] })); });
test("a plan, tick boxes, several questions and a half-written answer take Reply", () => { for (const n of ["plan", "many", "many-typing", "many-submit", "tabs", "tabs-many", "tabs-end", "typing", "narrow", "idle"]) assert.ok(!handy(parse(screen(n))), n); });
test("an answer goes only to the question it was given for", () => { const q = one("permission"), yes = q.options[0]; assert.equal(press(q, yes, one("permission")), yes.key);
  assert.equal(press(q, yes, { ...parse(screen("permission").replace("touch made.txt", "rm made.txt")), oneKey: true }), null); assert.equal(press(q, yes, one("question")), null); assert.equal(press(q, yes, parse(screen("idle"))), null);
  assert.equal(press(q, yes, { ...q, oneKey: false }), null); const tea = parse(screen("question")); assert.equal(press(tea, tea.options[0], tea), "1"); assert.equal(press(tea, tea.options[0], { ...tea, cursor: tea.typed.key }), null); assert.equal(press(q, yes, { ...q, options: [{ ...yes, label: "Yes, and always" }] }), null); });

// The click itself, with stand-ins for Herdr: nothing is drawn.
const H = (globalThis.H = {});
registerHooks({ resolve: (s, c, n) => (["herdr", "gpui-kit", "gpui-base"].includes(s) ? { url: "stub:" + s, shortCircuit: true } : n(s, c)),
  load: (u, c, n) => { if (!u.startsWith("stub:")) return n(u, u.endsWith(".js") ? { ...c, format: "module" } : c); const want = new Set();
    for (const f of ["main", "effort", "effort-art", "facts", "trackers", "hobbies", "tools", "computer"]) for (const m of read(new URL(`../mods/coffee-bar/${f}.js`, import.meta.url), "utf8").matchAll(/import \{([^}]*)\} from "(herdr|gpui-kit|gpui-base)"/g)) if ("stub:" + m[2] === u) m[1].split(",").forEach((x) => want.add(x.trim().split(" as ")[0]));
    return { format: "module", shortCircuit: true, source: [...want].filter(Boolean).map((x) => (x === "View" ? "export class View {}" : `export const ${x} = (...a) => globalThis.H.${x}?.(...a);`)).join("\n") }; } });
const { default: Bar } = await import("../mods/coffee-bar/main.js");
async function click({ screens, status = "blocked", times = 1, demo = false }) {
  const sent = [], jobs = [], cx = { notify() {}, spawn: (f) => jobs.push(f(cx)) }, bar = Object.assign(Object.create(Bar.prototype), { picks: {}, known: {} }), q = parse(screen("permission")), a = { address: "t1", status: "blocked", since: 1, demo };
  H.agents = () => [{ ...a, status }]; H.hc = async (v) => { if (v[0] === "keys") { sent.push(v.slice(1).join()); return { code: 0 }; } const s = screens.length > 1 ? screens.shift() : screens[0]; if (!s) throw new Error("gone"); return { code: 0, stdout: s }; };
  for (let i = 0; i < times; i++) { bar.pick(a, q, q.options[0], cx); await Promise.all(jobs); }
  return { sent, mark: bar.picks.t1 };
}
const ready = parse(screen("permission")).oneKey === true; // screen.js tells it once it can
test("a click sends its key once", { skip: !ready }, async () => { assert.deepEqual((await click({ screens: [screen("permission")], times: 3 })).sent, ["t1,1"]); });
test("a click sends nothing when it no longer fits", async () => {
  const other = await click({ screens: [screen("permission").replace("touch made.txt", "rm made.txt")] }); assert.deepEqual(other.sent, []); assert.match(other.mark.error, /has changed/);
  assert.deepEqual((await click({ screens: [screen("permission")], status: "working" })).sent, []); assert.deepEqual((await click({ screens: [screen("permission")], demo: true })).sent, []);
  const gone = await click({ screens: [""] }); assert.deepEqual(gone.sent, []); assert.match(gone.mark.error, /Couldn't reach it/); });
