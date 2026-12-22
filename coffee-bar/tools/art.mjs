// Draws every picture in the café as vector art. No dependencies: node tools/art.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { POSES, ROOM, CELL, LOOKS, OFF, SPOTS, STATIONS, signAt } from "../mods/coffee-bar/logic.js";
import { HOBBIES } from "../mods/coffee-bar/hobbies.js";
import { CUPS, HATS } from "../mods/coffee-bar/effort.js";
import { SOFA, PLANT, STOOLS } from "../mods/coffee-bar/walk.js";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const n2 = (v) => +v.toFixed(2);
const DEFS = `<defs>
<linearGradient id="wl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#47705f"/><stop offset="1" stop-color="#385a4e"/></linearGradient>
<linearGradient id="wr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b8a78"/><stop offset="1" stop-color="#487061"/></linearGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcfe0"/><stop offset="1" stop-color="#d5eef0"/></linearGradient>
<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2342"/><stop offset="1" stop-color="#3a4570"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>
<linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".34"/><stop offset="1" stop-color="#ffe9a8" stop-opacity=".03"/></linearGradient>
<radialGradient id="tv"><stop offset="0" stop-color="#7fe0c8" stop-opacity=".42"/><stop offset="1" stop-color="#7fe0c8" stop-opacity="0"/></radialGradient>
<radialGradient id="feed"><stop offset="0" stop-color="#9cc8ff" stop-opacity=".45"/><stop offset="1" stop-color="#9cc8ff" stop-opacity="0"/></radialGradient>
</defs>`;

