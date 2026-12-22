// System notifications on macOS that open Herdr when clicked. macOS opens the app a notification came from, so they come from a small
// app of our own, made on this computer with osacompile and kept in <Herdr home>/coffee-bar. Pure text: main.js runs it.
export const VERSION = "1";

/** The app's script. Opened with notices waiting, it shows them. Opened without, a notification was clicked: it goes where the last one points. */
export const HELPER = `
ObjC.import("AppKit");
const files = $.NSFileManager.defaultManager, dir = $.NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent.js, box = dir + "/notices", last = dir + "/last-notice.json";
const read = (path) => { try { return JSON.parse($.NSString.stringWithContentsOfFileEncodingError(path, 4, null).js); } catch (e) { return null; } };
const waiting = () => (ObjC.deepUnwrap(files.contentsOfDirectoryAtPathError(box, null)) || []).filter((f) => /\\.json$/.test(f)).sort();
function start(path, args, home) {
  const t = $.NSTask.alloc.init, env = $.NSMutableDictionary.dictionaryWithDictionary($.NSProcessInfo.processInfo.environment);
  if (home) env.setObjectForKey(home, "HERDR_APP_HOME");
  t.launchPath = path; t.arguments = args; t.environment = env; t.launch; t.waitUntilExit;
}
function run() {
  const app = Application.currentApplication(); app.includeStandardAdditions = true;
  let list = waiting();
  if (list.length) {
    for (; list.length; list = waiting()) {
      for (const f of list) {
        const n = read(box + "/" + f);
        files.removeItemAtPathError(last, null); files.moveItemAtPathToPathError(box + "/" + f, last, null);
        if (n) app.displayNotification(n.body || "", { withTitle: n.title });
      }
      delay(1); // leaving at once can lose the notification
    }
    return;
  }
  const n = read(last);
  if (!n) return;
  const bundle = /^(.*\\.app)\\/Contents\\/MacOS\\//.exec(n.herdr);
  if (bundle) start("/usr/bin/open", [bundle[1]]); else $.NSRunningApplication.runningApplicationWithProcessIdentifier(n.pid).activateWithOptions(3);
  if (n.action && n.action.name) start(n.herdr, ["do", n.action.name, JSON.stringify(n.action.args || {})], n.home);
}
`;

/** Run as sh -c SEND sh <folder> <version> <script> <notice> <Herdr home>. Makes the app if it's missing or old, leaves the notice for it, opens it in the background. */
export const SEND = `
set -e; umask 077; dir=$1; app="$dir/Coffee Bar.app"; herdr=$(ps -o comm= -p $PPID)
mkdir -p "$dir/notices"
if [ "$(cat "$app/Contents/Resources/version" 2>/dev/null)" != "$2" ]; then
  new=$(mktemp -d "$dir/.new.XXXXXX"); trap 'rm -rf "$new"' EXIT; made="$new/Coffee Bar.app"; info="$made/Contents/Info.plist"
  /usr/bin/osacompile -l JavaScript -o "$made" -e "$3" 2>/dev/null
  /usr/bin/plutil -replace CFBundleIdentifier -string dev.herdr.layout.coffee-bar "$info"
  /usr/bin/plutil -replace LSUIElement -bool true "$info"
  icon=$(ls "\${herdr%/MacOS/*}"/Resources/*.icns 2>/dev/null | head -1)
  if [ -n "$icon" ]; then cp "$icon" "$made/Contents/Resources/applet.icns"; rm -f "$made/Contents/Resources/Assets.car"; /usr/bin/plutil -remove CFBundleIconName "$info" || true; fi
  printf %s "$2" > "$made/Contents/Resources/version"
  /usr/bin/codesign -f -s - "$made" 2>/dev/null
  rm -rf "$app"; mv "$made" "$app"
fi
note="$dir/notices/$(date +%s)-$$"
/usr/bin/osascript -l JavaScript -e 'function run(a) { return JSON.stringify(Object.assign(JSON.parse(a[0]), { herdr: a[1], pid: +a[2], home: a[3] })); }' "$4" "$herdr" "$PPID" "$5" > "$note.tmp"
mv "$note.tmp" "$note.json"
/usr/bin/open -g "$app"
`;
