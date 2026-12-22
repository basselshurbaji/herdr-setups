import { asanaSays } from "./facts.js";
// A made-up shift, for trying the café without agents: props { "demo": true } or the Demo button.
const B = (first, last, runs) => ({ label: "demo", first, best: Math.min(first, last), last, verdict: runs > 1 ? "better" : "baseline", runs });
const w = (act, what, s, more) => ["working", { act, what, ...more }, s];
const pr = (number, more) => ({ number, url: "https://github.com", state: "OPEN", failing: 0, running: 0, review: "", ...more });
const task = (info) => ({ name: "Asana", says: asanaSays(info), url: "https://app.asana.com" });
const SHIFT = [
  { name: "api", title: "Add rate limits", facts: { git: { dirty: 4 }, pr: pr(214, { running: 2 }), task: task({ due_on: null }), context: 86e3, cost: 3.42 },
    script: [w("order", "", 5, { steps: [1, 5] }), w("weigh", "limits.go", 7, { steps: [1, 5] }), w("grind", "Generate the client", 6, { steps: [2, 5], open: { 1: ["terminal", 9e15] }, tools: { file: 9e15, git: 9e15 } }), w("brew", "limits.go", 10, { steps: [3, 5], open: { 1: ["edit", 9e15] }, tools: { terminal: 9e15 } }), w("measure", "Run the API tests", 8, { steps: [4, 5] }), ["done", null, 7]] },
  { name: "web", title: "Review the login PR", facts: { pr: pr(98, { review: "APPROVED" }), context: 41e3, cost: 0.87 },
    script: [w("cup", "login.tsx", 16, { mode: "review", browser: { name: "Google Chrome", app: "/Applications/Google Chrome.app" }, tools: { github: 9e15 } }), w("cup", "Approve the PR", 7, { mode: "review", verdict: "approved" })] },
  { name: "search", title: "Speed up indexing", facts: { git: { dirty: 2, ahead: 1 }, context: 132e3, cost: 11.6 },
    script: [w("pull", "Time the indexer", 9, { mode: "bench", bench: B(42e7, 42e7, 1) }), w("brew", "index.rs", 8, { missing: [{ what: "pr", label: "Open PR" }, { what: "task", label: "Asana task" }], mode: "bench", bench: B(42e7, 42e7, 1) }), w("pull", "Time the indexer", 10, { mode: "bench", bench: B(42e7, 31e7, 2) })] },
  { name: "infra", title: "Upgrade the cluster", facts: { pr: pr(1207, { failing: 1 }), task: task({ due_on: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) }) },
    script: [w("grind", "Plan the upgrade", 6), ["blocked", { question: "Apply the plan to staging?" }, 16], w("brew", "nodes.tf", 10, { subs: 1 })] },
  { name: "docs", title: "Rewrite the quickstart", facts: { pr: pr(61, { state: "MERGED" }), task: task({ completed: true }) }, away: 0.3, script: [["idle", null, 1]] },
  { name: "blog", title: "Draft the launch post", facts: { git: { dirty: 1 } }, away: 5, script: [["idle", null, 1]] },
  { name: "mobile", title: "Fix the splash screen", facts: { pr: pr(377, { state: "MERGED" }) }, away: 26, script: [["idle", null, 1]] },
];
const pose = ([status, act]) => (!act?.act ? status : act.mode === "review" ? "cup" : act.mode === "bench" ? "dial" : act.act);
export function demoAgents(now) {
  return SHIFT.map((d, n) => {
    const total = d.script.reduce((s, x) => s + x[2], 0);
    let t = (now / 1000) % total, i = 0;
    while (t >= d.script[i][2]) t -= d.script[i++][2];
    const [status, act] = d.script[i], hist = [[now - t * 8000, pose(d.script[i])]];
    for (let k = i - 1; hist[0][0] > now - 900e3 && !d.away; k--) { const x = d.script[((k % d.script.length) + d.script.length) % d.script.length]; hist.unshift([hist[0][0] - x[2] * 8000, pose(x)]); }
    return { address: "demo" + n, status, since: now - (d.away ? d.away * 3600e3 : t * 1000), space_name: d.name, title: d.title, focused: false, demo: true, facts: d.facts, act: { ...act, hist } };
  });
}
