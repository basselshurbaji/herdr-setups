// What a barista does on a break. One each, drawn by lot when they start. To add one: a line here, its picture in tools/art.mjs.
/** `say` follows a name, `ms` is how long its two pictures take together. */
export const HOBBIES = [
  { key: "guitar", say: "playing guitar", ms: 900 },
  { key: "console", say: "playing games", ms: 500 },
  { key: "scroll", say: "doomscrolling", ms: 1500 },
  { key: "book", say: "reading a novel", ms: 5200 },
  { key: "knit", say: "knitting", ms: 900 },
  { key: "music", say: "listening to music", ms: 1100 },
  { key: "sketch", say: "sketching", ms: 1300 },
  { key: "yoyo", say: "playing with a yo-yo", ms: 1000 },
];
export const hobbyOf = (key) => HOBBIES.find((h) => h.key === key) ?? null;

/** One of the hobbies fewest here have. */
export function pick(taken, random = Math.random) {
  const count = (h) => taken.filter((k) => k === h.key).length, least = Math.min(...HOBBIES.map(count));
  const free = HOBBIES.filter((h) => count(h) === least);
  return free[Math.min(free.length - 1, Math.floor(random() * free.length))].key;
}
