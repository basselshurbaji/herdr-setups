// Your open tasks in a few words, and the message an agent starts with. Pure: main.js does the asking.
export const START = "Work on this task: {url} ({name}). Read it first, with its comments. Then tell me your plan and wait for my go before you change anything.";
export const NAMES = { asana: "Asana", jira: "Jira", linear: "Linear", github: "GitHub" };
export const API = "https://app.asana.com/api/1.0";
export const FIELDS = "name,due_on,permalink_url,projects.name,modified_at";
export const ISSUES = ["search", "issues", "--assignee=@me", "--state=open", "--sort=updated", "--limit=100", "--json", "url,title,number,repository,updatedAt"];

const line = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
/** Tasks as { key, url, name, place, due, updated }. `key` is how the café knows the same task again; `place` is the project or repo. */
export const fromAsana = (list) => list.filter((x) => x?.gid && line(x.name)).map((x) => ({ key: `asana:${x.gid}`, url: /^https:\/\//.test(x.permalink_url) ? x.permalink_url : `https://app.asana.com/0/0/${x.gid}`, name: line(x.name),
  place: line(x.projects?.[0]?.name), due: x.due_on ?? null, updated: Date.parse(x.modified_at) || 0 }));
export const fromGitHub = (text) => JSON.parse(text).map((x) => ({ key: x.url, url: x.url, name: line(x.title), place: x.repository?.nameWithOwner ?? "", due: null, updated: Date.parse(x.updatedAt) || 0, number: x.number }));

/** Due first, soonest at the top; the rest by when they last changed. */
export const order = (list) => [...list].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.updated - a.updated);
export function sift(list, text) {
  const words = line(text).toLowerCase().split(" ").filter(Boolean);
  return list.filter((x) => { const all = `${x.name} ${x.place} ${x.number ? `#${x.number}` : ""}`.toLowerCase(); return words.every((w) => all.includes(w)); });
}
/** A link typed or pasted in the search field starts an agent too, whatever tracker it's from. */
export function pasted(text) { const m = line(text).match(/^https:\/\/[^\s"'<>`]+$/); return m ? { key: m[0], url: m[0], name: "", place: "" } : null; }
/** [words, tone] for a due date, tone being bad, wait or calm. */
export function dueSays(due, now = new Date()) {
  if (!due) return null;
  const [y, m, d] = due.split("-").map(Number), day = new Date(y, m - 1, d), days = Math.round((day - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  return days < 0 ? [`${-days}d overdue`, "bad"] : days === 0 ? ["due today", "wait"] : days === 1 ? ["due tomorrow", "wait"] : [`due in ${days}d`, "calm"];
}
export const fill = (text, x) => (x.name ? text : text.replaceAll(" ({name})", "")).replaceAll("{url}", x.url).replaceAll("{name}", () => x.name.slice(0, 120));
