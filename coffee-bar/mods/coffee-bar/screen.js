// Reads the question an agent has on its screen, and its effort. Pure: main.js does the asking.
const RULE = /^\s*[─━═]{20,}\s*$/, THIN = /^\s*[─━═╌┄-]{12,}\s*$/;
const NAMED = /^\s*─{2,} (\S.*?) ─+\s*$/; // the top of an input box that bears a word
const OPTION = /^[\s│]*([❯›▶>]\s*)?(\d{1,2})[.)]\s+(\S.*?)[\s│]*$/;

/** `lines` is what to show: the question without its choices, or the last of the screen.
 *  { lines, question, about, options: [{ key, label, more }], id }. `options` is empty unless the screen ends in a numbered
 *  choice with a cursor on it, so a numbered list in an answer is never taken for one. `id` is all of the question's
 *  text: equal ids, same question. */
export function parse(text) {
  const all = String(text ?? "").replace(/\s+$/, "").split("\n").map((l) => l.replace(/\s+$/, "")).slice(-80);
  let first = -1, found = [], cursor = false;
  for (let i = all.length - 1; i >= 0; i--) if (all[i].match(OPTION)?.[2] === "1") { first = i; break; }
  if (first >= 0) for (let i = first; i < all.length; i++) {
    const m = all[i].match(OPTION);
    if (m && +m[2] === found.length + 1) { found.push({ key: m[2], label: m[3], more: "", at: i, open: true }); cursor ||= !!m[1]; }
    else if (!all[i].trim()) found.at(-1).open = false;
    else if (found.at(-1).open) found.at(-1).more = `${found.at(-1).more} ${all[i].trim()}`.trim(); // the rest of a long choice, or a word about it
  }
  const asked = found.length > 1 && found.length < 10 && cursor && all.length - found.at(-1).at < 9;
  let top = asked ? first : all.length;
  if (asked) while (top > 0 && !RULE.test(all[top - 1])) top--;
  const above = asked ? all.slice(top, first).filter((l) => l.trim() && !THIN.test(l)).map((l) => l.trim()) : [];
  const several = found.some((o) => /^(\[.?\]|[☐☑◻◼])/.test(o.label)); // tick boxes need more than one key
  const question = above.at(-1) ?? "";
  return {
    lines: asked ? tidy(all.slice(top, several ? undefined : first)).slice(-60) : tidy(all.slice(0, box(all))).slice(-24), question,
    about: /proceed\?$/i.test(question) && above.length > 2 ? above[1] : question,
    options: asked && !several ? found.filter((o) => !/^type something/i.test(o.label)).map(({ key, label, more }) => ({ key, label, more })) : [],
    id: asked ? all.slice(top).join("\n").replace(/[❯›▶]/g, " ").replace(/\s+/g, " ").trim() : "",
  };
}

/** Where the agent's own input box starts, so its last words show and not an empty prompt. */
function box(all) {
  const rules = all.flatMap((l, i) => (RULE.test(l) || NAMED.test(l) ? [i] : [])).slice(-2);
  return rules.length === 2 && rules[1] - rules[0] < 12 && /^\s*[❯›>]/.test(all[rules[0] + 1]) ? rules[0] : all.length;
}

/** What Claude Code's prompt tells of the effort: { level, ultra }, each undefined when it doesn't say. While Ultra is on, "ultracode" stands on the box's top
 *  edge, or the session's name if you gave it one. The line under the box names the level for some seconds after a change: `◈ max · ultracode · /effort`. */
export function effortOn(text) {
  const all = String(text ?? "").replace(/\s+$/, "").split("\n"), at = box(all);
  if (at === all.length) return {};
  const word = all[at].match(NAMED)?.[1], under = all.slice(at + 1).join("\n"), hint = under.match(/(\w+)( · ultracode)? · \/effort\s*$/m);
  return { level: hint?.[1] ?? under.match(/Set effort level to (\w+)/)?.[1], ultra: word === "ultracode" || !!hint?.[2] || (word && !hint ? undefined : false) };
}

/** For showing: rules made short, blank lines never doubled. */
function tidy(lines) {
  const out = [];
  for (const l of lines) { const x = THIN.test(l) ? "─".repeat(24) : l; if (x || (out.length && out.at(-1))) out.push(x); }
  while (out.length && !out.at(-1)) out.pop();
  return out;
}

/** Who to go to next: a question before a finished turn, and the longest wait first. */
export function waiting(agents) {
  const rank = { blocked: 0, done: 1 };
  return agents.filter((a) => a.status in rank).sort((a, b) => rank[a.status] - rank[b.status] || (a.since ?? 0) - (b.since ?? 0));
}