/** The same picture with the lights off: every color pulled toward night blue. */
const dim = (svg, k) => svg.replace(/#([0-9a-f]{6})\b/gi, (_, h) => "#" + [0, 2, 4].map((i, n) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - k) + [22, 22, 40][n] * k).toString(16).padStart(2, "0")).join(""));

class Art {
  constructor(w, h, scale) { this.w = w; this.h = h; this.scale = scale; this.out = []; }
  add(s) { this.out.push(s); return this; }
  poly(pts, fill, extra = "") { // a hairline in its own color closes the seams and softens the corners
    const line = /^#\w{6}$/.test(fill) ? ` stroke="${fill}" stroke-width=".35" stroke-linejoin="round"` : "";
    return this.add(`<polygon points="${pts.map((p) => p.map(n2).join(",")).join(" ")}" fill="${fill}"${line} ${extra}/>`);
  }
  path(d, fill, extra = "") { return this.add(`<path d="${d}" fill="${fill}" ${extra}/>`); }
  line(d, color, w, extra = "") { return this.add(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`); }
  oval(x, y, rx, ry, fill, extra = "") { return this.add(`<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`); }
  rect(x, y, w, h, r, fill, extra = "") { return this.add(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" rx="${r}" fill="${fill}" ${extra}/>`); }
  svg() { return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w * this.scale}" height="${this.h * this.scale}" viewBox="0 0 ${this.w} ${this.h}">${DEFS}${this.out.join("\n")}</svg>\n`; }
  save(name, dark = 0) { writeFileSync(at(`../mods/coffee-bar/art/${name}.svg`), dark ? dim(this.svg(), dark) : this.svg()); }
}

// ---------- the room ----------
const P = (x, y, z = 0) => [ROOM.ox + (x - y) * ROOM.hw, ROOM.oy + (x + y) * ROOM.hh - z];
const box = (g, x, y, z, dx, dy, dz, [top, left, right]) => {
  const X = x + dx, Y = y + dy, Z = z + dz;
  g.poly([P(x, Y, Z), P(X, Y, Z), P(X, Y, z), P(x, Y, z)], left);
  g.poly([P(X, y, Z), P(X, Y, Z), P(X, Y, z), P(X, y, z)], right);
  g.poly([P(x, y, Z), P(X, y, Z), P(X, Y, Z), P(x, Y, Z)], top);
};
const shade = (g, x, y, dx, dy, o = 0.16) => g.poly([P(x, y), P(x + dx, y), P(x + dx, y + dy), P(x, y + dy)], "#3b1f12", `opacity="${o}"`);
/** An upright round thing: jar, hopper, pot. */
const drum = (g, x, y, z, r, h, side, top, extra = "") => {
  const [a, b] = P(x, y, z), k = r * 0.5;
  g.path(`M${n2(a - r)} ${n2(b - h)}V${n2(b)}A${r} ${k} 0 0 0 ${n2(a + r)} ${n2(b)}V${n2(b - h)}Z`, side, extra);
  g.oval(a, b - h, r, k, top, extra);
};
const WOOD = ["#d19a64", "#a3683f", "#855232"], DARK = ["#8f5f3f", "#6a422b", "#543322"], STEEL = ["#eef1f2", "#bcc4ca", "#98a2aa"];
const BLACK = ["#55545e", "#37363f", "#2a2931"], RED = ["#e87a5f", "#c9523a", "#a8412d"], CREAM = ["#fff6e3", "#ead9b8", "#d5c09a"];
const WHITE = "#fffaf0", COFFEE = "#5b3320", INK = "#33211a";
const cup = (g, x, y, z, k = 1) => {
  const [a, b] = P(x, y, z);
  g.oval(a, b, 3.1 * k, 1.5 * k, "#d8c7a6"); g.oval(a, b - 0.3, 2.9 * k, 1.35 * k, WHITE);
  g.path(`M${n2(a - 2 * k)} ${n2(b - 3 * k)}Q${n2(a - 1.8 * k)} ${n2(b)} ${n2(a)} ${n2(b)}Q${n2(a + 1.8 * k)} ${n2(b)} ${n2(a + 2 * k)} ${n2(b - 3 * k)}Z`, "#f3e8d2");
  g.oval(a, b - 3 * k, 2 * k, 1 * k, WHITE); g.oval(a, b - 2.9 * k, 1.5 * k, 0.7 * k, COFFEE);
  g.line(`M${n2(a + 1.9 * k)} ${n2(b - 2.5 * k)}q${1.5 * k} .2 0 ${1.5 * k}`, WHITE, 0.6 * k);
};
const grinder = (g, x, y, z, body = BLACK) => {
  box(g, x, y, z, 0.7, 0.7, 11, body);
  const [a, b] = P(x + 0.35, y + 0.35, z + 11);
  g.path(`M${n2(a - 3)} ${n2(b)}L${n2(a - 5)} ${n2(b - 7)}A5 2.5 0 0 0 ${n2(a + 5)} ${n2(b - 7)}L${n2(a + 3)} ${n2(b)}A3 1.5 0 0 1 ${n2(a - 3)} ${n2(b)}Z`, "#a8703f", 'opacity=".9"');
  g.oval(a, b - 7, 5, 2.5, "#6b3f26"); g.oval(a - 1.2, b - 7.3, 1, 0.5, "#8d5a38"); g.oval(a + 1.6, b - 6.6, 1, 0.5, "#8d5a38");
  const [c, d] = P(x + 0.35, y + 0.7, z + 6); g.oval(c, d, 1.4, 1.6, "#f2c14e");
};
const machine = (g, x, y, z, dx) => {
  box(g, x, y, z, dx, 0.85, 3, STEEL); box(g, x + 0.05, y, z + 3, dx - 0.1, 0.4, 8, BLACK); box(g, x, y, z + 11, dx, 0.85, 5.5, RED);
  g.line(`M${P(x + 0.1, y + 0.85, z + 13.7).map(n2).join(" ")}L${P(x + dx - 0.1, y + 0.85, z + 13.7).map(n2).join(" ")}`, "#f6b8a4", 0.6);
  for (let i = 0.45; i < dx; i += 0.65) {
    const [a, b] = P(x + i, y + 0.85, z + 11);
    g.rect(a - 1.4, b - 0.6, 2.8, 2, 0.6, "#dfe4e7"); g.line(`M${n2(a)} ${n2(b + 1.2)}v3`, "#7a4528", 0.7);
    cup(g, x + i, y + 0.75, z + 3, 0.85);
  }
  for (let i = 0; i < 3; i++) cup(g, x + 0.4 + i * 0.6, y + 0.35, z + 16.5, 0.75);
};
const N = ROOM.n, H = 46;
const panes = (g, sky, hill, far) => { for (const [a, b] of [[7.2, 8.35], [8.5, 9.65]]) {
  g.poly([P(0, a, 39), P(0, b, 39), P(0, b, 21), P(0, a, 21)], sky);
  const p = (y, z) => P(0, y, z).map(n2).join(" "), m = (a + b) / 2;
  g.path(`M${p(a, 21)}L${p(a, 29)}Q${p(m, 33)} ${p(b, 27)}L${p(b, 21)}Z`, far);
  g.path(`M${p(a, 21)}L${p(a, 24)}Q${p(m + 0.2, 30)} ${p(b, 25)}L${p(b, 21)}Z`, hill);
} };
const room = new Art(ROOM.w, ROOM.h, 3);
box(room, 0, 0, -8, N, N, 8, ["#e6c79b", "#7a4b30", "#623b26"]);
for (let x = 0; x < N; x++) { // floorboards
  room.poly([P(x, 0), P(x + 1, 0), P(x + 1, N), P(x, N)], ["#e4c497", "#e9cca2", "#e1bf90"][x % 3]);
  room.line(`M${P(x, 0).join(" ")}L${P(x, N).join(" ")}`, "#c9a274", 0.35);
  for (const y of [(x * 3.7) % 5 + 1, (x * 3.7) % 5 + 5.4]) if (y < N) room.line(`M${P(x, y).map(n2).join(" ")}L${P(x + 1, y).map(n2).join(" ")}`, "#c9a274", 0.35);
}
room.poly([P(0, 0, H), P(0, N, H), P(0, N), P(0, 0)], "url(#wl)");
room.poly([P(0, 0, H), P(N, 0, H), P(N, 0), P(0, 0)], "url(#wr)");
room.poly([P(0, 0, 14), P(0, N, 14), P(0, N), P(0, 0)], "#855638"); room.poly([P(0, 0, 14), P(N, 0, 14), P(N, 0), P(0, 0)], "#9c6743");
for (let i = 1; i < N; i++) { room.line(`M${P(0, i, 13).join(" ")}L${P(0, i).join(" ")}`, "#6f452c", 0.4); room.line(`M${P(i, 0, 13).join(" ")}L${P(i, 0).join(" ")}`, "#855738", 0.4); }
room.line(`M${P(0, N, 14).join(" ")}L${P(0, 0, 14).join(" ")}L${P(N, 0, 14).join(" ")}`, "#c08a5c", 1);
room.line(`M${P(0, N, H).join(" ")}L${P(0, 0, H).join(" ")}L${P(N, 0, H).join(" ")}`, "#fff0d4", 2.2);
room.line(`M${P(0, 0, H - 1).join(" ")}L${P(0, 0).join(" ")}`, "#2f4c42", 0.6, 'opacity=".5"');
// window, and the light it throws
room.poly([P(0, 7, 40.5), P(0, 9.85, 40.5), P(0, 9.85, 19.5), P(0, 7, 19.5)], "#fff6e3");
panes(room, "url(#sky)", "#7fb98a", "#a5d0a4");
const sun = new Art(ROOM.w, ROOM.h, 3);
for (const [a, b] of [[6.2, 7.3], [7.5, 8.6]]) sun.poly([P(2.4, a), P(4.8, a + 0.5), P(4.8, b + 0.5), P(2.4, b)], "#fff3c4", 'opacity=".3"');
sun.save("sun");
// shelf
box(room, 7.6, 0, 26.5, 2.1, 0.4, 1.6, WOOD);
[["#fff0d4", "#c9523a"], ["#c9523a", "#fff0d4"], ["#6f9f7a", "#fff0d4"]].forEach(([bag, label], i) => {
  const [a, b] = P(8 + i * 0.68, 0.22, 28.1), h = 8 + (i % 3);
  room.path(`M${n2(a - 2.6)} ${n2(b)}V${n2(b - h + 1.4)}Q${n2(a - 2.6)} ${n2(b - h)} ${n2(a - 1.4)} ${n2(b - h)}H${n2(a + 1.4)}Q${n2(a + 2.6)} ${n2(b - h)} ${n2(a + 2.6)} ${n2(b - h + 1.4)}V${n2(b)}Q${n2(a)} ${n2(b + 1.4)} ${n2(a - 2.6)} ${n2(b)}Z`, bag);
  room.rect(a - 1.5, b - h * 0.6, 3, 2.8, 0.6, label);
});
const bulbs = (g, lit) => { for (const side of [(i) => P(0, i, H - 3), (i) => P(i, 0, H - 3)]) for (let i = 0; i < N; i += 2.5) {
  const [ax, ay] = side(i), [bx, by] = side(i + 2.5), q = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t + 8 * t * (1 - t) * 1.4];
  if (!lit) g.line(`M${n2(ax)} ${n2(ay)}Q${n2((ax + bx) / 2)} ${n2((ay + by) / 2 + 5.6)} ${n2(bx)} ${n2(by)}`, "#2b3a34", 0.45);
  for (const t of [0.17, 0.5, 0.83]) { const [x, y] = q(t); if (lit) g.oval(x, y + 1.2, 5, 5, "url(#glow)"); g.oval(x, y + 1.2, 1, 1.2, lit ? "#ffe08a" : "#9a8f78"); }
} };
bulbs(room, false);
// one counter along both walls, five stations from left to right: order, gather, build, check, serve
shade(room, 0.8, 1.5, 9, 0.55); shade(room, 1.5, 1.5, 0.55, 8.4);
/** A stretch of counter along the left wall (from y to Y) or the right one (from x to X): top and front only, so stretches join. */
const left = (g, y, Y) => { g.poly([P(1.5, y, 14), P(1.5, Y, 14), P(1.5, Y), P(1.5, y)], WOOD[2]); g.poly([P(1.6, y, 15.8), P(1.6, Y, 15.8), P(1.6, Y, 14), P(1.6, y, 14)], CREAM[2]); g.poly([P(0.3, y, 15.8), P(1.6, y, 15.8), P(1.6, Y, 15.8), P(0.3, Y, 15.8)], CREAM[0]); };
const right = (g, x, X) => { g.poly([P(x, 1.5, 14), P(X, 1.5, 14), P(X, 1.5), P(x, 1.5)], WOOD[1]); g.poly([P(x, 1.6, 15.8), P(X, 1.6, 15.8), P(X, 1.6, 14), P(x, 1.6, 14)], CREAM[1]); g.poly([P(x, 0.3, 15.8), P(X, 0.3, 15.8), P(X, 1.6, 15.8), P(x, 1.6, 15.8)], CREAM[0]); };
const jar = (g, x, y) => { drum(g, x, y, 15.8, 3.2, 8, "#8a5735", "#5d3823"); drum(g, x, y, 23.8, 3.3, 1.4, "#cfc7b6", "#e8e2d4"); };
const togo = (g, x, y) => { const [a, b] = P(x, y, 15.8); g.path(`M${n2(a - 2.3)} ${n2(b - 6.4)}L${n2(a - 1.6)} ${n2(b)}Q${n2(a)} ${n2(b + 1)} ${n2(a + 1.6)} ${n2(b)}L${n2(a + 2.3)} ${n2(b - 6.4)}Z`, WHITE); g.path(`M${n2(a - 2.1)} ${n2(b - 4.6)}L${n2(a - 1.8)} ${n2(b - 1.8)}Q${n2(a)} ${n2(b - 1)} ${n2(a + 1.8)} ${n2(b - 1.8)}L${n2(a + 2.1)} ${n2(b - 4.6)}Q${n2(a)} ${n2(b - 3.8)} ${n2(a - 2.1)} ${n2(b - 4.6)}Z`, "#d19a64"); g.oval(a, b - 6.6, 2.6, 1.2, INK); g.oval(a, b - 7.2, 2, 0.9, "#4a3a36"); };
// station: [its stretches of counter, what stands on it]; the furthest first
const GEAR = {
  build: [(g) => { left(g, 0.3, 3.5); right(g, 1.5, 4.4); }, (g) => { machine(g, 0.95, 0.5, 15.8, 2.1); cup(g, 0.95, 2.6, 15.8); cup(g, 0.95, 3.1, 15.8); }],
  gather: [(g) => left(g, 3.5, 6.7), (g) => { grinder(g, 0.6, 3.7, 15.8); box(g, 0.6, 4.75, 15.8, 0.75, 0.85, 1.6, BLACK); cup(g, 0.95, 5.15, 17.4); jar(g, 0.9, 5.95); jar(g, 0.9, 6.45); }],
  order: [(g) => left(g, 6.7, 9.7), (g) => { box(g, 0.6, 7.6, 15.8, 0.6, 0.8, 6, BLACK); g.poly([P(1.21, 7.7, 21), P(1.21, 8.3, 21), P(1.21, 8.3, 17.4), P(1.21, 7.7, 17.4)], "#8fd0c4"); g.poly([P(0.7, 8.8, 15.9), P(1.3, 8.8, 15.9), P(1.3, 9.25, 15.9), P(0.7, 9.25, 15.9)], "#c9523a"); }],
  check: [(g) => right(g, 4.4, 7.2), (g) => { box(g, 4.8, 0.65, 15.8, 0.7, 0.65, 7, STEEL); const [a, b] = P(5.15, 1.3, 19.6); g.oval(a, b, 1.9, 2.1, "#37363f"); g.line(`M${n2(a)} ${n2(b)}l.9 -1.1`, "#f2c14e", 0.6); for (let i = 0; i < 3; i++) cup(g, 5.95 + i * 0.5, 0.95, 15.8, 0.9); }],
  serve: [(g) => right(g, 7.2, 9.7), (g) => { togo(g, 7.6, 0.8); togo(g, 8.05, 0.8); const [a, b] = P(8.95, 1, 15.8); g.oval(a, b, 4, 1.8, "#6a422b"); g.path(`M${n2(a - 3)} ${n2(b - 0.6)}a3 3.4 0 0 1 6 0Z`, "#f2c14e"); g.oval(a - 1.1, b - 2.2, 0.6, 0.9, "#ffe9a8"); g.oval(a, b - 4.3, 0.7, 0.7, "#c98a1f"); }],
};
// The signs' lettering, one stroke per line: [path, width]. Drawn and not typed, so it needs no font and leans with the wall.
const O = "M2.1 -1.35A1.05 1.35 0 1 1 0 -1.35A1.05 1.35 0 1 1 2.1 -1.35";
const GLYPHS = {
  U: ["M0 -4.2V-1.5A1.4 1.5 0 0 0 2.8 -1.5V-4.2", 2.8], G: ["M3 -3.3A1.6 2.1 0 1 0 3.1 -1.1V-1.9H1.9", 3.1], B: ["M0 0V-4.2H1.3A1 1 0 0 1 1.3 -2.2H0M1.3 -2.2A1.1 1.1 0 0 1 1.3 0H0", 2.4], C: ["M2.9 -3.4A1.6 2.1 0 1 0 2.9 -.8", 2.9], F: ["M0 0V-4.2H2.4M0 -2.2H2", 2.4],
  O: ["M3.3 -2.1A1.65 2.1 0 1 1 0 -2.1A1.65 2.1 0 1 1 3.3 -2.1", 3.3], T: ["M0 -4.2H2.8M1.4 -4.2V0", 2.8], S: ["M2.4 -3.6Q2 -4.2 1.25 -4.2Q.1 -4.2 .1 -3.2Q.1 -2.35 1.25 -2.15Q2.5 -1.95 2.5 -1.05Q2.5 0 1.25 0Q.35 0 0 -.7", 2.5],
  g: [O + "M2.1 -2.7V.1Q2.1 1.3 1 1.3Q.4 1.3 .1 .95", 2.1], v: ["M0 -2.7L1 0L2 -2.7", 2], w: ["M0 -2.7L.8 0L1.6 -2.4L2.4 0L3.2 -2.7", 3.2],
  a: [O + "M2.1 -2.7V0", 2.1], c: ["M1.9 -2.2A1.05 1.35 0 1 0 1.9 -.5", 1.9], d: [O + "M2.1 -4.2V0", 2.1], e: ["M.05 -1.45H2.1A1.05 1.35 0 1 0 1.75 -.35", 2.1], h: ["M0 -4.2V0M0 -1.5A1 1.2 0 0 1 2 -1.5V0", 2], i: ["M0 -2.7V0M0 -3.95V-3.9", 0], k: ["M0 -4.2V0M1.8 -2.7L0 -1.1M.7 -1.7L1.9 0", 1.9],
  l: ["M0 -4.2V0", 0], n: ["M0 0V-2.7M0 -1.5A1 1.2 0 0 1 2 -1.5V0", 2], r: ["M0 0V-2.7M0 -1.4Q.2 -2.7 1.3 -2.6", 1.3], s: ["M1.6 -2.3Q1.3 -2.7 .8 -2.7Q.05 -2.7 .05 -2.05Q.05 -1.5 .85 -1.4Q1.7 -1.25 1.7 -.65Q1.7 0 .85 0Q.2 0 0 -.5", 1.7], t: ["M.6 -3.7V-.7Q.6 0 1.4 0M0 -2.7H1.4", 1.4], u: ["M0 -2.7V-1.2A1 1.2 0 0 0 2 -1.2M2 -2.7V0", 2],
};
const GAP = 0.95, wide = (word) => [...word].reduce((n, c) => n + GLYPHS[c][1] + GAP, -GAP);
/** A wooden board hanging from a nail, flat against its wall. */
const board = (g, { key, sign }, lit) => {
  const [a, b] = signAt(key), K = 1.15, w = wide(sign) * K, h = w / 2 + 2.4, edge = lit ? "#c98a4a" : "#a3683f";
  g.add(`<g transform="matrix(1 ${a < ROOM.ox ? -0.5 : 0.5} 0 1 ${n2(a)} ${n2(b)})">`);
  g.rect(-h + 0.9, -3.5, 2 * h, 8.8, 1.1, "#14231d", 'opacity=".45"');
  g.line(`M${n2(-h + 2)} -4L0 -8.4L${n2(h - 2)} -4`, "#e8dcc2", 0.45); g.oval(0, -8.5, 0.75, 0.75, "#f2c14e");
  g.rect(-h, -4.4, 2 * h, 8.8, 1.1, edge); g.rect(-h + 0.75, -3.65, 2 * h - 1.5, 7.3, 0.6, lit ? "#fff1cf" : "#5d3823");
  let x = -w / 2; for (const c of sign) { g.add(`<g transform="translate(${n2(x)} 2.4) scale(${K})">`); g.line(GLYPHS[c][0], lit ? INK : "#fff6e3", lit ? 0.72 : 0.62); g.add("</g>"); x += (GLYPHS[c][1] + GAP) * K; }
  g.add("</g>");
};
/** The light under a lit sign, down to the floor of its station. */
const light = (g, key) => {
  const [a, b] = signAt(key), [c, floor] = P(...SPOTS[key][0]), k = a < ROOM.ox ? -4.5 : 4.5;
  g.path(`M${n2(a - 9)} ${n2(b - k)}L${n2(c - 19)} ${n2(floor)}A19 7.5 0 0 0 ${n2(c + 19)} ${n2(floor)}L${n2(a + 9)} ${n2(b + k)}Z`, "url(#cone)"); g.oval(a, b, 25, 14, "url(#glow)");
};
const END = (g) => { box(g, 0.4, 9.6, 0, 1.1, 0.1, 14, WOOD); box(g, 9.6, 0.4, 0, 0.1, 1.1, 14, WOOD); };
for (const [counter] of Object.values(GEAR)) counter(room);
END(room);
for (const [name, [counter, gear]] of Object.entries(GEAR)) {
  gear(room);
  const g = new Art(ROOM.w, ROOM.h, 3); counter(g); gear(g); light(g, name); board(g, STATIONS.find((x) => x.key === name), true); g.save("lit-" + name);
}
const signs = new Art(ROOM.w, ROOM.h, 3); // less dark than the room, so they can be read
for (const x of STATIONS) board(signs, x, false);
signs.save("signs", 0.18);
{ // the way along it: small arrows between the stations
  const arrow = (x, y, dx, dy) => { const p = (a, b) => P(x + dx * a - dy * b, y + dy * a + dx * b).map(n2).join(" "); room.line(`M${p(-0.16, -0.24)}L${p(0.12, 0)}L${p(-0.16, 0.24)}`, "#8d5a38", 0.9, 'opacity=".75"'); };
  for (const y of [6.85, 6.5, 3.95, 3.6]) arrow(2.3, y, 0, -1);
  for (const x of [4.2, 4.55, 7.1, 7.45]) arrow(x, 2.3, 1, 0);
}
{ // rug
  const r = (a, b, c, d) => [P(a, b), P(c, b), P(c, d), P(a, d)];
  room.poly(r(6.5, 6.5, 9.6, 9.6), "#bf4d38"); room.add(`<polygon points="${r(6.75, 6.75, 9.35, 9.35).map((p) => p.map(n2).join(",")).join(" ")}" fill="#d9775f" stroke="#f6d9b8" stroke-width=".7" stroke-linejoin="round"/>`);
}
const lounge = new Art(ROOM.w, ROOM.h, 3);
{ // two sofas in a corner, for whoever is off
  const S = ["#5d7fa3", "#47668a", "#3a5674"], B = ["#6c8fb3", "#527398", "#42607f"], O = SOFA.at, L = SOFA.end - O, l = L - 0.3; // L: a wing with its arm, l: without
  shade(lounge, O, O, L + 0.15, 1.5); shade(lounge, O, O + 1.5, 1.5, L - 1.35);
  box(lounge, O, O, 0, l, 0.4, 13, B); box(lounge, O, O + 0.4, 0, 0.4, l - 0.4, 13, B);
  box(lounge, O + 0.4, O + 0.4, 0, l - 0.4, 0.95, 5, S); box(lounge, O + 0.4, O + 1.35, 0, 0.95, l - 1.35, 5, S);
  for (let i = 0; i < 3; i++) box(lounge, O + 0.42 + i * 0.98, O + 0.4, 5, 0.94, 0.9, 1.6, B);
  for (let i = 0; i < 2; i++) box(lounge, O + 0.4, O + 1.4 + i * 0.98, 5, 0.9, 0.94, 1.6, B);
  box(lounge, O + l, O, 0, 0.3, 1.35, 8.5, B); box(lounge, O, O + l, 0, 1.35, 0.3, 8.5, B);
}
lounge.save("lounge", 0.5);
const plant = new Art(ROOM.w, ROOM.h, 3), stools = STOOLS.map(() => new Art(ROOM.w, ROOM.h, 3)); // apart from the room, as people walk behind them
STOOLS.forEach(({ x, y }, i) => { const g = stools[i], [a, b] = P(x, y); g.oval(a + 0.6, b + 0.7, 6, 2.9, "#3b1f12", 'opacity=".22"'); drum(g, x, y, 0, 5.2, 5, "#8c3b2a", "#c9523a"); g.oval(a, b - 5.2, 3.9, 1.8, "#d9775f"); g.save("stool-" + i, 0.35); });
{ // plant
  const room = plant, [a, b] = P(PLANT.x, PLANT.y); room.oval(a, b + 0.5, 6, 2.8, "#3b1f12", 'opacity=".18"');
  for (const [dx, dy, r] of [[-5, -15, -50], [5, -15, 50], [-3, -20, -22], [3.4, -20, 24], [0, -22, 0], [-6, -11, -75], [6, -11, 75]])
    room.add(`<ellipse cx="${n2(a + dx)}" cy="${n2(b + dy)}" rx="2.1" ry="5" fill="${dx % 2 ? "#6fa071" : "#85b583"}" transform="rotate(${r} ${n2(a + dx)} ${n2(b + dy)})"/>`);
  room.path(`M${n2(a - 4.6)} ${n2(b - 8)}L${n2(a - 3.4)} ${n2(b)}Q${n2(a)} ${n2(b + 2)} ${n2(a + 3.4)} ${n2(b)}L${n2(a + 4.6)} ${n2(b - 8)}Z`, "#c9523a"); room.oval(a, b - 8, 4.8, 2.2, "#e87a5f"); room.oval(a, b - 8, 3.8, 1.6, "#4a2c1d");
}
plant.save("plant", 0.5);
const glow = new Art(ROOM.w, ROOM.h, 3); bulbs(glow, true); glow.save("bulbs");
const day = new Art(ROOM.w, ROOM.h, 3); panes(day, "url(#sky)", "#7fb98a", "#a5d0a4"); day.save("day");
room.save("room", 0.5);

