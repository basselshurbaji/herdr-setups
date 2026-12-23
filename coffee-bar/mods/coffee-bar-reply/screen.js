// Reads the question an agent has on its screen, and its effort. Pure: main.js does the asking.
const RULE = /^\s*[─━═]{20,}\s*$/, THIN = /^\s*[─━═╌┄-]{12,}\s*$/;
const NAMED = /^\s*─{2,} (\S.*?) ─+\s*$/; // the top of an input box that bears a word
const OPTION = /^[\s│]*([❯›▶>]\s*)?(\d{1,2})[.)]\s+(\S.*?)[\s│]*$/;

const TOP = /^[─━═▔]{20,}\s*$/; // the edge above a question. A plan has a second, indented one between the plan and its choices
const TICK = /^\[(.?)\]\s*|^([☐☑◻◼])\s*/, GO = /^\s*([❯›▶>])?\s*(Submit|Next)$/; // a tick box, and the row that sends them
const EMPTY = /^(type something|tell claude what to change)/i; // the choice you write yourself, before anything is written

/** `lines` is what to show: the question without its choices, or the last of the screen.
 *  { lines, question, about, options: [{ key, label, more }], id }. `options` is empty unless the screen ends in a numbered
 *  choice with a cursor on it, so a numbered list in an answer is never taken for one. `id` is all of the question's
 *  text: equal ids, same question, whatever is ticked, typed or pointed at.
 *  `oneKey`: pressing one option's key answers all of it, which it doesn't while the cursor is where you write. Or there are `ticks` [{ key, label, more, on }] sent by the row `go`, or `tabs`
 *  [{ name, done }], several questions in a row. `typed` { key, text } is the choice you write yourself. `cursor` is the key it points at, or "go". */
export function parse(text) {
  const all = String(text ?? "").replace(/\s+$/, "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l, i, a) => l || a[i - 1]).slice(-200);
  let first = -1, found = [], cursor = "", go = "", end = 0, width = Infinity;
  for (let i = all.length - 1; i >= 0; i--) if (all[i].match(OPTION)?.[2] === "1") { first = i; break; }
  let top = Math.max(first, 0); while (top > 0 && !TOP.test(all[top - 1])) top--;
  if (first >= 0 && !top) { top = first; while (top > 0 && !RULE.test(all[top - 1])) top--; }
  if (top) width = all[top - 1].trim().length;
  if (first >= 0) for (let i = first; i < all.length; i++) {
    const m = all[i].match(OPTION), g = found.length && TICK.test(found[0].label) && all[i].match(GO), last = found.at(-1), said = all[i].trim();
    if (m && +m[2] === found.length + 1) { found.push({ key: m[2], label: m[3], more: "", open: true }); if (m[1]) cursor = m[2]; end = i; }
    else if (g) { go = g[2]; if (g[1]) cursor = "go"; end = i; last.open = false; }
    else if (!said) last.open = false;
    else if (last.open) { // the rest of a long choice, or a word about it: it's the rest if its first word had no room on the line above
      if (!last.more && all[i - 1].length + 1 + said.split(" ")[0].length > width - 2) last.label += " " + said; else last.more = `${last.more} ${said}`.trim();
    }
  }
  const asked = found.length > 1 && found.length < 10 && !!cursor && all.length - end < 9;
  if (!asked) return { lines: tidy(all.slice(0, box(all))).slice(-24), question: "", about: "", options: [], id: "", oneKey: false, ticks: [], tabs: [], typed: null, go: "", cursor: "" };
  const above = all.slice(top, first).filter((l) => l.trim() && !THIN.test(l)).reduce((out, l, i, a) => { // a long line goes on behind a bar
    const x = l.trim(), bar = /^│ /.test(x); if (bar && /^\s*│ /.test(a[i - 1] ?? "")) out[out.length - 1] += " " + x.slice(2).trim(); else out.push(bar ? x.slice(2).trim() : x); return out; }, []);
  const head = above[0]?.match(/^Ask(?: · |\s{2,})(.*)$/), tabs = head && !/^Ask · /.test(above[0]) ? head[1].split(/\s{2,}/).filter((x) => x !== "Submit").map((x) => ({ name: x.replace(/\s*✔$/, ""), done: /✔$/.test(x) })) : [];
  const sending = tabs.length > 0 && /^Submit answers/.test(found[0].label), several = found.some((o) => TICK.test(o.label));
  const rows = found.map(({ key, label, more }) => { const t = label.match(TICK); return { key, label: t ? label.slice(t[0].length) : label, more, on: !!t && (t[1] !== undefined ? !!t[1].trim() : /[☑◼]/.test(t[2])) }; });
  // Every choice of Claude's own questions has a word about it, but the one you write has none.
  const own = rows.at(-1), writes = EMPTY.test(own.label) || /with this feedback$/.test(own.more) || (!!head && !sending && !own.more && rows.slice(0, -1).every((o) => o.more));
  const typed = writes ? { key: own.key, text: EMPTY.test(own.label) ? "" : own.label, on: own.on } : null, picks = typed ? rows.slice(0, -1) : rows;
  const question = sending ? "Send these answers?" : head ? above.slice(1).join(" ") : above.at(-1) ?? "", plan = /^Ready to code\?$/.test(above[0] ?? "");
  return {
    lines: tidy(all.slice(top, first)).slice(-200), question,
    about: plan ? "Approve its plan?" : /proceed\?$/i.test(question) && above.length > 2 ? above[1] : question,
    options: several ? [] : picks.map(({ key, label, more }) => ({ key, label, more })), ticks: several ? picks : [], typed, tabs, go, cursor, oneKey: !several && !tabs.length && picks.length > 0 && cursor !== typed?.key,
    id: [...all.slice(top, first).map((l) => (head ? l.replace(/ ✔/g, "") : l)), ...picks.map((o) => `${o.key} ${o.label} ${o.more}`)].join("\n").replace(/\s+/g, " ").trim(),
  };
}

/** The next thing to do in a question that takes more than one key: { keys: [..] } or { paste }, with `last` when that sends it, or null when it isn't
 *  as expected and you should look yourself. Do one, read the screen again, ask again. `want` is { pick: key }, or { ticks: [keys], text, pasted }.
 *  Numbers tick only while the cursor is on a tick box: on the row you write in, they'd be written. */
export function step(p, want) {
  const text = want.text ?? "", at = p.cursor, mine = p.typed;
  if (want.pick) return !p.options.some((o) => o.key === want.pick) ? null : at === mine?.key ? { keys: ["up"] } : { keys: [want.pick], last: true };
  if (text && !mine) return null;
  if (!want.pasted && mine && (mine.text || mine.on)) return null; // someone is writing there
  if (!p.ticks.length) return !text || want.pasted ? null : at === mine.key ? { paste: text, last: true } : { keys: [mine.key] };
  if (!p.go || !at || (!text && !want.ticks.length)) return null;
  const wrong = p.ticks.find((o) => o.on !== want.ticks.includes(o.key));
  if (wrong) return { keys: [p.ticks.some((o) => o.key === at) ? wrong.key : "up"] };
  if (text && !want.pasted) return at === mine.key ? { paste: text } : { keys: [at === "go" ? "up" : "down"] };
  if (text && !mine.on) return null; // it didn't arrive
  return at === "go" ? { keys: ["enter"], last: true } : { keys: ["down"] };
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
