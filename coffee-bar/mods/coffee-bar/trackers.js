// Where tasks live: Asana, Jira, Linear or GitHub issues. Finds their links and words the requests to an agent. Pure.
import { asanaSays, finished, repoOf } from "./facts.js";

export const TRACKERS = {
  asana: { name: "Asana", one: "Asana task", a: "an Asana task", link: /https:\/\/app\.asana\.com\/(?:1\/\d+\/(?:[a-z]+\/\d+\/)*task\/(\d+)|0\/\d+\/(\d+))/g },
  jira: { name: "Jira", one: "Jira ticket", a: "a Jira ticket", link: /https:\/\/[\w.-]+(?:\/[\w-]+)*\/browse\/([A-Z][A-Z0-9_]+-\d+)/g },
  linear: { name: "Linear", one: "Linear issue", a: "a Linear issue", link: /https:\/\/linear\.app\/[\w-]+\/issue\/([A-Z][A-Z0-9]*-\d+)/g },
  github: { name: "Issue", one: "GitHub issue", a: "a GitHub issue", link: /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/(\d+)/g },
};
/** The first task linked in a text, as { kind, id, url }, or null. One in the person's own tracker goes first. */
export function findTask(text, mine) {
  for (const kind of [mine, ...Object.keys(TRACKERS)]) {
    const m = TRACKERS[kind] && [...String(text ?? "").matchAll(TRACKERS[kind].link)][0];
    if (m) return { kind, id: m[1] ?? m[2], url: m[0] };
  }
  return null;
}
/** What to say about it. `info` is what Asana or GitHub answered, if anything did. */
export function taskSays({ kind, id }, info, now) {
  if (kind === "asana") return asanaSays(info, now);
  if (kind === "github") return [`#${id}${info ? (info.state === "OPEN" ? " open" : " closed") : ""}`, "#a99f97"];
  return [id, "#a99f97"];
}

export const ASK = {
  pr: "Open a pull request for the work in this session and give me its link. Commit and push that work first, on a branch of its own if it needs one.{task}",
  task: "Create {a} for the work in this session, with a clear title and a short summary, and give me its link. If you're not sure where it belongs, ask me first.{pr}",
};
const links = (prs) => prs.map((p) => p.url).join(", ").replace(/, (?=[^,]*$)/, " and ");
/** The message for the agent. `own` is the person's wording from their settings. */
export function request(what, { tracker, task, prs = [] }, own) {
  const t = TRACKERS[tracker] ?? TRACKERS.github;
  return String(own?.[what] || ASK[what]).replaceAll("{task}", task ? ` It's for ${task.url}.` : "").replaceAll("{pr}", prs.length ? ` It goes with ${links(prs)}.` : "").replaceAll("{a}", t.a).replaceAll("{tracker}", t.name);
}
/** Is there work a pull request could be opened for? `main` is the branch they go into, if the repo calls it something else. */
export const unshared = (git, main) => !!git && (git.dirty > 0 || git.ahead > 0 || (git.branch !== main && !/^(main|master|\(detached\)|)$/.test(git.branch)));
const name = (repo) => repo.split("/").pop(); // a fork has the same name under another owner
/** Whether to offer opening one: there's work and no PR, or work that none of its open PRs can be for, as each is in another repo. `all` are its PRs, those GitHub hasn't told about yet with only a link. `repo` is the folder's, `main` its main branch. */
export const wantsPr = (git, all, repo, main) => (!all.length ? unshared(git, main) : !!git && (git.dirty > 0 || git.ahead > 0) && all.every((p) => finished(p) || (!!p.state && !!repo && name(repoOf(p.link)) !== name(repo))));
/** What to add to the request when the session has PRs already. */
export function besides({ pr, prs }, repo) {
  if (!pr) return "";
  if (finished(pr)) return `${repo ? ` This one is for the work in ${name(repo)}.` : ""} The earlier one, ${pr.url}, is ${pr.state.toLowerCase()}, so this is a new one.`;
  return ` This one is for the work in ${name(repo)}, besides ${links(prs)}.`;
}
