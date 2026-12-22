// Reads what git says about a folder, and lays files out as a tree. Pure: main.js does the asking.
export const EMPTY = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"; // git's empty tree: what a repo without commits is compared to
export const LINES = 5000;

/** `git diff --numstat -z`: { path: { add, del, binary } }. */
export function numstat(text) {
  const out = {};
  for (const entry of String(text).split("\0")) { const [a, d, ...rest] = entry.split("\t"); if (rest.length) out[rest.join("\t")] = { add: +a || 0, del: +d || 0, binary: a === "-" }; }
  return out;
}
/** Changed files, from `git diff --name-status -z --no-renames`, numstat() and `git status --porcelain=v1 -z --no-renames`. */
export function changed(names, stats, status) {
  const out = new Map(), f = String(names).split("\0");
  for (let i = 0; i + 1 < f.length; i += 2) out.set(f[i + 1], { path: f[i + 1], mark: f[i][0] === "T" ? "M" : f[i][0], add: 0, del: 0, ...stats[f[i + 1]] });
  for (const e of String(status).split("\0")) {
    const xy = e.slice(0, 2), path = e.slice(3);
    if (xy === "??") out.set(path, { path, mark: "A", fresh: true, add: 0, del: 0 });
    else if (out.has(path) && (xy.includes("U") || xy === "AA" || xy === "DD")) out.get(path).mark = "U";
  }
  return [...out.values()].sort((a, b) => a.path.localeCompare(b.path));
}
/** Rows for the list of changes: a folder line, then its files. */
export function grouped(files) {
  const by = new Map();
  for (const f of files) { const at = f.path.lastIndexOf("/"), dir = at < 0 ? "" : f.path.slice(0, at); by.set(dir, [...(by.get(dir) ?? []), { ...f, name: f.path.slice(at + 1) }]); }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).flatMap(([dir, list]) => [...(dir ? [{ dir }] : []), ...list]);
}

const untab = (s) => s.replace(/[^\t]*\t/g, (x) => x.slice(0, -1).padEnd(x.length - 1 - ((x.length - 1) % 4) + 4)); // a tab draws as nothing
/** Each line of a diff as { kind, old, now, text }, with its number on both sides. */
export function diffRows(text) {
  const all = String(text).replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  let old = 0, now = 0;
  return first < 0 ? [] : all.slice(first, first + LINES).filter((l) => l[0] !== "\\").map((line) => {
    const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/);
    if (m) { old = +m[1]; now = +m[2]; return { kind: "@", text: m[3] || `Line ${m[2]}` }; }
    const kind = line[0] === "+" || line[0] === "-" ? line[0] : " ", body = untab(line.slice(1)).slice(0, 2000) || " ";
    return { kind, old: kind === "+" ? null : old++, now: kind === "-" ? null : now++, text: body };
  });
}
/** A new file as a diff. */
export const freshRows = (text) => String(text).replace(/\n$/, "").split("\n").slice(0, LINES).map((l, i) => ({ kind: "+", old: null, now: i + 1, text: untab(l).slice(0, 2000) || " " }));

/** The rows of a tree of paths: folders first; only what is under open folders. With words, every file that has them all, in full. */
export function tree(paths, open, words = "") {
  const want = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (want.length) return paths.filter((p) => want.every((w) => p.toLowerCase().includes(w))).slice(0, 500).map((path) => ({ path, name: path, depth: 0 }));
  const root = { dirs: new Map(), files: [] };
  for (const path of paths) { const parts = path.split("/"), name = parts.pop(); let at = root; for (const p of parts) { if (!at.dirs.has(p)) at.dirs.set(p, { dirs: new Map(), files: [] }); at = at.dirs.get(p); } at.files.push({ path, name }); }
  const out = [], by = (a, b) => a.localeCompare(b);
  const walk = (node, prefix, depth) => {
    for (const name of [...node.dirs.keys()].sort(by)) { const path = prefix + name; out.push({ path, name, depth, dir: true, open: open.has(path) }); if (open.has(path)) walk(node.dirs.get(name), path + "/", depth + 1); }
    for (const f of node.files.sort((a, b) => by(a.name, b.name))) out.push({ ...f, depth });
  };
  walk(root, "", 0);
  return out;
}
/** The folders above a path, so it can be shown in the tree. */
export const above = (path) => path.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"));

/** What the terminal's tab is called: its agent ("Claude"), or "Terminal" for a shell. */
export const called = (program) => (program?.agent && program.name ? program.name.replace(/ Code$/, "") : "Terminal");

/** Markdown to show: the settings some files begin with (front matter) as a block of code, not as a heading. */
export const prose = (text) => text.replace(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?=\r?\n|$)/, (_all, head) => "```yaml\n" + head + "\n```\n");
/** The file a link in another file goes to, from the top of the folder, or null: a web address, a place in the same file, or outside. */
export function linked(from, url) {
  let to = String(url).replace(/[?#].*$/, ""); try { to = decodeURIComponent(to); } catch {}
  if (!to || /^[a-z][a-z\d+.-]*:|^\/\//i.test(to)) return null;
  const out = to.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const p of to.split("/")) { if (p === "..") { if (!out.length) return null; out.pop(); } else if (p && p !== ".") out.push(p); }
  return out.join("/") || null;
}
