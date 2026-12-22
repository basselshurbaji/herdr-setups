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

/** What the hook last wrote, in our words: { key, level, ultra, at }, or null. Ultra (Claude Code's "ultracode") is a switch beside the level, not a level. */
export function told(act) {
  if (!act || !levelOf(act.effort) || act.effort === "ultra") return null;
  return { key: act.ultra === true ? "ultra" : act.effort, level: act.effort, ultra: act.ultra === true, at: act.effortT ?? 0 };
}

export const GRACE = 20000; // a tool under way when the level was chosen still tells the old one
/** What to show: the level Claude Code told, or the one just chosen here while it hasn't said anything newer. */
export function shownEffort(seen, pick, now) {
  const key = seen?.key ?? null;
  if (!pick || !levelOf(pick.key) || pick.key === key) return { key, pending: false };
  if (seen && seen.at > pick.at && now - pick.at > GRACE) return { key, pending: false }; // it went another way
  return { key: pick.key, pending: true };
}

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
