// What to ask git for, and how to rank what it says. Pure: main.js does the asking.
export const MODES = [["files", "Files"], ["text", "Text"], ["recent", "Recent"]];
export const MAX = 500;

/** "main.js:42" is a file and a line. */
export function lineOf(text) { const m = text.trim().match(/^(.*?):(\d+)(?::\d+)?$/); return m ? { words: m[1], line: +m[2] } : { words: text.trim(), line: null }; }

const starts = (s, i) => i === 0 || /[^A-Za-z0-9]/.test(s[i - 1]) || (/[A-Z]/.test(s[i]) && !/[A-Z]/.test(s[i - 1])) || (/\d/.test(s[i]) && !/\d/.test(s[i - 1]));
/** How well a word fits a name: as it is, or its letters in order ("cbw" and "coBaWo" find coffee-bar-work). Null when it doesn't. */
export function fit(word, name, picky = false) {
  const w = word.toLowerCase(), low = name.toLowerCase();
  let at = low.indexOf(w);
  for (let i = at; i >= 0; i = low.indexOf(w, i + 1)) if (starts(name, i)) { at = i; break; }
  if (at >= 0) return 1000 + (starts(name, at) ? 300 : 0) + (at === 0 ? 200 : 0) + (low === w ? 500 : 0) - Math.min(200, name.length - w.length);
  const walk = (strict) => {
    let i = -1, score = 0;
    for (const c of w) {
      if (low[i + 1] === c) { i++; score += 12; continue; }
      let j = low.indexOf(c, i + 1);
      while (strict && j >= 0 && !starts(name, j)) j = low.indexOf(c, j + 1);
      if (j < 0) return null;
      score += starts(name, j) ? 15 : -2 * Math.min(10, j - i); i = j;
    }
    return score - Math.min(60, name.length / 2);
  };
  const best = walk(true) ?? (picky ? null : walk(false));
  return best === null || best < w.length * 4 ? null : best;
}
/** The files that fit every word, best first. A word with a slash is looked for in the whole path. */
export function files(query, paths, lately = []) {
  const words = lineOf(query).words.split(/\s+/).filter(Boolean), late = new Map(lately.map((p, i) => [p, 60 - Math.min(50, i)])), out = [];
  if (!words.length) return [];
  for (const path of paths) {
    const name = path.slice(path.lastIndexOf("/") + 1); let sum = late.get(path) ?? 0, ok = true;
    for (const w of words) { const s = (w.includes("/") ? null : fit(w, name)) ?? (path.toLowerCase().includes(w.toLowerCase()) ? 400 - Math.min(200, path.length) : null) ?? (fit(w, path, true) === null ? null : 100 - Math.min(90, path.length / 2)); if (s === null) { ok = false; break; } sum += s; }
    if (ok) out.push({ path, sum });
  }
  return out.sort((a, b) => b.sum - a.sum || a.path.length - b.path.length || a.path.localeCompare(b.path)).slice(0, MAX).map(({ path }) => ({ path }));
}
/** "*.js, !test" as what git calls pathspecs. */
export const masks = (text) => { const all = text.split(/[,\s]+/).filter((x) => x.replace("!", "")); const yes = all.filter((x) => x[0] !== "!"), no = all.filter((x) => x[0] === "!").map((x) => x.slice(1));
  const spec = (x) => (/[*?.]/.test(x) ? x : `*${x}*`); return [...yes.map(spec), ...no.map((x) => `:(exclude)${spec(x)}`)]; };

/** Arguments for `git grep`. With `only`, one file. */
export function grepArgs(query, { exact, word, regex, mask = "", only } = {}, engine = "-P") {
  const where = only ? [`:(literal)${only}`] : masks(mask);
  return ["grep", "-n", "-I", "-z", "--no-color", "--untracked", ...(exact ? [] : ["-i"]), ...(word ? ["-w"] : []), regex ? engine : "-F", "-e", query, "--", ...where];
}
/** The same for a folder without git. */
export function plainArgs(query, { exact, word, regex, mask = "" } = {}) {
  const m = masks(mask), out = m.filter((x) => x.startsWith(":")).map((x) => `--exclude=${x.slice(10)}`), yes = m.filter((x) => !x.startsWith(":")).map((x) => `--include=${x}`);
  return ["-rnI", "--null", "--exclude-dir=.git", "--exclude-dir=node_modules", ...yes, ...out, ...(exact ? [] : ["-i"]), ...(word ? ["-w"] : []), regex ? "-E" : "-F", "-e", query, "."];
}
/** What the query looks like in a line, to mark it there. */
export function marker(query, { exact, word, regex } = {}) {
  const s = regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try { return new RegExp(word ? `(?<!\\w)(?:${s})(?!\\w)` : s, exact ? "" : "i"); } catch { return null; }
}
const place = (text, mark) => { const m = mark?.exec(text); return m ? { col: m.index, len: m[0].length } : { col: 0, len: 0 }; };
/** Lines of grep, "path NUL number : or NUL text". The last one is dropped when the answer was cut short. */
export function hits(out, mark, cut = false) {
  const all = out.split("\n"); all.pop(); if (cut) all.pop();
  const list = [];
  for (const l of all) { const m = l.match(/^([^\0]+)\0(\d+)[\0:]([^]*)$/); if (m) { const text = m[3].replace(/\r$/, ""); list.push({ path: m[1].replace(/^\.\//, ""), line: +m[2], text, ...place(text, mark) }); } }
  return list;
}

/** Files opened here lately, then those with changes. */
export const recents = (opened, changed, paths, words) => { const there = new Set(paths), w = words.trim(), list = [...opened.map((path) => ({ path })), ...changed.filter((p) => !opened.includes(p)).map((path) => ({ path, note: "changed" }))].filter((x) => there.has(x.path));
  return w ? files(w, list.map((x) => x.path)).map((x) => list.find((y) => y.path === x.path)) : list; };

const flat = (s) => s.replace(/\t/g, "  ");
/** A line in three parts around the match, short enough to show it. */
export function parts(text, col = 0, len = 0, room = 60) {
  const lead = text.length - text.trimStart().length, from = col > room ? col - Math.floor(room / 2) : Math.min(lead, col);
  return [(from > lead ? "…" : "") + flat(text.slice(from, col)), flat(text.slice(col, col + Math.min(len, 300))), flat(text.slice(col + len, col + len + 300))];
}
/** The lines around one, for the preview. */
export function around(text, line, count = 13) {
  const all = text.replace(/\n$/, "").split("\n"), from = Math.max(0, Math.min(line - 1 - Math.floor(count / 2), all.length - count));
  return all.slice(from, from + count).map((l, i) => ({ n: from + i + 1, text: l.replace(/\r$/, "") }));
}
