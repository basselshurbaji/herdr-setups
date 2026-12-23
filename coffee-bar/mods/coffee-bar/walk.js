// How baristas get around: the floor plan, and a way through it that touches nothing. Pure, in floor tiles. Shared by the mod, the art script and the tests.
import { ROOM, SPOTS } from "./logic.js";

export const BODY = 0.3;   // half a barista's width at the feet
export const SPEED = 2.4;  // tiles a second
export const STRIDE = 400; // ms for two steps at that speed
export const COUNTER = 1.6; // how far it stands out from both walls
/** The corner sofa: its outer corner, where each wing ends, how deep a wing is. Both ends leave room to walk in. */
export const SOFA = { at: 5.1, end: 8.75, deep: 1.35 };
export const PLANT = { x: 4.65, y: 7.9, r: 0.35 };
/** The chalkboard in the middle of the floor, facing you: `w` and `tall` as on the picture. `by` is where one stands to write on it. */
export const CHALK = { x: 4.55, y: 4.55, w: 28, tall: 29, by: [3.85, 5.35] };
/** Stools on the rug, one for each lounge spot past the sofa. The feet are on the spot, the stool behind them. */
export const STOOLS = SPOTS.lounge.slice(4).map(([x, y]) => ({ x: x - 0.15, y: y - 0.15, r: 0.3 }));

const { at: A, end: E, deep: D } = SOFA;
const BOXES = [[0, 0, ROOM.n, COUNTER], [0, 0, COUNTER, ROOM.n], [A, A, E, A + D], [A, A, A + D, E]]; // x, y, X, Y
const ROUND = [PLANT, ...[-0.42, 0, 0.42].map((d) => ({ x: CHALK.x + d, y: CHALK.y - d, r: 0.15 }))]; // the board, end to end
const gap = (x, y, [a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));

/** Whether a body fits there. `stool`: one that doesn't count, being the walker's own. */
export function free(x, y, stools = STOOLS, body = BODY) {
  const r = body - 1e-9; if (Math.min(x, y, ROOM.n - x, ROOM.n - y) < r) return false;
  return BOXES.every((b) => gap(x, y, b) >= r) && [...ROUND, ...stools].every((o) => Math.hypot(o.x - x, o.y - y) >= o.r + r);
}

const STEP = 0.25, SIDE = Math.round(ROOM.n / STEP) + 1, CROWD = 0.62;
const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const xy = (i) => [(i % SIDE) * STEP, Math.floor(i / SIDE) * STEP];
const grid = Array.from({ length: SIDE * SIDE }, (_, i) => free(...xy(i))); // once: the furniture stays put

/** The way from one point to another as corners, without the start. `others` are people standing about: walked around where there is room. */
export function route(from, to, others = []) {
  if (near(from, to) < 1e-6) return [];
  // Off a stool forwards, and onto one from the front: never through it.
  const seat = (p) => STOOLS.some((o) => near([o.x, o.y], p) < 0.25), off = (p) => (seat(p) ? [p[0] + 0.3, p[1] + 0.3] : p);
  const a = off(from), b = off(to), way = between(a, b, others);
  return [...(a === from ? [] : [a]), ...way, ...(b === to ? [] : [to])];
}

