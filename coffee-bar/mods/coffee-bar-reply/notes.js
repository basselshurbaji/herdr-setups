// The envelopes that go from one barista to another when a session messages another one. Pure: main.js draws them.
export const FLY = 1500, REST = 7000; // ms in the air; ms it stays with whoever got it
const LATE = 15e3, APART = 350;       // ms after which a message is no news; ms between two that go at once
/** { seen, out }: `out` has the envelopes under way, { key, from, to, at, phase }, the same objects until they're gone. `list` is everyone here: { id, session, notes: [{ to: a session, t }] }. */
export function carry(cur, list, now) {
  const here = new Map(list.map((a) => [a.id, a])), seen = {}, out = (cur?.out ?? []).filter((l) => here.has(l.from) && here.has(l.to) && now < l.at + FLY + REST);
  let n = 0;
  for (const { id, notes = [] } of list) {
    const last = cur?.seen[id] ?? 0; seen[id] = Math.max(last, ...notes.map((x) => x.t));
    for (const { to, t } of notes) { const who = t > last && now - t < LATE && list.find((a) => a.session && a.session === to && a.id !== id); if (who) out.push({ key: `${id}-${t}`, from: id, to: who.id, at: now + APART * n++, phase: 0 }); }
  }
  return { seen, out };
}
/** What an agent is told when you choose who it should work with; `name` is null when it may choose. `about` is what you add. */
export function together(name, about = "", board = "python3 ~/.claude/hooks/coffee-bar-board.py") {
  const find = `the Chalkboard (${board})`, then = "message them, and agree who does what before either of you changes anything";
  return (name ? `Collaborate with ${name}. Find them on ${find}, ${then}.` : `Collaborate with another agent. Look at ${find} and choose the one whose work fits best, or tell me if nobody's does. Say who and why, ${then}.`) + (about.trim() ? ` It's about: ${about.trim()}` : "");
}