const night = new Art(ROOM.w, ROOM.h, 3);
panes(night, "url(#dusk)", "#1f3a38", "#2b4a4a");
{ const [a, b] = P(0, 7.7, 35); night.path(`M${n2(a)} ${n2(b - 2.6)}a2.6 2.6 0 1 0 2.4 3.6a2.2 2.2 0 0 1 -2.4 -3.6Z`, "#ffefb8"); }
for (const [y, z] of [[7.4, 36], [8.1, 37], [8.8, 36], [9.3, 37], [9.5, 34]]) { const [a, b] = P(0, y, z); night.oval(a, b, 0.4, 0.4, "#ffffff"); }
night.save("night");

// ---------- baristas: one sheet per look, two frames per pose ----------
const { w: CW, h: CH } = CELL;
function barista(g, look, pose, f) {
  const { skin, hair, shirt, apron, bun } = look, sad = pose === "fail";
  const step = pose === "walk" || pose === "away" ? (f ? 1.3 : -1.3) : 0, sits = OFF.includes(pose) || HOBBIES.some((h) => h.key === pose);
  const leg = (x, d) => { const to = n2(x + d * 0.9); g.line(`M${x} 25L${to} ${n2(29 - Math.max(0, d))}`, "#40384a", 2.5); g.line(`M${n2(to - 0.3)} ${n2(30 - Math.max(0, d))}h1`, INK, 1.9); };
  if (sits) { g.line("M10.2 24L9.6 28.6M13.8 24L14.4 28.6", "#40384a", 2.7); g.line("M9 30h1.2M13.8 30h1.2", INK, 1.9); g.add(`<g transform="translate(0 -1.8)">`); } else { leg(10.2, step); leg(13.8, -step); }
  g.path("M8.6 16.4Q12 14.6 15.4 16.4Q16.6 20.5 16.4 26Q12 27.4 7.6 26Q7.4 20.5 8.6 16.4Z", shirt);
  const back = pose === "away"; // from behind: the apron is its strings, the face is hair
  if (back) { g.path("M7.9 21.6Q12 23 16.1 21.6L16.3 26.2Q12 27.6 7.7 26.2Z", apron, 'opacity=".55"'); g.line("M7.9 21.6Q12 23 16.1 21.6M12 22.4l-1.5 2.4M12 22.4l1.4 2.2M10.6 15.8L12 22M13.4 15.8L12 22", apron, 0.7); }
  else g.path("M9.6 18.3H14.4Q15.6 22 15.5 26.6Q12 27.8 8.5 26.6Q8.4 22 9.6 18.3Z", apron); if (!back) g.line("M9.9 18.4L10.4 15.9M14.1 18.4L13.6 15.9", apron, 0.7);
  if (!back) g.path("M10.2 22.6h3.6v1.2q-1.8 1.6 -3.6 0Z", "#ffffff", 'opacity=".28"');
  const hy = sad ? 10.9 : 10.2;
  if (pose === "rest") g.add(`<g transform="rotate(${f ? 11 : 9} 12 16) translate(0 ${f ? 0.7 : 0.3})">`);
  if (bun) g.oval(12, hy - 6.3, 2.3, 2.1, hair);
  g.oval(12, hy - 0.5, 5.7, 5.5, hair); g.oval(6.9, hy + 1, 0.9, 1.2, skin); g.oval(17.1, hy + 1, 0.9, 1.2, skin);
  if (back) { if (!bun && sits) g.path(`M6.3 ${hy - 1}Q6.4 ${hy - 6.6} 12 ${hy - 6.6}Q17.6 ${hy - 6.6} 17.7 ${hy - 1}Q12 ${hy + 0.6} 6.3 ${hy - 1}Z`, apron); }
  else {
  g.path(`M7.2 ${hy - 0.4}Q9.6 ${hy - 0.8} 11 ${hy - 2.7}Q13.6 ${hy - 0.9} 16.8 ${hy - 0.6}Q17.3 ${hy + 5.6} 12 ${hy + 5.6}Q6.7 ${hy + 5.6} 7.2 ${hy - 0.4}Z`, skin);
  if (!bun && sits) { /* their own cap is for breaks: at work the hat tells the effort */ g.path(`M6.3 ${hy - 2}Q6.6 ${hy - 6.6} 12 ${hy - 6.6}Q17.4 ${hy - 6.6} 17.7 ${hy - 2}Q12 ${hy - 3.9} 6.3 ${hy - 2}Z`, apron); g.line(`M15.8 ${hy - 2.7}q2.6 .3 3.4 1.2`, apron, 1.1); }
  const ey = hy + 1.4;
  if (["done", "rest", "cup"].includes(pose) && (pose !== "cup" || f)) g.line(`M8.9 ${ey}q.8 -.9 1.6 0M13.5 ${ey}q.8 -.9 1.6 0`, INK, 0.55);
  else { g.oval(9.7, ey, 0.62, 0.85, INK); g.oval(14.3, ey, 0.62, 0.85, INK); }
  g.oval(8.5, ey + 1.5, 0.9, 0.55, "#e2694f", 'opacity=".35"'); g.oval(15.5, ey + 1.5, 0.9, 0.55, "#e2694f", 'opacity=".35"');
  if (sad) g.line(`M11 ${ey + 2.6}q1 -.9 2 0`, "#7a2d22", 0.55); else if (pose === "blocked") g.oval(12, ey + 2.2, 0.8, 0.9, "#7a2d22"); else g.line(`M11 ${ey + 1.9}q1 .9 2 0`, "#8f3f2e", 0.55);
  }
  if (pose === "rest") g.add("</g>");

  const arm = (left, hx, hyy) => { const x = left ? 8.6 : 15.4; g.line(`M${x} 17.9Q${left ? Math.min(x, hx) - 1.2 : Math.max(x, hx) + 1.2} ${n2((17.9 + hyy) / 2 + 0.6)} ${hx} ${hyy}`, shirt, 2.1); g.oval(hx, hyy, 1.25, 1.25, skin); };
  const steam = (x, y) => g.line(`M${x} ${y}q${f ? 1 : -1} -1.1 0 -2.2t0 -2.2`, "#ffffff", 0.6, 'opacity=".8"');
  const mug = (x, y, k = 1) => { g.path(`M${n2(x - 2 * k)} ${y}h${4 * k}l${-0.5 * k} ${3 * k}q${-1.5 * k} ${0.8 * k} ${-3 * k} 0Z`, WHITE); g.oval(x, y, 2 * k, 0.75 * k, "#f3e8d2"); g.oval(x, y, 1.5 * k, 0.5 * k, COFFEE); g.line(`M${n2(x + 1.8 * k)} ${n2(y + 0.7)}q${1.5 * k} .3 -.3 ${1.4 * k}`, WHITE, 0.6 * k); };
  const lit = (s) => g.lit(s);
  switch (pose) {
    case "idle": arm(1, 8.2, 23.4); mug(13.6, f ? 20 : 21.4, 0.9); arm(0, 15.4, f ? 21.6 : 23); break;
    case "walk": case "away": arm(1, 7 + step, 22.6); arm(0, 17 + step, 22.6); break;
    case "order": g.rect(8.6, 18.6, 5, 6, 0.6, "#ffffff"); g.line(`M9.7 20.3h2.8M9.7 21.8h${f ? 2.8 : 1.2}`, "#a59b92", 0.5); arm(1, 8.7, 23.2); g.line(`M13.4 ${f ? 21.6 : 20.2}l1.6 -2.6`, "#f2c14e", 0.8); arm(0, 15.2, f ? 20.8 : 19.4); break;
    case "weigh": g.rect(6.2, 24.6, 10.4, 2.2, 0.7, "#37363f"); g.rect(7.4, 25.2, 3.2, 1, 0.4, "#9df08a"); g.path("M7.8 22.4h6l-1 2.2h-4Z", WHITE); arm(1, 7.2, 22.6);
      g.oval(14.6, f ? 19.2 : 20.8, 1.9, 1, "#b4bcc4"); g.oval(14.6, f ? 18.9 : 20.5, 1.4, 0.6, COFFEE); if (f) { g.oval(11.8, 20.4, 0.5, 0.7, COFFEE); g.oval(12.6, 21.8, 0.5, 0.7, COFFEE); } arm(0, 17, f ? 18.8 : 20.4); break;
    case "grind": g.rect(9.2, 18.4, 5.6, 7, 1.4, "#46454f"); g.rect(10, 23.2, 4, 1.7, 0.4, "#d19a64"); g.path("M9.6 18.6h4.8l.6 -1.8h-6Z", "#a8703f"); arm(1, 8.8, 22.4); g.line(`M12 16.8L${f ? 15.4 : 9.4} ${f ? 15.6 : 15.8}`, "#dfe4e7", 0.9); arm(0, f ? 15.8 : 10, 15.8); break;
    case "brew": g.path("M5.4 21.2h6.4l-2.2 3h-2Z", WHITE); g.oval(8.6, 21.2, 3.2, 0.9, COFFEE); mug(8.6, 24.6, 0.85); arm(1, 6.4, 23.8);
      g.path("M14.6 15.8q3 -1.6 5.6 0l.6 4.4q-3.2 1.4 -6.4 0Z", "#b4bcc4"); g.line("M14.6 18.4q-2.6 -.2 -4.2 -2", "#b4bcc4", 0.9); g.line(`M10.3 16.6q-1.3 .4 -1.4 ${f ? 4.2 : 3.4}`, "#8fd0e8", 0.7); arm(0, 18.4, 18.2); break;
    case "measure": g.rect(8.4, 18.8, 7.2, 5, 1, "#dfe4e7"); g.rect(9.3, 19.7, 5.4, 2.2, 0.5, f ? "#9df08a" : "#4c8a55"); g.oval(12, 22.9, 0.5, 0.5, "#8b959e"); arm(1, 8.3, 22); arm(0, 15.7, 22); break;
    case "cup": mug(8, 22.4, 1.1); arm(1, 6.6, 24.4); g.line(f ? "M12.8 14.6l3.4 1.2" : "M9 21.4l5 -1.6", "#dfe4e7", 0.8); arm(0, f ? 16.4 : 14.4, f ? 16 : 20); break;
    case "dial": g.rect(8.2, 18.2, 7.6, 7.4, 1.2, "#c9523a"); g.oval(12, 21.8, 2.4, 2.4, "#eef1f2"); g.line(f ? "M12 21.8l1.4 1.3" : "M12 21.8l-1.4 -1.3", INK, 0.7); arm(1, 8.2, 22.4); arm(0, f ? 14.6 : 14.2, f ? 23.4 : 20.6); break;
    case "pull": g.rect(5.6, 17.6, 6.4, 2, 0.8, "#46454f"); g.line("M8.8 19.6v3", f ? "#8a5230" : COFFEE, 0.8); mug(8.8, 22.6, 0.95); arm(1, 6.4, 20.6); arm(0, 17.6, 19.4); g.oval(18.4, 17.4, 2.7, 2.7, "#eef1f2"); g.rect(17.7, 13.9, 1.4, 1.1, 0.3, "#8b959e"); g.line(f ? "M18.4 17.4l1.4 -.8" : "M18.4 17.4v-1.6", "#c9523a", 0.6); break;
    case "fail": arm(1, 6.6, 22.6); g.add(`<g transform="rotate(62 18.4 22)">`); mug(18.4, 20.8, 0.95); g.add("</g>"); arm(0, 17, 21.6); g.line(`M20.6 24v${f ? 3.6 : 1.6}`, COFFEE, 0.9); g.oval(20.2, 28.6, f ? 2.6 : 1.4, 0.8, COFFEE); g.path(`M17.4 ${hy - 2}q1.3 1.9 0 2.5q-1.3 -.6 0 -2.5Z`, "#8fd0e8"); break;
    case "knock": g.path("M6.4 23.4h8.6l-.8 3.6q-3.4 1 -7 0Z", "#7a4b30"); g.oval(10.7, 23.4, 4.3, 1.1, "#3d2519"); arm(1, 7, 24); if (f) g.oval(10.4, 23, 1.6, 0.6, "#8d5a38"); g.line(`M11 ${f ? 21.6 : 17.6}h4.4`, "#46454f", 1.3); g.oval(10.6, f ? 21.6 : 17.6, 1.7, 0.9, "#b4bcc4"); arm(0, 16, f ? 21.4 : 17.6); break;
    case "blocked": arm(1, 7.2, 22.8); g.line(`M15.4 17.9Q20.6 16.4 20.8 ${f ? 9.6 : 10.2}`, shirt, 2.1); g.rect(18.2, f ? 1.4 : 2, 5.6, 7.6, 1.1, "#ffffff"); g.line(`M21 ${f ? 3.2 : 3.8}v2.6`, "#d6452c", 1.3); g.oval(21, f ? 7.6 : 8.2, 0.7, 0.7, "#d6452c"); g.oval(20.9, f ? 9.6 : 10.2, 1.3, 1.3, skin); break;
    // Breaks. What goes through `lit` keeps its light when the rest is dimmed.
    case "guitar": g.add('<g transform="rotate(-24 12 22.4)">'); g.path("M4.4 22.4Q4.4 19 7.4 19.2Q9.2 19.4 10.4 20.2Q11.6 19.7 12.6 20Q14.2 20.6 14.2 22.4T12.6 24.8Q11.6 25.1 10.4 24.6Q9.2 25.4 7.4 25.6Q4.4 25.8 4.4 22.4Z", "#d98a3d"); g.oval(10.9, 22.4, 1.25, 1.25, "#4a2414"); g.rect(12.2, 21.7, 10, 1.4, 0.4, "#6a3a20"); g.rect(21.6, 21.2, 2.6, 2.4, 0.6, "#3d2519"); g.line("M6.6 22.4H22", "#f4e6c8", 0.35); g.rect(6, 21.2, 0.9, 2.4, 0.3, "#4a2414"); g.add("</g>");
      arm(1, 9.4, f ? 25.2 : 22.4); arm(0, 18.2, f ? 19.4 : 20); lit(`<g transform="translate(${f ? 20.6 : 19.4} ${f ? 6.6 : 10})"><path d="M0 0V-4.2L2.8 -4.9V-.7" fill="none" stroke="#f2c14e" stroke-width=".7" stroke-linejoin="round"/><ellipse cx="-.8" cy="0" rx="1.05" ry=".8" fill="#f2c14e"/><ellipse cx="2" cy="-.7" rx="1.05" ry=".8" fill="#f2c14e"/></g>`); break;
    case "console": { const y = f ? 21 : 21.4; lit(`<ellipse cx="12" cy="${y - 5}" rx="10" ry="9.5" fill="url(#tv)"/>`); g.rect(5.6, y - 0.6, 12.8, 5.6, 1.7, "#3a3947"); g.rect(5.6, y - 0.6, 2.9, 5.6, 1.4, "#3fa7d6"); g.rect(15.5, y - 0.6, 2.9, 5.6, 1.4, "#ff5a4a");
      lit(`<rect x="8.8" y="${y}" width="6.4" height="4.4" rx=".4" fill="#1f5a63"/><path d="M8.8 ${y + 4.4}v-1.2h2v-.8h1.6v.8h2.8v1.2Z" fill="#8be07a"/><rect x="${f ? 12.6 : 9.8}" y="${f ? y + 0.6 : y + 1.8}" width="1.3" height="1.3" fill="#ffe08a"/>`); arm(1, 6.2, y + 3.4); arm(0, 17.8, y + (f ? 2.6 : 3.4)); break; }
    case "scroll": lit('<ellipse cx="12" cy="14.6" rx="9.5" ry="9.5" fill="url(#feed)"/>'); g.rect(9, 17.6, 6, 9, 1.1, "#24232c"); arm(1, 8.8, 24); arm(0, 15.2, f ? 21.4 : 24);
      lit(`<rect x="9.7" y="18.4" width="4.6" height="7.4" rx=".5" fill="#dcebff"/>` + (f ? '<rect x="10.3" y="18.4" width="3.4" height="1.6" fill="#ff7a5c"/><path d="M10.3 21h3.4M10.3 22h2.2" stroke="#6f86a8" stroke-width=".5"/><rect x="10.3" y="23.1" width="3.4" height="2.7" fill="#5fa8e8"/>' : '<path d="M10.3 19.3h3.4M10.3 20.3h2.2" stroke="#6f86a8" stroke-width=".5"/><rect x="10.3" y="21.3" width="3.4" height="2.6" fill="#ff7a5c"/><path d="M10.3 24.9h3.4" stroke="#6f86a8" stroke-width=".5"/>')); break;
    case "book": g.path("M4.8 18.8Q8.6 17.8 12 19.4Q15.4 17.8 19.2 18.8V25.6Q15.4 24.6 12 26.2Q8.6 24.6 4.8 25.6Z", "#b5452f"); g.path("M5.6 18.2Q9 17.4 12 19V25Q9 23.6 5.6 24.6Z", "#fff6e3"); g.path(f ? "M12 19Q14 14.8 16.6 15.4L16 21.6Q13.6 21.4 12 25Z" : "M18.4 18.2Q15 17.4 12 19V25Q15 23.6 18.4 24.6Z", "#fff6e3"); g.line("M7 20.2l3.4 .5M7 21.7l3.4 .5M7 23.1l2.4 .3" + (f ? "" : "M17 20.2l-3.4 .5M17 21.7l-3.4 .5"), "#a59b92", 0.45); arm(1, 5.4, 23.6); arm(0, f ? 17 : 18.6, f ? 17.4 : 23.6); break;
    case "knit": g.path("M8.4 21.4h7.2l.6 6.2q-1.2 .8 -2.1 0t-2.1 0t-2.1 0t-2.1 0Z", "#d9577a"); g.line("M8.6 23.2h6.8M8.4 25h7.2", "#f6c3cf", 0.7, 'stroke-dasharray=".7 .7"'); arm(1, 7.4, f ? 20.6 : 22); arm(0, 16.6, f ? 22 : 20.6);
      g.line(f ? "M6.2 18.6L14.6 22.2M17.6 19.4L9.6 21.4" : "M6.4 19.4L14.4 21.4M17.8 18.6L9.4 22.2", "#f4e6c8", 0.8); g.line("M16.2 26.4q2 1.6 3.4 .8", "#d9577a", 0.5); g.oval(20.6, 27, 2.2, 2, "#d9577a"); g.line("M19.2 26.2q1.6 -.2 2.6 1.6M19.6 28q.4 -1.8 2 -2.4", "#f6c3cf", 0.4); break;
    case "music": arm(1, 8.4, f ? 23.4 : 22.6); arm(0, 15.6, f ? 22.6 : 23.4); g.line(`M6.3 ${hy + 0.6}Q5.8 ${hy - 7.3} 12 ${hy - 7.3}T17.7 ${hy + 0.6}`, "#f2f0ea", 1.3); g.rect(4.7, hy - 0.9, 2.9, 4.4, 1.2, "#e8543f"); g.rect(16.4, hy - 0.9, 2.9, 4.4, 1.2, "#e8543f");
      lit(`<path d="M${f ? 21.4 : 21} ${f ? 6 : 8.4}v-3.6q1.4 .3 1.6 1.7" fill="none" stroke="#9fd8c4" stroke-width=".7" stroke-linecap="round"/><ellipse cx="${f ? 20.6 : 20.2}" cy="${f ? 6 : 8.4}" rx="1" ry=".8" fill="#9fd8c4"/>`); break;
    case "sketch": g.add('<g transform="rotate(-6 11 22)">'); g.rect(5.4, 18.6, 10.8, 7.8, 0.6, "#8a5735"); g.rect(6.1, 19.2, 9.4, 6.6, 0.3, "#fffaf0"); g.line(`M7.2 24.4l2.2 -3.2l1.8 2.2l1 -1.2${f ? "l1.6 2.2" : ""}`, "#4b4a52", 0.55); g.oval(13.4, 20.8, 0.8, 0.8, "#f2c14e"); g.add("</g>"); arm(1, 5.8, 23.8); g.line(f ? "M14 23.8l3 -3.4" : "M12.4 22l3.2 -3.2", "#f2a13c", 0.9); arm(0, f ? 16.6 : 15.2, f ? 20.8 : 19.2); break;
    case "yoyo": arm(1, 8.2, 23.4); arm(0, 19.6, f ? 16.4 : 17.4); g.line(`M19.8 ${f ? 17 : 18}V${f ? 19 : 26}`, "#fff6e3", 0.4); g.oval(19.8, f ? 20.2 : 27, 2, 2, "#e8543f"); g.oval(19.8, f ? 20.2 : 27, 0.9, 0.9, "#ffd9a0"); break;
    case "rest": arm(1, 10.4, 23.8); arm(0, 13.6, 23.8); break;
    case "done": mug(12, 20.4, 1.35); arm(1, 9, 22.8); arm(0, 15, 22.8); steam(12, 19); break;
  }
  if (sits) g.add("</g>");
}
/** A sheet with two frames for each of `poses`. */
const sheet = (look, poses, off) => {
  const g = new Art(CW * poses.length * 2, CH, 3.5);
  poses.forEach((pose, p) => [0, 1].forEach((f) => {
    const one = new Art(CW, CH, 1), lights = []; one.lit = (s) => { one.add(`<!--${lights.push(s) - 1}-->`); }; barista(one, look, pose, f);
    const body = one.out.join("\n"), drawn = (off(pose) ? dim(body, 0.5) : body).replace(/<!--(\d+)-->/g, (_, i) => lights[i]);
    g.add(`<svg x="${(p * 2 + f) * CW}" y="0" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}">${drawn}</svg>`);
  }));
  return g;
};
LOOKS.forEach((look, i) => { sheet(look, POSES, (p) => OFF.includes(p)).save("barista-" + i); sheet(look, HOBBIES.map((h) => h.key), () => true).save("hobby-" + i); });