function between(from, to, others) {
  // Someone right beside the start or the end can't be kept away from.
  const crowd = others.filter((o) => near(o, from) > 0.3 && near(o, to) > 0.3);
  // The last bit, to the edge of a seat or up to the counter, may be closer than a body to it.
  const ok = (p) => free(p[0], p[1]) || Math.min(near(p, from), near(p, to)) < 0.35 && BOXES.every((b) => gap(p[0], p[1], b) > 0) && [...ROUND, ...STOOLS].every((o) => near([o.x, o.y], p) >= o.r + BODY - 0.02);
  const met = (p) => crowd.some((o) => near(o, p) < CROWD);
  /** What a straight line costs: its length, six more times for the part through somebody. Infinity through furniture. */
  const line = (p, q) => { const far = near(p, q), n = Math.max(1, Math.ceil(far / 0.05)); let hit = 0;
    for (let i = 0; i <= n; i++) { const at = [p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n]; if (!ok(at)) return Infinity; if (met(at)) hit++; }
    return far * (1 + 6 * hit / (n + 1)); };
  const far = near(from, to); if (far < 1e-6) return [];
  if (line(from, to) <= far + 1e-6) return [to];
  const known = new Map(), cell = (i) => { let c = known.get(i); if (c === undefined) { const p = xy(i); known.set(i, c = grid[i] ? (met(p) ? 7 : 1) : 0); } return c; };
  const best = new Map(), back = new Map(), shut = new Set(), open = new Map(); // open: cell -> cost so far plus the distance left
  const add = (i, c, via) => { if (c < (best.get(i) ?? Infinity)) { best.set(i, c); back.set(i, via); open.set(i, c + near(xy(i), to)); } };
  const around = (p, r) => { const out = [], cx = Math.round(p[0] / STEP), cy = Math.round(p[1] / STEP); for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) if (x >= 0 && y >= 0 && x < SIDE && y < SIDE) out.push(y * SIDE + x); return out; };
  for (const i of around(from, 2)) if (cell(i)) { const c = line(from, xy(i)); if (c < Infinity) add(i, c, -1); }
  const goals = new Set(around(to, 2).filter((i) => cell(i) && line(xy(i), to) < Infinity));
  let end = -1;
  while (open.size && end < 0) {
    let i = -1, low = Infinity; for (const [o, f] of open) if (f < low) { low = f; i = o; }
    open.delete(i); shut.add(i);
    if (goals.has(i)) { end = i; break; }
    const cx = i % SIDE, cy = Math.floor(i / SIDE);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const nx = cx + dx, ny = cy + dy, j = ny * SIDE + nx;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= SIDE || ny >= SIDE || shut.has(j) || !cell(j)) continue;
      if (dx && dy && !(cell(cy * SIDE + nx) && cell(ny * SIDE + cx))) continue; // not across a corner
      add(j, best.get(i) + Math.hypot(dx, dy) * STEP * cell(j), i);
    }
  }
  if (end < 0) return [to];
  const way = [to]; for (let i = end; i >= 0; i = back.get(i)) way.unshift(xy(i)); way.unshift(from);
  // Pull the string tight: straight on as far as nothing is in between.
  const legs = way.slice(1).map((p, i) => line(way[i], p)), out = [];
  for (let i = 0; i < way.length - 1;) { let j = way.length - 1;
    for (; j > i + 1; j--) if (line(way[i], way[j]) <= legs.slice(i, j).reduce((a, b) => a + b, 1e-6)) break;
    out.push(way[j]); i = j; }
  return out;
}

