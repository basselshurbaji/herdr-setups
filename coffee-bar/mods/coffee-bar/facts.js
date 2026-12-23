// What git, GitHub and Asana say about a session, boiled down to a few words. Pure: main.js does the asking.
// Quiet unless it wants something from you.
const BAD = "#f08a70", WAIT = "#dcbf7c", GOOD = "#9dbf86", CALM = "#a99f97", MERGED = CALM, INFO = CALM;

/** `git status --porcelain=v2 --branch` */
export function gitFacts(out) {
  const g = { branch: "", ahead: 0, behind: 0, dirty: 0 };
  for (const l of String(out).split("\n")) {
    if (l.startsWith("# branch.head ")) g.branch = l.slice(14);
    else if (l.startsWith("# branch.ab ")) { const m = l.match(/\+(\d+) -(\d+)/); if (m) { g.ahead = +m[1]; g.behind = +m[2]; } }
    else if (l && !l.startsWith("#")) g.dirty++;
  }
  return g;
}

export const PR_FIELDS = "headRefName,number,url,title,state,isDraft,reviewDecision,mergeable,statusCheckRollup,body,author,latestReviews";
/** `gh pr view --json PR_FIELDS`. `me` is your GitHub name: someone else's PR is approved only once you approved it, whoever else did. */
export function prFacts(p, me) {
  const approved = !me || p.author?.login === me || (p.latestReviews ?? []).some((r) => r.author?.login === me && r.state === "APPROVED");
  const of = (c) => String(c.conclusion || c.state || c.status || "PENDING").toUpperCase(), all = (p.statusCheckRollup ?? []).map(of);
  const failing = all.filter((c) => ["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "CANCELLED"].includes(c)).length;
  const running = all.filter((c) => ["PENDING", "QUEUED", "IN_PROGRESS", "EXPECTED", "WAITING", "REQUESTED"].includes(c)).length;
  return { number: p.number, url: p.url, repo: String(p.url ?? "").split("/")[4] ?? "", branch: p.headRefName ?? "", title: p.title, state: p.state === "OPEN" && p.isDraft ? "DRAFT" : p.state, failing, running, checks: all.length,
    review: p.reviewDecision === "APPROVED" && !approved ? "REVIEW_REQUIRED" : p.reviewDecision || "", conflict: p.mergeable === "CONFLICTING", body: String(p.body ?? "") };
}
/** Merged or closed. False too while GitHub hasn't answered yet. */
export const finished = (p) => ["MERGED", "CLOSED"].includes(p?.state);
/** Which of a session's PRs to show: the open ones, or the last one if all are finished. `pr` is the one it's on, `past` the rest. `last` is the link of the one worked on last. */
export function sortPrs(all, last) {
  const known = all.filter((p) => p.state), open = known.filter((p) => !finished(p)), of = open.length ? open : known;
  const pr = of.find((p) => p.link === last) ?? of.at(-1) ?? null, prs = open.length ? open : pr ? [pr] : [];
  return { pr, prs, past: known.filter((p) => !prs.includes(p)) };
}
/** A PR of which only the link is known, as GitHub didn't answer. `why` says what to do about that. */
export const unread = (link, why = "") => ({ link, url: link, repo: link.split("/")[4] ?? "", number: link.split("/").pop(), why });
/** "web #12": always with its repo, which needn't be the one of the agent's folder. */
export const called = (p) => `${p.repo} #${p.number}`;
export function prSays(p) {
  if (p.state === "MERGED") return ["merged", MERGED];
  if (p.state === "CLOSED") return ["closed", CALM];
  if (p.failing) return [`${p.failing} check${p.failing > 1 ? "s" : ""} failing`, BAD];
  if (p.conflict) return ["has conflicts", BAD];
  if (p.review === "CHANGES_REQUESTED") return ["changes requested", BAD];
  if (p.running) return ["checks running", WAIT];
  if (p.state === "DRAFT") return ["draft", CALM];
  if (p.review === "APPROVED") return ["approved", GOOD];
  return [p.review === "REVIEW_REQUIRED" ? "open, needs review" : "open", INFO];
}

/** A task from Asana's API, or null when we have only its id. */
export function asanaSays(task, now = new Date()) {
  if (!task) return ["linked", CALM];
  if (task.completed) return ["done", GOOD];
  if (!task.due_on) return ["open", INFO];
  const [y, m, d] = task.due_on.split("-").map(Number), days = Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  return days < 0 ? [`open, ${-days}d overdue`, BAD] : [`open, due ${days === 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(y, m - 1, d).getDay()] : `in ${days}d`}`, days < 2 ? WAIT : INFO];
}

/** Dollars, short: $0.42, $24.58, $131. */
export const money = (usd) => (usd > 0 && usd < 0.01 ? "<$0.01" : usd >= 100 ? `$${Math.round(usd)}` : `$${usd.toFixed(2)}`);
export const AT_API = "at API prices. On a subscription this isn't what you pay.";

/** The chips under a ticket: [{ id, label, text, color, url?, tip? }], most useful first. */
export function chips({ git, prs = [], past = [], shut = [], task, context, previews = [], cost, costWarn }) {
  const out = [], many = prs.length > 1;
  prs.forEach((p, i) => {
    const [text, color] = prSays(p); out.push({ id: `pr${i || ""}`, label: called(p), text, color, url: p.url, tip: p.title });
    if (p.open) out.push({ id: `comments${i || ""}`, label: "", text: `${p.open} comment${p.open > 1 ? "s" : ""}`, color: WAIT, tip: `Unresolved review comments on ${called(p)}`, view: p.link ?? true });
  });
  if (past.length) out.push({ id: "past", label: "", text: `+${past.length} ${past.every((p) => p.state === "MERGED") ? "merged" : "finished"}`, color: CALM, tip: `Earlier in this session: ${past.map(called).join(", ")}` });
  if (shut.length) out.push({ id: "shut", label: called(shut.at(-1)), text: shut.length > 1 ? `and ${shut.length - 1} more, no details` : "no details", color: CALM, url: shut.at(-1).url, tip: shut.at(-1).why });
  if (task) { const [text, color] = task.says; out.push({ id: "task", label: task.name, text, color, url: task.url }); }
  previews.forEach((p, i) => out.push({ id: `preview${i || ""}`, label: many ? p.repo : "", text: "Preview", color: INFO, url: p.url }));
  if (git?.dirty) out.push({ id: "dirty", label: "", text: `${git.dirty} uncommitted`, color: CALM });
  if (git?.ahead) out.push({ id: "ahead", label: "", text: `${git.ahead} to push`, color: INFO });
  if (git?.behind) out.push({ id: "behind", label: "", text: `${git.behind} behind`, color: CALM });
  if (context) out.push({ id: "context", label: "Context", text: `${Math.round(context / 1000)}k`, color: CALM });
  if (cost != null) out.push({ id: "cost", label: "Cost", text: money(cost), color: costWarn > 0 && cost >= costWarn ? WAIT : CALM, tip: `Used by this session so far, ${AT_API}` });
  return out;
}

/** What stands out under a ticket, and what is only a quiet word: numbers to glance at, unless one is a warning. `steps` is its to-do list: [done, all]. { loud, quiet, tip } */
export function tiers(all, steps) {
  const hush = (c) => ["dirty", "ahead", "behind", "context", "cost"].includes(c.id) && c.color !== WAIT, quiet = all.filter(hush), todo = steps?.[1] ? [`${steps[0]} of ${steps[1]} to-dos`] : [];
  return { loud: all.filter((c) => !hush(c)), quiet: [...todo, ...quiet.filter((c) => c.id !== "behind").map((c) => c.text)].join(" · "), tip: [...todo, ...quiet.map((c) => [c.label, c.text].filter(Boolean).join(" "))].join(" · ") };
}

/** "owner/repo", lowercase, from a PR's link or any shape of git remote. */
export function repoOf(link) {
  const s = String(link ?? "").trim(), m = s.match(/^https:\/\/[\w.-]+\/([\w.-]+\/[\w.-]+)\/pull\/\d+/) ?? s.replace(/\/+$/, "").replace(/\.git$/, "").match(/[:/]([\w.-]+\/[\w.-]+)$/);
  return m ? m[1].toLowerCase() : "";
}
/** A branch's preview from the person's own pattern for that repo: "https://{branch}.example.com". */
export function previewUrl(previews, repo, branch) {
  const pattern = Object.entries(previews ?? {}).find(([k]) => k.toLowerCase() === repo)?.[1];
  if (!repo || !branch || /^(main|master|HEAD|\(detached\))$/.test(branch) || !/^https?:\/\//.test(pattern ?? "")) return null;
  return pattern.replaceAll("{branch}", encodeURIComponent(branch)).replaceAll("{slug}", branch.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
}
/** Asks GitHub where a PR's latest commit was deployed (Vercel, Netlify and others report it there). */
export const DEPLOYS = "query=query($url:URI!){resource(url:$url){... on PullRequest{commits(last:1){nodes{commit{deployments(last:5){nodes{latestStatus{state environmentUrl}}}}}}}}}";
export function deployed(text) {
  const all = JSON.parse(text).data?.resource?.commits?.nodes?.[0]?.commit?.deployments?.nodes ?? [];
  return all.map((d) => d.latestStatus).filter((s) => s?.state === "SUCCESS" && /^https:\/\//.test(s.environmentUrl ?? "")).at(-1)?.environmentUrl ?? null;
}

/** How many review threads of a PR are unresolved. */
export const OPEN = "query=query($url:URI!){resource(url:$url){... on PullRequest{reviewThreads(first:100){nodes{isResolved}}}}}";
export const unresolved = (text) => JSON.parse(text).data?.resource?.reviewThreads?.nodes.filter((x) => !x.isResolved).length;

/** What `git remote -v` says about where a repo comes from: origin, or else the first one. "" for a repo that is only on this computer. */
export const remoteOf = (out) => { const all = [...String(out).matchAll(/^(\S+)\t(.+) \(fetch\)/gm)]; return (all.find((m) => m[1] === "origin") ?? all[0])?.[2] ?? ""; };

/** The person's settings, as far as they can be used: one word where a list belongs is a list of one. */
export function usable(own) {
  if (!own || typeof own !== "object" || Array.isArray(own)) return {};
  const words = (x) => [x ?? []].flat().filter((s) => typeof s === "string" && s.trim()), { quickReplies, pullRequests, ...rest } = own;
  return { ...rest, ...(quickReplies == null ? {} : { quickReplies: words(quickReplies) }), pullRequests: { ...pullRequests, hide: words(pullRequests?.hide) } };
}

/** Why a session could be closed, or null: all its PRs are finished and it has rested half an hour, or it has been idle for `hours`. */
export function homeward(a, prs, now, hours = 24) {
  if (a.status !== "idle" || a.pinned || a.focused || !a.since) return null;
  const rest = now - a.since;
  if (prs.length && prs.every(finished) && rest > 18e5) return `${prs.length > 1 ? "PRs" : "PR"} ${prs.every((p) => p.state === prs[0].state) ? prs[0].state.toLowerCase() : "finished"}`;
  return rest >= hours * 36e5 ? `idle ${rest >= 1728e5 ? `${Math.floor(rest / 864e5)}d` : `${Math.floor(rest / 36e5)}h`}` : null;
}

/** Whether a subagent was stopped: the last line of its log says so, as no hook does. One that is sent on writes more lines after it. */
export function cutOff(line) {
  try { const c = JSON.parse(line).message?.content, text = Array.isArray(c) ? c[0]?.text : c; return typeof text === "string" && text.startsWith("[Request interrupted by user"); } catch { return false; }
}
