// Asks GitHub through `gh`, and says in plain words what to do when that doesn't work. Copied into every mod that asks: mods can't import from each other. A test keeps the copies equal.
export const NO_ACCESS = "Your GitHub account can't open this one. To see which account is signed in, run gh auth status in a terminal.";
/** Why GitHub didn't answer. `said` is what `gh` wrote, or null when there is no `gh`. `other` is what to say when it's none of the known reasons. */
export function trouble(said, other = "GitHub didn't answer as expected. Try again in a moment.") {
  if (said === null) return "Pull requests need GitHub's own command, gh. Install it with brew install gh, or from cli.github.com. Then run gh auth login in a terminal.";
  if (/gh auth login|bad credentials|HTTP 401/i.test(said)) return "GitHub needs a sign-in. Run gh auth login in a terminal.";
  if (/\bSAML\b/.test(said)) return "This organization wants you to sign in through it first. Run gh auth login in a terminal and allow the organization there.";
  if (/rate limit/i.test(said)) return "GitHub was asked too often. It answers again within the hour.";
  if (/could not resolve to a (repository|pullrequest|issue)|HTTP 404|resource not accessible/i.test(said)) return NO_ACCESS;
  return /dial tcp|error connecting|no such host|timed? ?out|connection (refused|reset)|network is/i.test(said) ? "Couldn't reach GitHub. Check your connection." : other;
}
/** Runs `gh` and gives back what it printed. Fails with trouble()'s words. */
export async function gh(exec, args, { timeout = 20000, other } = {}) {
  let r; try { r = await exec("gh", args, { timeout }); } catch { throw new Error(trouble(await exec("gh", ["--version"], { timeout: 5000 }).then(() => "timed out", () => null))); } // not there, or too slow
  if (r.code !== 0) throw new Error(trouble(`${r.stderr}\n${r.stdout}`, other));
  return r.stdout;
}