/** Cuts a leg where it comes level with something standing on the floor, so that who is in front can change right there. */
function cut(p, q) {
  const deep = q[0] + q[1] - p[0] - p[1], at = (k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  if (Math.abs(deep) < 0.05) return [q];
  const side = [p[0] - p[1], q[0] - q[1]], beside = (o) => Math.min(...side) < o.x - o.y + 2.4 && Math.max(...side) > o.x - o.y - 2.4; // only what they overlap on the picture
  const ks = [PLANT, CHALK, ...STOOLS].filter(beside).map((o) => (o.x + o.y - p[0] - p[1]) / deep).filter((k) => k > 0.01 && k < 0.99);
  return [...new Set(ks)].sort((a, b) => a - b).map(at).concat([q]);
}
export const READY = 60; // ms before the first step: everything that goes along is drawn at the start once
/** A walk that starts now: each leg with where it goes and when it ends. */
export function setOff(from, to, others, now) {
  let p = from, t = now + READY; const legs = [];
  for (const corner of route(from, to, others)) for (const q of cut(p, corner)) { legs.push({ from: p, to: q, start: t, end: t += near(p, q) / SPEED * 1000 }); p = q; }
  return { legs };
}
/** The same walk, going on after a moment from where they are now: for when the picture changes size. */
export function pause(walk, now) {
  const here = whereabouts(walk, now); if (!here) return walk;
  const left = walk.legs.filter((l) => now < l.end), first = left[0], start = Math.max(now + READY, first.start), late = start + near(here, first.to) / SPEED * 1000 - first.end;
  return { legs: [{ from: here, to: first.to, start, end: first.end + late }, ...left.slice(1).map((l) => ({ ...l, start: l.start + late, end: l.end + late }))] };
}
/** How close two walks get, and where the other one is then. */
function meet(a, b, now) {
  let d = Infinity, at = null; const ends = [a, b].map((w) => w.legs.at(-1)), end = Math.max(...ends.map((l) => l?.end ?? 0)); if (!ends[0] || !ends[1]) return { d, at };
  for (let t = now; t < end; t += 80) { const p = whereabouts(a, t) ?? ends[0].to, q = whereabouts(b, t) ?? ends[1].to, n = near(p, q); if (n < d) { d = n; at = q; } }
  return { d, at };
}
/** A walk that keeps clear of the ones under way: around where they would meet, or a little later. The best there is if nothing is quite clear. */
export function depart(from, to, others, walks, now, wait = 0) {
  const worst = (w) => walks.reduce((m, o) => { const n = meet(w, o, now); return n.d < m.d ? n : m; }, { d: Infinity, at: null });
  let best = setOff(from, to, others, now + wait), near1 = worst(best); if (near1.d >= 0.5) return best;
  const spots = [...others, near1.at];
  for (const [who, later] of [[spots, 0], [others, 350], [spots, 350], [others, 700], [spots, 700], [others, 1100], [others, 1700], [others, 2400], [others, 3200]]) {
    const w = setOff(from, to, who, now + wait + later), n = worst(w);
    if (n.d > near1.d) { best = w; near1 = n; } if (n.d >= 0.5) break;
  }
  return best;
}
/** A place for one more where a station is full: the nearest bit of floor that is nobody's. */
export function overflow([x, y], taken) {
  const all = [...Object.values(SPOTS).flat(), CHALK.by, ...taken]; let best = null, low = Infinity;
  for (let a = 0.4; a < ROOM.n; a += 0.3) for (let b = 0.4; b < ROOM.n; b += 0.3) { const d = near([a, b], [x, y]); if (d < low && free(a, b) && !hidden([a, b]) && all.every((o) => near(o, [a, b]) >= 0.8)) { low = d; best = [a, b]; } }
  return best;
}
/** The leg somebody is on, or null once they are there. */
export const legOf = (walk, now) => walk?.legs.find((l) => now < l.end) ?? null;
/** Where they are right now, or null once they are there. */
export function whereabouts(walk, now) {
  const l = legOf(walk, now); if (!l) return null;
  const k = Math.max(0, (now - l.start) / (l.end - l.start)); return [0, 1].map((i) => l.from[i] + (l.to[i] - l.from[i]) * k);
}
/** Whether that point is behind the sofa, which then hides part of who is there. */
export const behind = ([x, y]) => (x < A + D / 2 && y < E) || (y < A + D / 2 && x < E);

/** Where a helper stands by somebody: beside them if there is room, else further round. `taken` are the places of others, `kept` places that are only to stay free. */
export function standBy([x, y], taken, kept = []) {
  // One in front of the other, as seen from here. Whoever stands in front may be a barista, twice as tall.
  const covers = (p, o, strict) => { const aside = Math.abs(p[0] - p[1] - o[0] + o[1]), before = o[0] + o[1] - p[0] - p[1]; return strict && before > 0 ? aside < 0.95 && before < 3 : aside < 0.6 && Math.abs(before) < 1.8; };
  for (const seen of [2, 1, 0]) for (const far of [0.8, 1.15, 1.5, 1.9, 2.3].slice(0, seen ? 4 : 5)) for (const turn of [135, -45, 180, 90, 0, -90, 225, 45]) { // left and right on screen first, in front last
    const p = [x + far * Math.cos(turn * Math.PI / 180), y + far * Math.sin(turn * Math.PI / 180)];
    if (free(...p) && !hidden(p) && [...taken, ...kept].every((o) => near(o, p) >= 0.55) && !(seen && taken.some((o) => covers(p, o, seen === 2)))) return p;
  }
  return overflow([x, y], [...taken, ...kept]) ?? [x, y];
}
/** Right behind the sofa's back, the plant or the chalkboard, where a helper would be out of sight. */
function hidden([x, y]) {
  const covers = (o, wide) => { const before = o.x + o.y - x - y; return Math.abs(x - y - o.x + o.y) < wide && before > 0 && before < 3; };
  return (behind([x, y]) && x > A - 1.2 && y > A - 1.2) || covers(PLANT, 0.9) || covers(CHALK, 1.2);
}

export const WRITE = 4200, LATE = 60e3; // ms at the board; ms after which a line is no news
/** Who is at the Chalkboard, one at a time: { who, until, queue, seen }. `newest` has when each agent last wrote. `until` is null while `who` is on the way there: the caller sets it. */
export function turns(cur, newest, now) {
  const seen = {}, here = (id) => id in newest && now - newest[id] < LATE, queue = (cur?.queue ?? []).filter(here);
  let { who = null, until = null } = cur ?? {}; if (!(who in newest) || (until && now >= until)) who = until = null;
  for (const [id, t] of Object.entries(newest)) { seen[id] = t; if (t > (cur?.seen[id] ?? 0) && here(id) && id !== who && !queue.includes(id)) queue.push(id); }
  if (!who && queue.length) who = queue.shift();
  return { who, until, queue, seen };
}
