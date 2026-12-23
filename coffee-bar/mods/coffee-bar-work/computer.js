// What Windows does differently, so the rest needn't know: folders come with / here, and `sh` and `python3` are found. On macOS and Linux everything passes as it is.
// Copied into every mod that needs it: mods can't import from each other. A test keeps the copies equal.
import { exec, home, appHome, panes, spaces, focused, pickFolder, window, settings } from "herdr";

/** Herdr using WSL works like Linux. */
export const windows = () => window()?.platform === "windows" && !settings()?.wsl;
export const slashes = (path) => (typeof path === "string" && windows() ? path.replaceAll("\\", "/") : path);
/** A full path: /code, or C:/code. */
export const full = (path) => /^(\/|[a-z]:\/)/i.test(path ?? "");
/** How an agent runs the Chalkboard's script. */
export const board = () => (windows() ? `python -X utf8 "${home_()}/.claude/hooks/coffee-bar-board.py"` : "python3 ~/.claude/hooks/coffee-bar-board.py");

const home_ = () => slashes(home()), appHome_ = () => slashes(appHome());
const at = (x) => (x && windows() ? { ...x, ...("cwd" in x ? { cwd: slashes(x.cwd) } : {}), ...("folder" in x ? { folder: slashes(x.folder) } : {}) } : x);
const panes_ = () => panes().map(at), spaces_ = () => spaces().map(at), focused_ = () => at(focused());
const pickFolder_ = async (...a) => slashes(await pickFolder(...a));

const found = (globalThis.coffeeBarFound ??= {}); // where they are, once looked for
const once = (key, look) => (found[key] ??= look().catch((e) => { delete found[key]; throw e; }));
/** The sh that comes with Git for Windows. It's rarely on the PATH. */
const sh = () => once("sh", async () => {
  const root = (await exec("git", ["--exec-path"], { timeout: 5000 })).stdout.trim().replaceAll("\\", "/").match(/^(.+?)\/(?:(?:mingw|clang|ucrt)\w*\/|usr\/)?libexec\/git-core$/)?.[1];
  if (!root) throw new Error("Git for Windows isn't where it's expected.");
  return `${root}/bin/sh.exe`;
});
/** Python under one of its names. Windows has a python3 that only opens the Store, so each is tried. */
const python = () => once("python", async () => {
  for (const [cmd, ...first] of [["python"], ["py", "-3"], ["python3"]]) {
    const r = await exec(cmd, [...first, "-c", "print(7)"], { timeout: 10000 }).catch(() => null);
    if (r?.code === 0 && r.stdout.trim() === "7") return [cmd, ...first, "-X", "utf8"];
  }
  throw new Error("Python isn't installed.");
});
const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
async function exec_(cmd, args = [], options) {
  if (options?.on || !windows()) return exec(cmd, args, options); // another device: Unix
  if (cmd === "python3") { const [name, ...first] = await python(); return exec(name, [...first, ...args], options); }
  if (cmd !== "sh") return exec(cmd, args, options);
  // Folders as the rest of Windows writes them, not as /c/code. The arguments go inside the script: on their own this sh fills in their * and drops their quotes.
  const [flag, script, name = "sh", ...rest] = args;
  return exec(await sh(), [flag, `pwd() { command pwd -W; }; PWD=$(pwd); HOME=${quoted(home_())}; set -- ${rest.map((x) => quoted(String(x))).join(" ")}; ${script}`, name], options);
}

export { exec_ as exec, home_ as home, appHome_ as appHome, panes_ as panes, spaces_ as spaces, focused_ as focused, pickFolder_ as pickFolder };
