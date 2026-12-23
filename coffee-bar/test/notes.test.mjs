import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync as read } from "node:fs";
import { carry, together, FLY, REST } from "../mods/coffee-bar/notes.js";
const at = (m) => read(new URL(`../mods/${m}/notes.js`, import.meta.url), "utf8"), now = 1e9;
test("the café and the reply dialog have the same notes.js", () => assert.equal(at("coffee-bar"), at("coffee-bar-reply")));
test("a message between two who are here is an envelope, once", () => {
  const list = [{ id: "t1", session: "a", notes: [{ to: "b", t: now - 500 }] }, { id: "t2", session: "b" }, { id: "t3" }]; let m = carry(null, list, now);
  assert.deepEqual(m.out.map((l) => [l.from, l.to, l.phase]), [["t1", "t2", 0]]); const first = m.out[0]; m = carry(m, list, now + 1000); assert.equal(m.out.length, 1); assert.equal(m.out[0], first); // the same one goes on
  list[1].notes = [{ to: "a", t: now + 1500 }, { to: "a", t: now + 1600 }]; m = carry(m, list, now + 2000); assert.deepEqual(m.out.map((l) => l.from), ["t1", "t2", "t2"]); assert.ok(m.out[2].at > m.out[1].at);
  assert.deepEqual(carry(m, list, now + 3000 + FLY + REST).out, []); assert.deepEqual(carry(m, list.slice(1), now + 2100).out, []); }); // done, and gone home
test("no envelope for old news, to oneself, or to a session that isn't here", () => { const go = (to, t) => carry(null, [{ id: "t1", session: "a", notes: [{ to, t }] }, { id: "t2", session: "b", notes: [] }, { id: "t3" }], now).out.length;
  assert.equal(go("b", now), 1); assert.equal(go("b", now - 60e3), 0); assert.equal(go("a", now), 0); assert.equal(go("x", now), 0); assert.equal(go(undefined, now), 0); });
test("what it's told", () => { assert.match(together("Luqman"), /^Collaborate with Luqman\. .*before either of you changes anything\.$/); assert.match(together("Luqman", " the price field "), /It's about: the price field$/); assert.match(together(null), /choose the one whose work fits best/); });
