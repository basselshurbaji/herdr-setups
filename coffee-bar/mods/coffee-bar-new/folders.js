// Paths, and which folders to offer. Pure: main.js does the asking.
const trim = (p) => (p.length > 1 ? p.replace(/\/+$/, "") || "/" : p);
export const parent = (p) => p.slice(0, p.lastIndexOf("/")) || "/";
export const base = (p) => p.slice(p.lastIndexOf("/") + 1) || p;
export const isPath = (text) => /^[~/]/.test(text);
/** What was typed as a full path, or null when it isn't one (or the home folder isn't known yet). */
export function expand(text, home) {
  const s = text.trim();
  if (s.startsWith("/")) return trim(s);
  if (s === "~" || s.startsWith("~/")) return home ? trim(home + s.slice(1)) : null;
  return null;
}
export const tilde = (path, home) => (home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path);
/** The folder whose subfolders complete what was typed. */
export function lookIn(text, home) {
  const s = text.trim();
  if (!isPath(s)) return null;
  if (s === "~") return home;
  return expand(s.slice(0, s.lastIndexOf("/") + 1) || "/", home);
}
/** Where to look for a folder's neighbours: beside it, but in your home folder rather than beside that. */
export const around = (path, home) => (path === home ? path : parent(path));
/** Folders to offer: recent ones first, then their neighbours; or the subfolders of the path being typed. */
export function offer(text, recent, dirs, home, max = 40) {
  const s = text.trim(), q = s.toLowerCase(), join = (d, n) => (d === "/" ? "/" + n : `${d}/${n}`);
  if (isPath(s)) {
    const dir = lookIn(s, home), start = s === "~" ? "" : q.slice(q.lastIndexOf("/") + 1);
    return (dirs[dir] ?? []).filter((n) => n.toLowerCase().startsWith(start) && (start.startsWith(".") || !n.startsWith("."))).slice(0, max).map((n) => join(dir, n));
  }
  const near = q ? [...new Set(recent.map((p) => around(p, home)))].flatMap((d) => (dirs[d] ?? []).filter((n) => !n.startsWith(".")).map((n) => join(d, n))) : [];
  const all = [...new Set([...recent, ...near])].filter((p) => base(p).toLowerCase().includes(q));
  return (q ? all.sort((a, b) => base(b).toLowerCase().startsWith(q) - base(a).toLowerCase().startsWith(q)) : all).slice(0, max);
}
