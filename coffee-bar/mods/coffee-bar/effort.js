// How hard Claude Code thinks, as the hat a barista wears. Pure, so it can be tested. Drawn by effort-art.js.
export const LEVELS = [
  { key: "low", name: "Low", say: "Quick answers. Good for small, clear jobs.", color: "#9fb7b0" },
  { key: "medium", name: "Medium", say: "Some thought, still quick.", color: "#d9c39a" },
  { key: "high", name: "High", say: "Thinks it through before it acts.", color: "#e8b45a" },
  { key: "xhigh", name: "Extra high", say: "Deeper still, for hard problems. Slower.", color: "#ef8f4d" },
  { key: "max", name: "Max", say: "As much thinking as it can. Slow, and uses the most.", color: "#ffd84d" },
  { key: "ultra", name: "Ultra", say: "Splits big jobs over many agents at once. Uses a lot.", color: "#ff6a3c" },
];
/** The columns of effort-hats.svg: the one for an unknown level first. */
export const COLUMNS = ["none", ...LEVELS.map((l) => l.key)];
/** The hats worn in the café, and how much higher than the head they need the name to be. */
export const HATS = { low: 0, medium: 0, high: 2.5, xhigh: 6.5, max: 1.5, ultra: 6 };
/** How far down a barista's cell the middle of the head is. In the sheet that is at 22. */
export const HEAD = 10.2;
export const levelOf = (key) => LEVELS.find((l) => l.key === key) ?? null;

/** What Claude Code told last: { key, level, ultra, at, ultraAt }, or null. The hook tells the level with each step, the screen right after a change.
 *  Ultra (Claude Code's "ultracode") is a switch beside the level, not a level, and only the screen tells it. */
export function told(act, screen) {
  const [last] = [[act?.effort, act?.effortT ?? 0], [screen?.level, screen?.at ?? 0]].filter(([l]) => l !== "ultra" && levelOf(l)).sort((a, b) => b[1] - a[1]), ultra = screen?.ultra === true;
  return last || ultra ? { key: ultra ? "ultra" : last[0], level: last?.[0] ?? null, ultra, at: last?.[1] ?? 0, ultraAt: screen?.ultraAt ?? 0 } : null;
}
/** Adds what the screen shows now (screen.js) to what it showed before, as it names the level only for a moment. */
export const glimpse = (old, { level, ultra }, now) => ({ ...old, ...(levelOf(level) && { level, at: now }), ...(ultra !== undefined && { ultra, ultraAt: now }) });

export const GRACE = 20000; // for typing it: until then another level may still be the old one
/** What to show: the level just chosen here, or else the one it told. */
export const shownEffort = (seen, pick) => { const key = seen?.key ?? null, mine = levelOf(pick?.key)?.key; return { key: mine ?? key, pending: !!mine && mine !== key }; };

/** The choices not answered yet. Claude Code answers one by telling the same, or after a while (GRACE) another. A session that has ended (`was` knew it, `seen` doesn't) won't. */
export const openPicks = (picks, was, seen, now) => Object.fromEntries(Object.entries(picks).filter(([id, p]) => {
  const s = seen[id]; if (!s) return !was[id];
  return !((s.ultra || p.key === "ultra" ? s.ultraAt : s.at) > p.at && (s.key === p.key || now - p.at > GRACE)); }));

/** What to type for a level. Choosing a level leaves ultra as it is, so that is switched off first. */
export function commands(key, ultra) {
  if (!levelOf(key)) return [];
  return key === "ultra" ? ["/effort ultracode"] : [...(ultra ? ["/effort ultracode off"] : []), `/effort ${key}`];
}
/** Types them, one after the other. Returns what went wrong in plain words, or "". */
export async function choose(terminal, key, ultra, hc) {
  try {
    for (const text of commands(key, ultra)) {
      const r = await hc(["send", terminal, "--", text]);
      if (r.code !== 0) return /"kind":\s*"blocked"/.test(r.stdout + r.stderr) ? "It's asking something now. Answer that first." : "Couldn't send that. Type /effort in the terminal instead.";
    }
    return "";
  } catch { return "No word back. Check the terminal before trying again."; }
}
