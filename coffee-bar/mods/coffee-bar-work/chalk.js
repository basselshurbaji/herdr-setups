// The Chalkboard's words and order. Pure: board.js draws it.
const URGENT = { blocked: 0, done: 1, working: 2, idle: 3 };
/** Everyone on the board, who needs you first: [{ id, line, ...what the café shares }]. `line` is the newest one they wrote, { say, t }. */
export const crowd = (all) => Object.entries(all ?? {}).map(([id, a]) => ({ id, ...a, says: a.says ?? [], prs: a.prs ?? [], crew: a.crew ?? [], track: a.track ?? [], now: a.now ?? { say: "", color: "#77707c" }, line: a.says?.at(-1) ?? null }))
  .sort((a, b) => (URGENT[a.status] ?? 3) - (URGENT[b.status] ?? 3) || a.name.localeCompare(b.name));
/** The last part of a folder's path. */
export const last = (path) => String(path ?? "").replace(/\/+$/, "").split("/").pop() || String(path ?? "");
export const since = (ms) => { const m = Math.floor(Math.max(0, ms) / 6e4); return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 2880 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`; };
export const says = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const SCRIPT = ".claude/hooks/coffee-bar-board.py"; // in your home folder
/** What an agent is asked. It names the command, as the session may be from before the board. */
export const ASK = `Write one line on the Chalkboard about what you're working on now, in a few plain words, then go on: python3 ~/${SCRIPT} say "..."`;
