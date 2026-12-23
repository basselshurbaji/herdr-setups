import { asanaSays } from "./facts.js";
// A made-up shift, for trying the café without agents: props { "demo": true } or the Demo button.
const B = (first, last, runs) => ({ label: "demo", first, best: Math.min(first, last), last, verdict: runs > 1 ? "better" : "baseline", runs });
const at = (...seen) => ({ at: seen.at(-1), seen, round: seen.filter((x) => x === 3).length });
const w = (act, what, s, more) => ["working", { act, what, ...more }, s];
const pr = (repo, number, more) => ({ repo, number, url: "https://github.com", state: "OPEN", failing: 0, running: 0, review: "", ...more });
const task = (info) => ({ name: "Asana", says: asanaSays(info), url: "https://app.asana.com" });
const CREW = [["charts", "Read the Helm charts", 2], ["pools", "Move the node pools", 3], ["drain", "Test a drained node", 4]]; // subagents, each at a stage of its own
const SHIFT = [
  { name: "api", effort: "xhigh", title: "Add rate limits", say: "Rate limits per key; the client is next", facts: { git: { dirty: 4, branch: "rate-limits" }, prs: [pr("api", 214, { running: 2 }), pr("web", 97, { open: 2 }), pr("docs", 60, { state: "MERGED" })], task: task({ due_on: null }), context: 86e3, cost: 3.42 },
    script: [w("order", "", 5, { phase: at(1), steps: [1, 5] }), w("weigh", "limits.go", 7, { phase: at(1, 2), steps: [1, 5] }), w("grind", "Generate the client", 6, { phase: at(1, 2, 3), steps: [2, 5], open: { 1: ["terminal", 9e15] }, tools: { file: 9e15, git: 9e15 } }), w("brew", "limits.go", 10, { phase: at(1, 2, 3), steps: [3, 5], open: { 1: ["edit", 9e15] }, tools: { terminal: 9e15 } }), w("measure", "Run the API tests", 8, { phase: at(1, 2, 3, 4), steps: [4, 5] }), ["done", { phase: at(1, 2, 3, 4, 5) }, 7]] },
  { name: "web", effort: "medium", title: "Review the login PR", say: "Reviewing the login PR", facts: { git: { branch: "login-review" }, prs: [pr("web", 98, { review: "APPROVED" })], context: 41e3, cost: 0.87 },
    script: [w("cup", "login.tsx", 16, { phase: at(1, 2, 4), mode: "review", browser: { name: "Google Chrome", app: "/Applications/Google Chrome.app" }, tools: { github: 9e15 } }), w("cup", "Approve the PR", 7, { phase: at(1, 2, 4, 5), mode: "review", verdict: "approved" })] },
  { name: "search", effort: "high", ultra: true, title: "Speed up indexing", facts: { git: { dirty: 2, ahead: 1, branch: "faster-index" }, context: 132e3, cost: 11.6 },
    script: [w("pull", "Time the indexer", 9, { phase: at(1, 2, 3, 4), mode: "bench", bench: B(42e7, 42e7, 1) }), w("brew", "index.rs", 8, { phase: at(1, 2, 3, 4, 3), missing: [{ what: "pr", label: "Open PR" }, { what: "task", label: "Asana task" }], mode: "bench", bench: B(42e7, 42e7, 1) }), w("pull", "Time the indexer", 10, { phase: at(1, 2, 3, 4, 3, 4), mode: "bench", bench: B(42e7, 31e7, 2) })] },
  { name: "infra", effort: "max", title: "Upgrade the cluster", say: "Moving the node pools, staging first", facts: { git: { branch: "upgrade-1-34" }, prs: [pr("infra", 1207, { failing: 1 })], task: task({ due_on: new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10) }) },
    script: [w("grind", "Plan the upgrade", 6, { phase: at(1, 2), crew: [["charts", "Read the Helm charts", 2]] }), ["blocked", { phase: at(1, 2, 3), question: "Apply the plan to staging?", choices: ["Apply it", "Show me the changes first", "Not now"], crew: CREW }, 16], w("brew", "nodes.tf", 18, { phase: at(1, 2, 3), crew: CREW })] },
  { name: "docs", effort: "low", title: "Rewrite the quickstart", facts: { prs: [pr("docs", 61, { state: "MERGED" })], task: task({ completed: true }) }, away: 0.3, script: [["idle", null, 1]] },
  { name: "blog", effort: "medium", title: "Draft the launch post", facts: { git: { dirty: 1 } }, away: 5, script: [["idle", null, 1]] },
  { name: "mobile", effort: "low", title: "Fix the splash screen", facts: { prs: [pr("mobile", 377, { state: "MERGED" })] }, away: 26, script: [["idle", null, 1]] },
];
export function demoAgents(now) {
  return SHIFT.map((d, n) => {
    const total = d.script.reduce((s, x) => s + x[2], 0);
    let t = (now / 1000) % total, i = 0;
    while (t >= d.script[i][2]) t -= d.script[i++][2];
    const [status, plan] = d.script[i], act = plan?.crew ? { ...plan, helpers: Object.fromEntries(plan.crew.map(([id, what, at]) => ["demo-" + id, { from: now - t * 1000, t: now, what, at }])) } : plan;
    return { address: "demo" + n, status, since: now - (d.away ? d.away * 3600e3 : t * 1000), space_name: d.name, title: d.title, notes: [[1, 0], [0, 7e3]][n] ? [{ to: "demo" + [1, 0][n], t: now - (now - [0, 7e3][n]) % 40e3 }] : [], say: d.say, wrote: d.say ? now - (now + n * 17e3) % 80e3 : 0, focused: false, demo: true, effort: d.effort, ultra: d.ultra, facts: d.facts, act };
  });
}
