import test from "node:test";
import assert from "node:assert/strict";
import { wanted, settle, seat, duration, task, POSES, ACT, project, ROOM, THINK, timeline, spread } from "../mods/coffee-bar/logic.js";
test("Herdr's status wins over the hook", () => {
  for (const s of ["idle", "blocked", "done"]) assert.equal(wanted(s, { act: "brew", mode: "review" }, 0), s);
  assert.equal(wanted("working", null, 0), "brew");
});
test("review and bench are modes", () => {
  assert.equal(wanted("working", { act: "weigh", mode: "review" }, 0), "cup");
  assert.equal(wanted("working", { act: "brew", mode: "bench" }, 0), "dial");
  assert.equal(wanted("working", { act: "pull", mode: "bench" }, 0), "pull");
  assert.equal(wanted("working", { act: "brew", errT: 1000 }, 2000), "fail");
  assert.equal(wanted("working", { act: "brew", errT: 1000 }, 9000), "brew");
});
test("stages hold 3 s, but needing you is immediate", () => {
  const c = { pose: "weigh", since: 0 };
  assert.equal(settle(c, "brew", 1000).pose, "weigh");
  assert.equal(settle(c, "brew", 3000).pose, "brew");
  assert.equal(settle(c, "blocked", 100).pose, "blocked");
});
test("everyone gets their own place, inside the room, and keeps it", () => {
  for (const pose of POSES.filter((p) => p !== "walk")) {
    const list = Array.from({ length: 9 }, (_, i) => ({ id: "t" + i, pose })), a = seat(list);
    assert.equal(new Set(Object.values(a).map((s) => s.x + "," + s.y)).size, 9, pose);
    for (const s of Object.values(a)) { assert.ok(s.x > 0 && s.x < 10 && s.y > 0 && s.y < 10); const [x, y] = project(s.x, s.y); assert.ok(x > 10 && x < ROOM.w - 10 && y > 30); }
    assert.deepEqual(seat(list.slice(3), a).t5, a.t5);
    assert.ok(ACT[pose].say && ACT[pose].color);
  }
});
test("an hour idle means a break", () => {
  assert.equal(wanted("idle", null, 7200e3, 1), "rest");
  assert.equal(wanted("idle", null, 1000, 1), "idle");
  assert.equal(wanted("working", null, 7200e3, 1), "brew");
});
test("titles lose their status glyph", () => { assert.equal(task("✳ Fix login"), "Fix login"); assert.equal(task("~/code"), "~/code"); assert.equal(task(null), ""); });
test("durations", () => { assert.equal(duration(42e7), "420ms"); assert.equal(duration(1.5e9), "1.5s"); assert.equal(duration(812), "812ns"); });

test("a quiet spell after a tool is thinking", () => {
  assert.equal(wanted("working", { act: "brew", doneT: 1000 }, 1000 + THINK + 1), "order");
  assert.equal(wanted("working", { act: "brew", doneT: 1000 }, 2000), "brew");
});
test("the timeline covers the span", () => {
  const b = timeline([[0, "brew"], [500, "weigh"], [750, "weigh"]], 1000, 1000);
  assert.deepEqual(b, [{ pose: "brew", share: 0.5 }, { pose: "weigh", share: 0.5 }]);
  assert.equal(timeline([[900, "brew"]], 1000, 1000)[0].pose, null);
  assert.deepEqual(timeline(undefined, 1000), []);
});
test("bubbles never overlap or leave the sides", () => {
  const out = spread(Array.from({ length: 8 }, (_, i) => ({ id: i, x: i * 9, y: 100 + i, w: 80, h: 35 })), 300);
  for (const a of out) { assert.ok(a.x - a.w / 2 >= 0); for (const b of out) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= 35); }
});
