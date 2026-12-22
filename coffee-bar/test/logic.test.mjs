import test from "node:test";
import assert from "node:assert/strict";
import { post, STAY, wanted, settle, seat, duration, task, POSES, ACT, project, ROOM, THINK, spread, SPOTS, STATIONS, stationOf, zoneOf, stance, track } from "../mods/coffee-bar/logic.js";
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
  for (const zone of Object.keys(SPOTS)) {
    const list = Array.from({ length: 9 }, (_, i) => ({ id: "t" + i, zone })), a = seat(list);
    assert.equal(new Set(Object.values(a).map((s) => s.x + "," + s.y)).size, 9, zone);
    for (const s of Object.values(a)) { assert.ok(s.x > 0 && s.x < 10 && s.y > 0 && s.y < 10); const [x, y] = project(s.x, s.y); assert.ok(x > 10 && x < ROOM.w - 10 && y > 30); }
    assert.deepEqual(seat(list.slice(3), a).t5, a.t5);
  }
  for (const pose of POSES.filter((p) => p !== "walk")) assert.ok(ACT[pose].say && ACT[pose].color);
});
test("the counter reads left to right", () => { const x = STATIONS.map(({ key }) => project(...SPOTS[key][0])[0]); assert.deepEqual(x, [...x].sort((a, b) => a - b)); });
test("a station follows the phase, not the tool", () => {
  const act = { act: "weigh", phase: { at: 3, seen: [1, 2, 3] } };
  assert.equal(stationOf("working", act), "build"); assert.equal(stationOf("blocked", act), "build"); assert.equal(zoneOf(stationOf("done", act)), "serve"); assert.equal(zoneOf(stationOf("idle", act)), "lounge"); assert.equal(stationOf("working", null), "build");
  assert.equal(stance("weigh", "build"), "brew"); assert.equal(stance("blocked", "check"), "blocked"); assert.equal(stance("cup", "check"), "cup"); assert.equal(stance("weigh", "check"), "measure");
});
test("the steps of a ticket", () => {
  const see = (s, p) => track(s, p).map((x) => x.state).join(" ");
  assert.equal(see("working", { at: 3, seen: [1, 3, 4] }), "past skipped now ahead ahead");
  assert.equal(see("done", { at: 2, seen: [1, 2] }), "past past skipped skipped now");
  assert.equal(track("working", { at: 3, seen: [1, 3, 4], round: 2 })[2].round, 2);
  assert.equal(track("idle", { at: 3, seen: [1] }), null); assert.equal(track("working", undefined), null);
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
test("bubbles never overlap or leave the sides", () => {
  const out = spread(Array.from({ length: 8 }, (_, i) => ({ id: i, x: i * 9, y: 100 + i, w: 80, h: 35 })), 300);
  for (const a of out) { assert.ok(a.x - a.w / 2 >= 0); for (const b of out) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= 35); }
});
test("a subagent stays at a station for a while, and leaves its barista at once", () => {
  const none = post(undefined, undefined, 0); assert.equal(none.at, undefined);
  const grind = post(none, 2, 100); assert.deepEqual(grind, { at: 2, since: 100 }); // the first step: off it goes
  assert.equal(post(grind, 3, 100 + STAY - 1), grind); assert.deepEqual(post(grind, 3, 100 + STAY), { at: 3, since: 100 + STAY });
  assert.equal(post(grind, undefined, 99999), grind);
});
