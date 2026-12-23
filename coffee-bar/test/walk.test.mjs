import test from "node:test";
import assert from "node:assert/strict";
import { SPOTS, ROOM, seat } from "../mods/coffee-bar/logic.js";
import { standBy, depart, pause, overflow, READY, route, setOff, legOf, whereabouts, behind, free, STOOLS, PLANT, CHALK, SOFA, COUNTER, SPEED, BODY } from "../mods/coffee-bar/walk.js";
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), all = [...Object.values(SPOTS).flat(), CHALK.by];
const inside = ([x, y]) => x < COUNTER || y < COUNTER || (x > SOFA.at && y > SOFA.at && x < SOFA.end && y < SOFA.end && (x < SOFA.at + SOFA.deep || y < SOFA.at + SOFA.deep));
const points = (from, way) => { const out = []; let p = from; for (const q of way) { for (let k = 0; k <= 50; k++) out.push([p[0] + (q[0] - p[0]) * k / 50, p[1] + (q[1] - p[1]) * k / 50]); p = q; } return out; };
test("nobody walks through furniture, from any spot to any other", () => {
  for (const a of all) for (const b of all) { if (a === b) continue;
    const way = route(a, b); assert.deepEqual(way.at(-1), b); let len = 0, last = a;
    for (const p of points(a, way)) { len += near(last, p); last = p;
      assert.ok(!inside(p), `${a} to ${b} is in something at ${p}`); assert.ok(p.every((v) => v > 0 && v < ROOM.n)); assert.ok(near(p, [PLANT.x, PLANT.y]) > PLANT.r);
      if (Math.min(near(p, a), near(p, b)) > 0.45) assert.ok(free(...p, STOOLS, BODY - 0.02), `${a} to ${b} brushes something at ${p}`); }
    assert.ok(len < 16, `${a} to ${b} is ${len} long`); }
});
test("someone standing in the way is walked around", () => {
  const who = [2.5, 6.7], way = points([2.5, 8.3], route([2.5, 8.3], [2.5, 5], [who])); assert.ok(way.every((p) => near(p, who) > 0.55)); });
test("an even pace, and turning around halfway starts from there", () => {
  const w = setOff([2.5, 8.3], [2.5, 5], [], 1000), end = w.legs.at(-1).end; assert.ok(Math.abs(end - 1000 - READY - 3.3 / SPEED * 1000) < 1);
  const mid = whereabouts(w, (1000 + READY + end) / 2); assert.ok(near(mid, [2.5, 6.65]) < 0.01); assert.equal(legOf(w, end), null); assert.equal(whereabouts(w, end), null); });
test("the sofa hides who is behind it, not who sits on it", () => {
  for (const p of SPOTS.lounge) assert.ok(!behind(p)); for (const z of ["order", "gather", "build", "check", "serve"]) assert.ok(z === "order" || SPOTS[z].every((p) => behind(p) || p[0] > SOFA.end)); assert.ok(!behind([9.4, 5.5]) && !behind([5.5, 9.4])); });
test("a helper stands clear of furniture and of others, wherever its barista is", () => {
  for (const spot of all) { const taken = all.filter((p) => near(p, spot) < 0.01).map((p) => [...p]);
    for (let i = 0; i < 3; i++) { const p = standBy(spot, taken); assert.ok(free(...p), `helper ${i} at ${spot}`); assert.ok(taken.every((o) => near(o, p) >= 0.55)); assert.ok(near(p, spot) < 2.4); taken.push(p); } } });
test("two who swap stations don't walk through each other", () => {
  const zones = Object.values(SPOTS);
  for (const y of zones) for (const z of zones) { if (y === z) continue; const a = y[0], b = z[0];
    const one = setOff(a, z[1], [b], 0), two = depart(b, y[1], [a], [one], 0); let low = 9;
    for (let t = 0; t < 9000; t += 40) { const p = whereabouts(one, t), q = whereabouts(two, t); if (p && q) low = Math.min(low, near(p, q)); }
    assert.ok(low > 0.45, `${a} and ${b}: ${low}`); }
});
test("a new size: on from the same place, at the same pace", () => {
  const w = setOff([6.6, 7.2], [2.5, 8.3], [], 0), p = pause(w, 700); assert.deepEqual(p.legs[0].from, whereabouts(w, 700)); assert.ok(Math.abs(p.legs.at(-1).end - w.legs.at(-1).end - READY) < 1); });
test("a full station spills onto free floor", () => {
  for (const zone of Object.keys(SPOTS)) { const s = Object.values(seat(Array.from({ length: 11 }, (_, i) => ({ id: "t" + i, zone })), {}, overflow)); s.forEach((p, i) => s.slice(i + 1).forEach((q) => assert.ok(near([p.x, p.y], [q.x, q.y]) >= 0.75, zone + i))); } });
test("nine helpers at one station: each on free floor, none on a barista's place", () => {
  for (const zone of ["gather", "build", "check"]) { const taken = SPOTS[zone].map((p) => [...p]);
    for (let i = 0; i < 9; i++) { const p = standBy(SPOTS[zone][0], taken); assert.ok(free(...p), `${zone} ${i} at ${p}`); assert.ok(taken.every((o) => near(o, p) >= 0.55), `${zone} ${i} at ${p}`); taken.push(p); } } });
