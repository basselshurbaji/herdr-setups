// How hard Claude Code thinks: a level, shown as the hat a barista wears, and Ultra, a switch beside it that sets the hat on fire. Pure, so it can be tested. Drawn by effort-art.js.
export const LEVELS = [
  { key: "low", name: "Low", say: "Quick answers. Good for small, clear jobs.", color: "#9fb7b0" },
  { key: "medium", name: "Medium", say: "Some thought, still quick.", color: "#d9c39a" },
  { key: "high", name: "High", say: "Thinks it through before it acts.", color: "#e8b45a" },
  { key: "xhigh", name: "Extra high", say: "Deeper still, for hard problems. Slower.", color: "#ef8f4d" },
  { key: "max", name: "Max", say: "As much thinking as it can. Slow, and uses the most.", color: "#ffd84d" },
];
/** Claude Code's "ultracode". It stays as it is when the level changes, and the other way round. */
export const ULTRA = { name: "Ultra", say: "Splits big jobs over many agents at once. Uses a lot.", color: "#ff6a3c" };
export const levelOf = (key) => LEVELS.find((l) => l.key === key) ?? null;
/** An effort in a word or two. */
export const wordFor = ({ level, ultra }) => [levelOf(level)?.name, ultra && ULTRA.name].filter(Boolean).join(" + ");

/** The columns of effort-hats.svg, two frames each: the one for an unknown level first. After them the same again, on fire. */
export const COLUMNS = ["none", ...LEVELS.map((l) => l.key)];
export const columnOf = ({ level, ultra }) => Math.max(0, COLUMNS.indexOf(level)) + (ultra ? COLUMNS.length : 0);
/** How much higher than the head the hats need the name to be: as they are, and on fire. */
export const HATS = { none: [0, 6], low: [0, 6.3], medium: [0, 6.2], high: [2.5, 7.6], xhigh: [6.5, 7.7], max: [1.5, 6] };
export const lift = ({ level, ultra }) => (HATS[level] ?? HATS.none)[ultra ? 1 : 0];
/** How far down a barista's cell the middle of the head is. In the sheet that is at 22. */
export const HEAD = 10.2;

/** What Claude Code told last: { level, levelAt, ultra, ultraAt }, or null. The hook tells the level with each step, the screen right after a change. Only the screen tells Ultra. */
export function told(act, screen) {
  const [last] = [[act?.effort, act?.effortT ?? 0], [screen?.level, screen?.levelAt ?? 0]].filter(([l]) => levelOf(l)).sort((a, b) => b[1] - a[1]);
  return last || screen?.ultra ? { level: last?.[0] ?? null, levelAt: last?.[1] ?? 0, ultra: screen?.ultra ?? false, ultraAt: screen?.ultraAt ?? 0 } : null;
}
/** Adds what the screen shows now (screen.js) to what it showed before, as it names the level only for a moment. */
export const glimpse = (old, { level, ultra }, now) => ({ ...old, ...(levelOf(level) && { level, levelAt: now }), ...(ultra !== undefined && { ultra, ultraAt: now }) });

/** What to show: what was just chosen here, or else what it told. A pick is { level: { value, at }, ultra: { value, at } }, either of which may be missing. */
export function shownEffort(seen, pick) {
  const was = { level: seen?.level ?? null, ultra: seen?.ultra ?? false }, now = { level: levelOf(pick?.level?.value)?.key ?? was.level, ultra: pick?.ultra?.value ?? was.ultra };
  return { ...now, pending: now.level !== was.level || now.ultra !== was.ultra };
}

export const GRACE = 20000; // for typing it: until then something else may still be how it was before
/** The picks not answered yet. Claude Code answers one by telling the same, or after a while (GRACE) something else. A session that has ended (`was` knew it, `seen` doesn't) won't. */
export const openPicks = (picks, was, seen, now) => Object.fromEntries(Object.entries(picks).flatMap(([id, pick]) => {
  const s = seen[id]; if (!s) return was[id] ? [] : [[id, pick]];
  const open = ["level", "ultra"].filter((k) => pick[k] && !(s[k + "At"] > pick[k].at && (s[k] === pick[k].value || now - pick[k].at > GRACE)));
  return open.length ? [[id, Object.fromEntries(open.map((k) => [k, pick[k]]))]] : [];
}));

/** What to type for a { level, ultra }, either of which may be missing. */
export const commands = ({ level, ultra }) => [...(typeof ultra === "boolean" ? [`/effort ultracode${ultra ? "" : " off"}`] : []), ...(levelOf(level) ? [`/effort ${level}`] : [])];
/** Types it, one command after the other. Returns what went wrong in plain words, or "". */
export async function choose(terminal, change, hc) {
  try {
    for (const text of commands(change)) {
      const r = await hc(["send", terminal, "--", text]);
      if (r.code !== 0) return /"kind":\s*"blocked"/.test(r.stdout + r.stderr) ? "It's asking something now. Answer that first." : "Couldn't send that. Type /effort in the terminal instead.";
    }
    return "";
  } catch { return "No word back. Check the terminal before trying again."; }
}