// ---------- effort: a cup that gets hotter ----------
/** One tongue of fire: outer, middle and core. x the middle, y the foot, `lean` where the tip goes. */
const flame = (g, x, y, h, w, lean) => [["#e2432a", 1], ["#ff8a34", 0.72], ["#ffe07a", 0.4]].forEach(([c, k]) => { const a = w * k / 2, t = h * k;
  g.path(`M${n2(x - a)} ${n2(y - t * 0.22)}C${n2(x - a * 1.1)} ${n2(y - t * 0.55)} ${n2(x + lean * k - a * 0.2)} ${n2(y - t * 0.6)} ${n2(x + lean * k)} ${n2(y - t)}C${n2(x + lean * k + a * 0.5)} ${n2(y - t * 0.65)} ${n2(x + a * 1.2)} ${n2(y - t * 0.55)} ${n2(x + a)} ${n2(y - t * 0.22)}Q${n2(x + a * 0.8)} ${n2(y)} ${n2(x)} ${n2(y)}Q${n2(x - a * 0.8)} ${n2(y)} ${n2(x - a)} ${n2(y - t * 0.22)}Z`, c); });
const wisp = (g, x, y, h, f, w = 1.1, o = 0.8) => { const d = f ? 1.3 : -1.3; g.line(`M${x} ${y}q${d} ${n2(-h / 4)} 0 ${n2(-h / 2)}t0 ${n2(-h / 2)}`, "#fff8ea", w, `opacity="${o}"`); };
const spark = (g, x, y, r) => g.path(`M${x} ${n2(y - r)}Q${x} ${y} ${n2(x + r)} ${y}Q${x} ${y} ${x} ${n2(y + r)}Q${x} ${y} ${n2(x - r)} ${y}Q${x} ${y} ${x} ${n2(y - r)}Z`, "#fff0a0");
const bolt = (g, x, y, k, m = 1) => g.path(`M${n2(x + 1.4 * k * m)} ${y}L${n2(x - 1.6 * k * m)} ${n2(y + 4 * k)}H${x}L${n2(x - 1.2 * k * m)} ${n2(y + 7.4 * k)}L${n2(x + 2 * k * m)} ${n2(y + 2.9 * k)}H${n2(x + 0.3 * k * m)}Z`, "#ffd84d", 'stroke="#fff6c8" stroke-width=".3" stroke-linejoin="round"');
/** Frames side by side, each clipped to its own cell. */
const strip = (w, h, scale, frames) => { const g = new Art(w * frames.length, h, scale); frames.forEach((draw, i) => { const one = new Art(w, h, 1); draw(one); g.add(`<svg x="${i * w}" y="0" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${one.out.join("\n")}</svg>`); }); return g; };
const both = (keys, draw) => keys.flatMap((key) => [0, 1].map((f) => (g) => draw(g, key, f)));
strip(24, 30, 4, both(CUPS, (g, key, f) => {
  const hot = CUPS.indexOf(key), ultra = key === "ultra", max = key === "max", k = key === "low" ? 0.84 : 1, y = 17, r = 6.6 * k; // y the rim
  if (max) g.oval(12, 20, 11.5, 10, "url(#glow)");
  if (ultra) { flame(g, 5.6, 28, f ? 19 : 23, 7.5, f ? -1.6 : 0.8); flame(g, 18.4, 28, f ? 23 : 19, 7.5, f ? -0.6 : 1.6); flame(g, 12, 25, f ? 24.4 : 22, 9.5, f ? 1.6 : -1.6); }
  if (!ultra) g.oval(12, 27.4, 8.6 * k, 1.9, hot ? "#d8c7a6" : "#6d6468");
  const body = hot ? (ultra ? "#4a2c26" : max ? "#fff3cf" : WHITE) : "#8b8287";
  g.line(`M${n2(12 + r - 0.6)} ${y + 2.4}q${n2(4.2 * k)} .2 ${n2(3 * k)} ${n2(3.2 * k)}t-4.4 2.6`, body, 1.5);
  g.path(`M${n2(12 - r)} ${y}Q${n2(12 - r * 0.95)} 27.2 12 27.2Q${n2(12 + r * 0.95)} 27.2 ${n2(12 + r)} ${y}Z`, body);
  g.oval(12, y, n2(r), 2, hot ? (ultra ? "#6b3a2c" : "#f3e8d2") : "#a39a9f"); g.oval(12, y + 0.1, n2(r - 1.1), 1.35, ultra ? "#ffb347" : hot ? COFFEE : "#6d6468");
  if (key === "medium") wisp(g, 12, 14.4, 7, f);
  if (key === "high") { wisp(g, 9, 14.6, 8.5, f, 1.3); wisp(g, 12.2, 13.8, 11.5, 1 - f, 1.4, 0.95); wisp(g, 15.4, 14.6, 8.5, f, 1.3); }
  if (key === "xhigh") { // over the rim and down the side
    g.path(`M5.2 17.4Q4.8 13.6 8 14.2Q9 ${f ? 11.4 : 12.6} 11.6 13Q14 ${f ? 12.4 : 10.8} 15.6 13.6Q19.4 13.4 18.8 17.4L18.4 ${f ? 21.6 : 23.4}Q17.4 ${f ? 23 : 24.8} 16.8 ${f ? 21.4 : 23}L16.4 18.8Q12 20 8.4 18.8L8 ${f ? 23.8 : 22}Q7.2 ${f ? 25.2 : 23.4} 6.4 ${f ? 23.4 : 21.6}Z`, "#b9794a");
    g.path("M6.4 16.6Q7 14.6 9 15.2Q11 13.4 13 14.8Q16 13.6 17.4 16.6Q12 18.4 6.4 16.6Z", "#e8c79a");
    for (const [x, a, b, s] of [[8, 10.4, 8.6, 1.1], [15.4, 8.8, 10.6, 1.3], [11.6, 7.4, 9.4, 0.8]]) g.oval(x, f ? a : b, s, s, "#d9a36c");
    wisp(g, 5.4, 11, 8, f, 1.3); wisp(g, 18.6, 11, 8, 1 - f, 1.3); }
  if (max) { bolt(g, 12, f ? 3.6 : 2.8, 1.25); for (const [x, y, r] of f ? [[4, 12, 2.4], [20.4, 8, 1.7], [21, 24, 1.8]] : [[4.6, 6, 1.7], [20, 12.6, 2.4], [2.8, 22, 1.8]]) spark(g, x, y, r); }
  if (ultra) { flame(g, 8.6, 18, f ? 8.5 : 11, 4.4, f ? 0.9 : -0.9); flame(g, 15.2, 18, f ? 11.5 : 8.5, 4.6, f ? -0.9 : 0.9); flame(g, 4.8, 29, f ? 8 : 6, 4.4, 0.4); flame(g, 19.4, 29, f ? 6 : 8, 4.4, -0.4); }
})).save("effort-cups");
// Hats, the same from behind. The middle of the head is at 12, 22: a hat rests on it at about 19 and is high enough for a bun.
strip(24, 24, 5, both(Object.keys(HATS), (g, key, f) => {
  if (key === "low") { g.path("M6 19.4Q5.8 12.8 12 12.8T18 19.4Q12 17.4 6 19.4Z", "#8fb0a8"); g.line("M9.4 14.2Q8.6 16 8.7 17.6M12 13.4V17.4M14.6 14.2Q15.4 16 15.3 17.6", "#769990", 0.5); g.line("M6.3 19.2Q12 17.2 17.7 19.2", "#dfeae5", 1.9); g.oval(12, 12.6, 1.6, 1.5, "#dfeae5"); }
  if (key === "medium") { g.path("M6.6 19Q2.8 16.8 5.6 14.4Q8.6 12 14 12.4Q20.8 13 20.4 16.4Q20 18.6 17.4 19Q12 17 6.6 19Z", "#c9a36a"); g.path("M6.6 19Q2.8 16.8 5 15Q9 18 20.4 16.6Q19.8 18.6 17.4 19Q12 17 6.6 19Z", "#a9824c"); g.line("M6.7 19.1Q12 17.1 17.3 19.1", "#6b4a2a", 1.1); g.line("M12.6 12.4l.5 -1.3", "#a9824c", 0.9); }
  if (key === "high") { for (const [x, y, r] of [[7.6, 12.6, 3], [16.4, 12.6, 3], [12, 11.2, 3.9]]) g.oval(x, y, r, r, "#fffaf0"); g.path("M7 13.4H17L17.2 19.2Q12 17.2 6.8 19.2Z", "#fffaf0"); g.line("M9.6 13.2v3M12 12.6v3.2M14.4 13.2v3", "#dccfb8", 0.5); g.path("M6.6 16.8Q12 14.8 17.4 16.8V19.3Q12 17.3 6.6 19.3Z", "#e8b45a"); }
  if (key === "xhigh") { g.path("M7.4 18Q9.4 12 11.4 8.4Q12.8 5.6 16.6 5.4Q14.6 7.4 15 10Q15.6 14 16.6 18Z", "#5a4a9c"); g.path("M12.4 17.6Q13.4 12 13.2 8.6Q13.4 6.4 16.6 5.4Q14.6 7.4 15 10Q15.6 14 16.6 18Z", "#46397f"); g.oval(12, 18.6, 8.2, 1.7, "#46397f"); g.path("M7.2 18.3Q8 16.4 8.2 15.6Q12 17 15.9 15.6L16.8 18.3Q12 19.8 7.2 18.3Z", "#ef8f4d");
    spark(g, 11.4, 12.6, f ? 1.9 : 1.2); spark(g, 13.7, 9.6, f ? 0.7 : 1.2); spark(g, f ? 18.8 : 5.6, f ? 9 : 11, f ? 1.5 : 1.3); }
  if (key === "max") { g.oval(12, 16, 8.5, 6, "url(#glow)"); g.path("M6.4 19.2L5.4 12.6L8.9 15.4L12 11L15.1 15.4L18.6 12.6L17.6 19.2Q12 17.2 6.4 19.2Z", "#ffcf3f"); g.path("M6.4 19.2L6.1 17.2Q12 15.2 17.9 17.2L17.6 19.2Q12 17.2 6.4 19.2Z", "#e0a020"); for (const [x, y] of [[5.4, 12.4], [12, 10.8], [18.6, 12.4]]) g.oval(x, y, 0.9, 0.9, "#fff0a0"); g.oval(12, 17.2, 0.9, 0.8, "#d6452c"); g.oval(8.6, 17.7, 0.6, 0.6, "#3f9fd0"); g.oval(15.4, 17.7, 0.6, 0.6, "#3f9fd0");
    for (const [x, y, r] of f ? [[3.4, 9.6, 1.7], [16.4, 9, 1.2]] : [[20.6, 9.6, 1.7], [8, 9, 1.2]]) spark(g, x, y, r); }
  if (key === "ultra") { for (const [x, h, w, l] of [[8, 9, 5, -0.8], [16, 9, 5, 0.8], [12, 13, 7.4, 0.9]]) flame(g, x, 19, h + (f === (x === 12 ? 1 : 0) ? 1.4 : 0), w, f ? l : -l);
    g.path("M6.4 19.3L6 15.6L8.8 17L12 14.8L15.2 17L18 15.6L17.6 19.3Q12 17.3 6.4 19.3Z", "#4a2c26"); g.oval(12, 17, 0.8, 0.8, "#ffb347"); }
})).save("effort-hats");

