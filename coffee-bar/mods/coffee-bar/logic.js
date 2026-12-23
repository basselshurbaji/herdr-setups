// What a barista does and where they stand. Pure: shared by the mod, the art script and the tests.
export const ROOM = { n: 10, hw: 12, hh: 6, ox: 124, oy: 54, w: 248, h: 184 };
export const CELL = { w: 24, h: 32 };
export const POSES = ["idle", "walk", "order", "weigh", "grind", "brew", "measure", "cup", "dial", "pull", "fail", "knock", "blocked", "done", "rest", "away", "chalk"]; // "away" is walking with the back to you, "chalk" writing on the board
export const LOOKS = [
  { skin: "#f0c09a", hair: "#4a2c1d", shirt: "#fff4dc", apron: "#2f5d50", bun: true },
  { skin: "#c98a5e", hair: "#20161a", shirt: "#e2c391", apron: "#8c3b2a", bun: false },
  { skin: "#8d5a3c", hair: "#1c1416", shirt: "#fff4dc", apron: "#c98a1f", bun: true },
  { skin: "#f5d0b0", hair: "#b5532c", shirt: "#4b4a52", apron: "#3f6ea5", bun: false },
  { skin: "#dba878", hair: "#6b3f26", shirt: "#fff4dc", apron: "#7b4a8c", bun: true },
  { skin: "#6e432c", hair: "#2a1a14", shirt: "#cfe0dc", apron: "#a33d5e", bun: false },
  { skin: "#f0c09a", hair: "#d9a441", shirt: "#2c2b33", apron: "#5b7f3a", bun: true },
  { skin: "#c98a5e", hair: "#8d8a88", shirt: "#fff4dc", apron: "#33343f", bun: false },
];
/** Every state in plain words, with the one color it has everywhere: bubble, floor ring, ticket, timeline. */
export const ACT = {
  order: { say: "Thinking", color: "#b3a8d6" }, weigh: { say: "Reading", color: "#8fb4d4" }, grind: { say: "Running", color: "#d9a077" },
  brew: { say: "Editing", color: "#e3c27a" }, measure: { say: "Testing", color: "#86bfa3" }, cup: { say: "Reviewing", color: "#d29ab8" },
  dial: { say: "Tuning", color: "#82bcc4" }, pull: { say: "Benchmarking", color: "#82bcc4" }, knock: { say: "Compacting", color: "#b5aba2" },
  fail: { say: "Hit an error", color: "#ff7a5c" }, blocked: { say: "Needs you", color: "#ff6250" }, done: { say: "Ready", color: "#a3c98a" },
  away: { say: "Walking", color: "#77707c" }, chalk: { say: "Writing", color: "#a9d6c6" }, idle: { say: "Idle", color: "#77707c" }, rest: { say: "Asleep", color: "#77707c" },
};
export const OFF = ["idle", "rest"];
/** The counter, left to right: how far along a request is. The hook's phase counts from 1. */
export const STATIONS = [
  ["order", "Order", "Ordering", "Understanding what you asked"], ["gather", "Grind", "Grinding", "Gathering: reading and looking around before the first change"], ["build", "Brew", "Brewing", "Building: changing files"],
  ["check", "Taste", "Tasting", "Checking: tests, linters or a review"], ["serve", "Serve", "Serving", "Finishing: commit, push, pull request"],
].map(([key, sign, say, tip]) => ({ key, sign, say, tip })) // `sign` is on the wall, `say` on the tickets;
// Floor spots per station, in tiles, the first one right at the counter, the second a step before it. Overflow repeats them a little to the side.
export const SPOTS = {
  order: [[2.5, 8.3], [2.3, 9.6], [3.6, 9.2]],
  gather: [[2.5, 5], [2.5, 6.7], [3.4, 7]],
  build: [[2.9, 2.5], [4.1, 2.4], [2.5, 3.8]],
  check: [[5.9, 2.5], [5.2, 3.5], [6.9, 3.6]],
  serve: [[8.7, 2.5], [7.8, 3.3], [9.6, 3.6]],
  lounge: [[6.6, 7.2], [7.2, 6.6], [6.6, 8.3], [8.3, 6.6], [9, 9], [9.3, 7.5], [7.5, 9.3], [7.9, 7.9]], // four on the sofa, the rest on stools
};

/** Where an agent belongs: "idle" on the sofa, "done" at the end, else its phase. Without the hook a working agent is simply building. */
export function stationOf(status, act) {
  if (status === "idle" || status === "done") return status;
  return STATIONS[(act?.phase?.at ?? 3) - 1]?.key ?? "build";
}
export const zoneOf = (station) => ({ idle: "lounge", done: "serve" })[station] ?? station;

export const STAY = 6000; // ms a subagent stays at a station of its own, longer than a barista
/** The stage a subagent is shown at, { at, since }. `at` comes from the hook, and is missing until its first step: it stands by its barista. */
export function post(cur, at, now) {
  if (cur && (cur.at === at || !at || (cur.at && now - cur.since < STAY))) return cur;
  return { at, since: now };
}

/** What the barista is seen doing there. The exact activity is in the ticket. */
export function stance(pose, station) {
  if (["idle", "rest", "done", "blocked", "fail", "knock"].includes(pose)) return pose;
  return { order: "order", gather: pose === "grind" ? "grind" : "weigh", build: "brew", check: ["cup", "dial", "pull"].includes(pose) ? pose : "measure", serve: "done" }[station] ?? pose;
}

