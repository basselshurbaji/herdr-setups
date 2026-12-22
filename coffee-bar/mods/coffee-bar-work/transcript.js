// What a subagent did, from the log Claude Code keeps of it. Pure, so it can be tested.

/** Prints the log's size, what Claude Code notes about the subagent, and, if the size isn't $2, the lines that were said or done. */
export const READ = `[ -r "$1" ] || exit 3; s=$(($(wc -c < "$1"))); echo "$s"; m="\${1%.jsonl}.meta.json"; if [ -r "$m" ]; then tr -d '\\n' < "$m"; fi; echo; [ "$s" = "$2" ] || LC_ALL=C grep -E '"type":"(user|assistant)"' "$1" | awk 'length < 300000' | tail -n 400`;

const plain = (s) => String(s ?? "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").trim();
const words = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((b) => b.type === "text").map((b) => b.text).join("\n") : "");
const file = (p) => String(p ?? "").split("/").pop();

/** A tool call in a few words. */
export function deed(name, i = {}) {
  const what = i.file_path || i.notebook_path ? file(i.file_path ?? i.notebook_path) : i.description || i.pattern || i.query || i.url || i.skill || (i.command ?? "").split("\n")[0];
  return { tool: name.startsWith("mcp__") ? name.split("__").slice(1).join(" ").replace(/_/g, " ") : name, what: plain(what).replace(/\s+/g, " ").slice(0, 200) };
}

/** The log as what's shown: { kind: "task" | "say" | "do" | "report", text, tool, what, out, bad }. */
export function talk(log) {
  const out = [], calls = new Map();
  for (const line of log.split("\n")) {
    let d; try { d = JSON.parse(line); } catch { continue; }
    const c = d.message?.content; if (!c || d.isMeta || !["user", "assistant"].includes(d.type)) continue;
    if (d.type === "user") {
      for (const b of Array.isArray(c) ? c : []) { const x = b.type === "tool_result" && calls.get(b.tool_use_id); if (x) { x.out = plain(words(b.content)).slice(0, 6000); x.bad = !!b.is_error; x.done = true; } }
      const text = plain(words(c)); if (text && !text.startsWith("<")) out.push({ id: d.uuid, kind: "task", text });
      continue;
    }
    for (const b of Array.isArray(c) ? c : []) {
      if (b.type === "text" && plain(b.text)) out.push({ id: `${d.uuid}-${out.length}`, kind: "say", text: plain(b.text) });
      if (b.type !== "tool_use") continue;
      if (b.name === "SubagentHandback") { out.push({ id: b.id, kind: "report", text: plain(b.input?.message) }); continue; }
      const x = { id: b.id, kind: "do", ...deed(b.name, b.input), full: plain(b.input?.command), out: "", bad: false, done: false }; calls.set(b.id, x); out.push(x);
    }
  }
  return out.slice(-250);
}

/** What READ printed, taken apart. `items` is null when nothing was added since. */
export function parts(printed, seen) {
  const [size, meta, ...rest] = printed.split("\n"); let about = {}; try { about = JSON.parse(meta); } catch { /* not written yet */ }
  return { size: size.trim(), what: plain(about.description), over: about.finished === true, items: size.trim() === seen ? null : talk(rest.join("\n")) };
}
