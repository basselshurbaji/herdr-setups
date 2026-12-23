// Pull requests in a few words, and which folder a repo is in. Pure: main.js does the asking.
export const START = "This session is about the pull request {url}. Read its description, diff, checks and review comments with `gh`. Tell me in a few lines what it does and where it stands, then wait for what I want to do. Don't check out its branch, change files or post anything to GitHub yet.";

/** What the button does for a PR: [label, explanation]. `session` is the newest one that worked on it, `there` the agent that's already open,
 *  `known` whether the sessions have been looked through yet. */
export function offer({ there, session, known }) {
  if (there) return ["Go to agent", "It's open in Herdr"];
  if (!known) return ["Open session", "Resumes the session that worked on it, or starts one"];
  if (!session) return ["New session", "Starts an agent that reads this PR first"];
  if (!session.pid) return ["Resume session", session.title];
  const where = session.app ? "in the Claude app" : "in another terminal";
  return session.busy ? ["Stop and move", `${session.title}. It's working ${where} now. Moving it here stops that.`] : ["Move here", `${session.title}. Closes it ${where}, then opens it here.`];
}

const fields = (more = "") => `issueCount nodes{... on PullRequest{${more}number url title isDraft updatedAt headRefName mergeable reviewDecision viewerDidAuthor viewerLatestReview{state} author{login} repository{nameWithOwner} commits(last:1){nodes{commit{statusCheckRollup{state}}}}}}`;
const REPO = /^[\w.-]+\/[\w.-]+$/;
/** Arguments for `gh`. `hide` leaves out repos, or whole owners. */
export function request(hide) {
  const less = [hide ?? []].flat().map((h) => (REPO.test(h) ? ` -repo:${h}` : /^[\w.-]+$/.test(h) ? ` -org:${h}` : "")).join(""), base = `is:pr is:open archived:false sort:updated-desc${less}`;
  return ["api", "graphql", "-f", `query=query($review:String!,$mine:String!){review:search(query:$review,type:ISSUE,first:50){${fields()}} mine:search(query:$mine,type:ISSUE,first:50){${fields("reviewThreads(first:50){nodes{isResolved}} ")}}}`,
    "-f", `review=${base} review-requested:@me`, "-f", `mine=${base} author:@me`];
}
/** "Approved" on someone else's PR counts only when you approved it: a colleague's approval doesn't mean you're done. */
const decision = (p) => (p.reviewDecision === "APPROVED" && !p.viewerDidAuthor && p.viewerLatestReview?.state !== "APPROVED" ? "REVIEW_REQUIRED" : p.reviewDecision ?? "");
export function answer(text) {
  const d = JSON.parse(text).data, list = (s) => s.nodes.filter((p) => p?.url).map((p) => ({ number: p.number, url: p.url, title: p.title, draft: p.isDraft, updated: Date.parse(p.updatedAt), author: p.author?.login ?? "",
    repo: p.repository.nameWithOwner, conflict: p.mergeable === "CONFLICTING", review: decision(p), open: (p.reviewThreads?.nodes ?? []).filter((x) => !x.isResolved).length, checks: p.commits.nodes[0]?.commit.statusCheckRollup?.state ?? "" }));
  return { review: list(d.review), mine: list(d.mine), counts: [d.review.issueCount, d.mine.issueCount] };
}
/** [words, tone]: the first thing in the way, tone being bad, wait, good or calm. */
export function says(p) {
  if (["FAILURE", "ERROR"].includes(p.checks)) return ["checks failing", "bad"];
  if (p.conflict) return ["has conflicts", "bad"];
  if (p.review === "CHANGES_REQUESTED") return ["changes requested", "bad"];
  if (["PENDING", "EXPECTED"].includes(p.checks)) return ["checks running", "wait"];
  if (p.draft) return ["draft", "calm"];
  return p.review === "APPROVED" ? ["approved", "good"] : ["needs review", "calm"];
}
export const ago = (ms) => { const h = Math.floor(ms / 36e5); return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`; };
export const fill = (text, p) => text.replaceAll("{url}", p.url).replaceAll("{number}", String(p.number)).replaceAll("{repo}", p.repo);
/** The name of the tab an agent for this PR gets, which is also how it's found again. */
export const tabName = (p) => `${p.repo.split("/")[1]}#${p.number}`;

/** "owner/repo", lowercase, from any shape of git remote. */
export function slug(remote) {
  const m = String(remote).trim().replace(/\/+$/, "").replace(/\.git$/, "").match(/[:/]([\w.-]+\/[\w.-]+)$/);
  return m ? m[1].toLowerCase() : "";
}
/** Reads `folder<TAB>remote` lines; the first folder with a repo is the one it's opened in. */
export function folders(text) {
  const out = {};
  for (const line of String(text).split("\n")) { const [dir, remote] = line.split("\t"), s = remote && slug(remote); if (s && !(s in out)) out[s] = dir; }
  return out;
}

/** The PRs that match a filter { repo, author, text }. Every word typed has to be somewhere: title, repo, number, author or state. */
export function sift(list, { repo, author, text } = {}) {
  const words = String(text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((p) => {
    if ((repo && p.repo !== repo) || (author && p.author !== author)) return false;
    const all = `${p.title} ${p.repo} #${p.number} ${p.author} ${says(p)[0]}${p.draft ? " draft" : ""}${p.open ? " unresolved comments" : ""}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
}
/** [value, count] for each repo or author, most first. The one chosen stays, even at 0, so it can be let go of. */
export function tally(list, key, chosen) {
  const n = new Map(chosen ? [[chosen, 0]] : []);
  for (const p of list) if (p[key]) n.set(p[key], (n.get(p[key]) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
/** A repo's name alone, or with its owner when two share it. */
export const short = (repo, all) => (all.some((r) => r !== repo && r.split("/")[1] === repo.split("/")[1]) ? repo : repo.split("/")[1]);