// ---------- trainee and signs ----------
const shadow = new Art(16, 6, 6); shadow.oval(8, 3, 7.5, 2.7, "#2a150c", 'opacity=".16"'); shadow.oval(8, 3, 5.4, 1.9, "#2a150c", 'opacity=".2"'); shadow.save("shadow");
// frames: standing, two steps towards you, two steps away
const kids = new Art(50, 15, 8);
[[0], [1], [-1], [1, true], [-1, true]].forEach(([step, back], i) => {
  const kid = new Art(10, 15, 1), up = (d) => n2(13.4 - Math.max(0, d) * 0.9);
  kid.line(`M3.9 11V${up(step)}M6.1 11V${up(-step)}`, "#40384a", 1.3); kid.path("M3 7.4Q5 6.4 7 7.4L7.4 12Q5 12.8 2.6 12Z", "#fff6e3");
  if (back) kid.line("M2.9 9.6Q5 10.3 7.1 9.6M5 9.9l-.6 1.3M5 9.9l.6 1.2", "#2f5d50", 0.45); else kid.path("M3.6 8.6h2.8l.4 3.6q-1.8 .5 -3.6 0Z", "#2f5d50");
  kid.oval(5, 4.4, 3, 2.9, back ? "#4a2c1d" : "#f0c09a"); kid.path(back ? "M1.9 4Q2 1.2 5 1.2T8.1 4Q5 4.8 1.9 4Z" : "M1.9 3.6Q2 1.2 5 1.2T8.1 3.6Q5 2.6 1.9 3.6Z", "#c98a1f");
  if (!back) { kid.oval(3.9, 4.9, 0.35, 0.5, INK); kid.oval(6.1, 4.9, 0.35, 0.5, INK); kid.line("M4.5 6q.5 .4 1 0", "#8f3f2e", 0.3); }
  kids.add(`<svg x="${i * 10}" y="0" width="10" height="15" viewBox="0 0 10 15">${kid.out.join("\n")}</svg>`);
  if (!i) kid.scale = 8, kid.save("trainee");
});
kids.save("trainee-walk");
const sign = (name, draw) => { const g = new Art(9, 11, 10); draw(g); g.save(name); };
sign("commit", (g) => { g.path("M1.6 3h5.8l-.7 6.6q-2.2 .8 -4.4 0Z", WHITE); g.path("M1.8 5h5.4l-.3 2.8H2.1Z", "#d19a64"); g.rect(1, 1.6, 7, 1.7, 0.7, INK); });
const bag = (g) => { g.path("M1.4 2.4Q4.5 1 7.6 2.4L8 9.4Q4.5 10.6 1 9.4Z", "#d19a64"); g.path("M1.4 2.4Q4.5 1 7.6 2.4L7.7 3.8H1.3Z", "#855232"); g.oval(4.5, 6.6, 2.5, 2.4, "#fff6e3"); };
sign("approved", (g) => { bag(g); g.line("M3.3 6.7l.9 1l1.6 -2.1", "#2f8a45", 0.8); });
sign("changes", (g) => { bag(g); g.line("M5.6 6.6H3.5M4.2 5.7L3.3 6.6l.9 .9", "#c23a24", 0.7); });
// the cup on a name tag: ordered, beans in, filling, full, to go
for (let i = 1; i <= 5; i++) sign("cup-" + i, (g) => {
  g.line("M7 4.4q1.9 .2 1.5 1.7t-2 1.5", WHITE, 0.7); g.path("M1 3.4h6.2l-.7 5.4q-2.4 1 -4.8 0Z", "#6b5a50");
  if (i > 1) { const top = [0, 0, 7.4, 6, 4.6, 3.4][i], k = (top - 3.4) * 0.13; g.path(`M${n2(1 + k)} ${top}H${n2(7.2 - k)}L6.5 8.8q-2.4 1 -4.8 0Z`, i === 2 ? "#a8703f" : i === 5 ? "#d9a45f" : "#c08048"); }
  g.path("M1 3.4h6.2l-.7 5.4q-2.4 1 -4.8 0Z", "none", `stroke="${WHITE}" stroke-width=".7" stroke-linejoin="round"`);
  if (i === 5) g.line("M3 2.2q-.6 -.7 0 -1.5M5.2 2.2q-.6 -.7 0 -1.5", WHITE, 0.55);
});
[...signs.out, ...plant.out, ...lounge.out, ...stools.flatMap((g) => g.out)].forEach((x) => room.add(x)); bulbs(room, true); writeFileSync(at("../layouts/coffee-bar.svg"), room.svg());