/** The five steps for a ticket: past, now, skipped or ahead. Null when the hook hasn't seen this request. */
export function track(status, phase) {
  if (!phase?.at || status === "idle") return null;
  const at = status === "done" ? 5 : phase.at;
  return STATIONS.map(({ key, say, tip }, i) => ({ key, say, tip, round: i + 1 === at && status !== "done" && phase.round > 1 ? phase.round : 0, state: i + 1 === at ? "now" : i + 1 > at ? "ahead" : phase.seen.includes(i + 1) ? "past" : "skipped" }));
}

export const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

export const THINK = 6000;
export const BREAK = 3600e3; // idle this long: asleep

/** The pose an agent asks for. Herdr's status rules; `act` (from the hook) only refines "working". */
export function wanted(status, act, now, since = null) {
  if (status === "idle" && since && now - since > BREAK) return "rest";
  if (status !== "working") return POSES.includes(status) ? status : "idle";
  if (!act) return "brew";
  if (act.errT && now - act.errT < 4000) return "fail";
  if (act.act === "knock") return "knock";
  // The last tool ended a while ago and none has started: the agent is thinking or writing.
  if (!act.mode && act.doneT && now - act.doneT > THINK) return "order";
  if (act.mode === "review") return "cup";
  if (act.mode === "bench") return act.act === "pull" ? "pull" : "dial";
  return POSES.includes(act.act) && !["idle", "done", "blocked", "rest"].includes(act.act) ? act.act : "brew";
}

export const DWELL = 3000;
/** Keeps a working pose on for DWELL ms so nobody twitches between stations. */
export function settle(cur, want, now) {
  if (!cur) return { pose: want, since: now };
  if (cur.pose === want) return cur;
  const calm = (p) => ["idle", "blocked", "done", "rest"].includes(p);
  if (!calm(cur.pose) && !calm(want) && now - cur.since < DWELL) return cur;
  return { pose: want, since: now };
}

/** Gives each barista a spot; `list` is [{ id, zone }]. `more(first, taken)` finds a place once a station is full. Someone already at a station keeps their place. */
export function seat(list, before = {}, more = null) {
  const out = {}, used = {};
  const take = (z, i) => (used[z] ??= new Set()).add(i);
  for (const a of list) {
    const z = a.zone, old = before[a.id];
    if (old?.zone === z && !used[z]?.has(old.i)) { take(z, old.i); out[a.id] = old; }
  }
  for (const a of list) {
    if (out[a.id]) continue;
    // Not the place somebody is only now getting up from.
    const z = a.zone, warm = new Set(Object.entries(before).filter(([id, s]) => id !== a.id && s.zone === z).map(([, s]) => s.i)); let i = 0; while (used[z]?.has(i) || (warm.has(i) && i < SPOTS[z].length)) i++;
    if (i >= SPOTS[z].length) { i = 0; while (used[z]?.has(i)) i++; }
    take(z, i);
    const spots = SPOTS[z], [x, y] = spots[i % spots.length], lap = Math.floor(i / spots.length);
    const extra = lap && more?.(spots[0], Object.values(out).map((o) => [o.x, o.y]));
    out[a.id] = extra ? { zone: z, i, x: extra[0], y: extra[1] } : { zone: z, i, x: x + (lap % 5) * 0.12, y: y + (lap % 5) * 0.17 };
  }
  return out;
}

/** Where a station's sign hangs on the wall: above its first spot, under the string lights, clear of the window and the corner. */
export const signAt = (key) => { const x = project(...SPOTS[key][0])[0] + ({ order: 2, build: 8 }[key] ?? 0); return [x, ROOM.oy + Math.abs(x - ROOM.ox) / 2 - 33]; };
export const project = (x, y) => [ROOM.ox + (x - y) * ROOM.hw, ROOM.oy + (x + y) * ROOM.hh];

export function duration(ns) {
  for (const [u, k] of [["s", 1e9], ["ms", 1e6], ["µs", 1e3]]) if (ns >= k) return `${+(ns / k).toPrecision(3)}${u}`;
  return `${+ns.toPrecision(3)}ns`;
}
/** An agent's own title without the status glyph programs put in front of it. */
export const task = (title) => String(title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, "").trim();
export function ago(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 172800 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

/** Moves name tags up until none overlap. All are { id, x, y, w, h }: x the middle, y the bottom. */
export function spread(boxes, width, gap = 2) {
  const done = [];
  for (const b of [...boxes].sort((p, q) => q.y - p.y)) {
    const box = { ...b, x: Math.min(Math.max(b.x, b.w / 2), Math.max(width - b.w / 2, b.w / 2)) };
    for (let moved = true; moved;) {
      moved = false;
      for (const o of done) if (Math.abs(o.x - box.x) < (o.w + box.w) / 2 + gap && box.y > o.y - o.h - gap && box.y - box.h < o.y + gap) { box.y = o.y - o.h - gap; moved = true; }
    }
    done.push(box);
  }
  return done;
}

/** One key answers it. Not while the cursor is where you write an answer yourself: there the key would be typed. */
const oneKey = (q) => q?.oneKey === true && !!q.id && !(q.typed && q.cursor === q.typed.key);
/** Whether a question can be answered on the ticket: one key does it, and all of it can be read there. A plan is for reading first. If not, it takes Reply. `q` comes from parse() in screen.js. */
export function handy(q) {
  const lines = (q?.lines ?? []).filter((l) => l.trim());
  return oneKey(q) && q.about !== "Approve its plan?" && q.options.length > 0 && q.options.length < 6 && lines.length > 0 && lines.length < 9 && lines.join("").length <= 420 && q.options.every((o) => o.label.length <= 240);
}
/** The choice to press now, or null when the screen no longer shows what was on the ticket. */
export const press = (shown, option, now) => (oneKey(now) && now.id === shown?.id && now.options.some((o) => o.key === option.key && o.label === option.label) ? option.key : null);
