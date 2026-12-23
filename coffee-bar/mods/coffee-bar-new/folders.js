// Paths, and which folders to offer. Pure: main.js does the asking.
const DRIVE = /^[a-z]:$/i, top = (p) => (DRIVE.test(p) ? p + "/" : p || "/"); // C: alone is something else than C:/
const trim = (p) => top(p.replace(/\/+$/, ""));
export const parent = (p) => top(p.slice(0, p.lastIndexOf("/")));
export const base = (p) => p.slice(p.lastIndexOf("/") + 1) || p;
export const isPath = (text) => /^([~/]|[a-z]:([\\/]|$))/i.test(text);
const typed = (text) => { const s = text.trim(); return /^([a-z]:|~\\)/i.test(s) ? s.replaceAll("\\", "/") : s; }; // C:\code
/** What was typed as a full path, or null when it isn't one (or the home folder isn't known yet). */
export function expand(text, home) {
  const s = typed(text);
  if (/^(\/|[a-z]:)/i.test(s)) return trim(s);
  if (s === "~" || s.startsWith("~/")) return home ? trim(home + s.slice(1)) : null;
  return null;
}
export const tilde = (path, home) => (home && (path === home || path.startsWith(home + "/")) ? "~" + path.slice(home.length) : path);
/** The folder whose subfolders complete what was typed. */
export function lookIn(text, home) {
  const s = typed(text);
  if (!isPath(s)) return null;
  if (s === "~") return home;
  return expand(s.slice(0, s.lastIndexOf("/") + 1) || "/", home);
}
/** Where to look for a folder's neighbours: beside it, but in your home folder rather than beside that. */
export const around = (path, home) => (path === home ? path : parent(path));
/** Folders to offer: recent ones first, then their neighbours; or the subfolders of the path being typed. */
export function offer(text, recent, dirs, home, max = 40) {
  const s = typed(text), q = s.toLowerCase(), join = (d, n) => (d.endsWith("/") ? d + n : `${d}/${n}`);
  if (isPath(s)) {
    const dir = lookIn(s, home), start = s === "~" ? "" : q.slice(q.lastIndexOf("/") + 1);
    return (dirs[dir] ?? []).filter((n) => n.toLowerCase().startsWith(start) && (start.startsWith(".") || !n.startsWith("."))).slice(0, max).map((n) => join(dir, n));
  }
  const near = q ? [...new Set(recent.map((p) => around(p, home)))].flatMap((d) => (dirs[d] ?? []).filter((n) => !n.startsWith(".")).map((n) => join(d, n))) : [];
  const all = [...new Set([...recent, ...near])].filter((p) => base(p).toLowerCase().includes(q));
  return (q ? all.sort((a, b) => base(b).toLowerCase().startsWith(q) - base(a).toLowerCase().startsWith(q)) : all).slice(0, max);
}
