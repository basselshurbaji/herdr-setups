// System notifications on macOS that open Herdr when clicked. macOS opens the app a notification came from, so they come from a small
// app of our own, made on this computer with osacompile and kept in <Herdr home>/coffee-bar. Pure text: main.js runs it.
export const VERSION = "3";

/** The app's script. Opened with notices waiting, it shows them; one agent has at most one, its newest. Opened without, a notification was
 *  clicked: it goes where that one points. macOS says which it was, or else it's the one that is no longer on show. */
export const HELPER = `
ObjC.import("AppKit");
const files = $.NSFileManager.defaultManager, dir = $.NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent.js, box = dir + "/notices/", sent = dir + "/shown/";
const center = $.NSUserNotificationCenter.defaultUserNotificationCenter; let clicked = null;
ObjC.registerSubclass({ name: "CoffeeBarClicks", superclass: "NSObject", protocols: ["NSUserNotificationCenterDelegate"], methods: {
  "userNotificationCenter:didActivateNotification:": { types: ["void", ["id", "id"]], implementation: (_c, n) => { clicked = n.identifier.js; } },
  "userNotificationCenter:shouldPresentNotification:": { types: ["bool", ["id", "id"]], implementation: () => true } } });
const read = (path) => { try { return JSON.parse($.NSString.stringWithContentsOfFileEncodingError(path, 4, null).js); } catch (e) { return null; } };
const list = (path) => (ObjC.deepUnwrap(files.contentsOfDirectoryAtPathError(path, null)) || []).filter((f) => /\\.json$/.test(f)).sort();
const drop = (path) => files.removeItemAtPathError(path, null), rest = (s) => $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(s));
const showing = () => ObjC.unwrap(center.deliveredNotifications).map((n) => n.identifier.js);
function start(path, args, home) {
  const t = $.NSTask.alloc.init, env = $.NSMutableDictionary.dictionaryWithDictionary($.NSProcessInfo.processInfo.environment);
  if (home) env.setObjectForKey(home, "HERDR_APP_HOME");
  t.launchPath = path; t.arguments = args; t.environment = env; t.launch; t.waitUntilExit;
}
function show(f) {
  const n = read(box + f), id = String((n && n.action && n.action.args && n.action.args.terminal) || f).replace(/[^\\w.-]/g, "_");
  if (!n) return drop(box + f);
  drop(sent + id + ".json"); files.moveItemAtPathToPathError(box + f, sent + id + ".json", null);
  const note = $.NSUserNotification.alloc.init; note.identifier = id; note.title = n.title; note.informativeText = n.body || "";
  center.deliverNotification(note);
}
function run() {
  const me = $.CoffeeBarClicks.alloc.init; center.delegate = me;
  rest(0.4); // the list of what is on show arrives a moment later
  if (list(box).length) {
    const on = showing(); for (const f of list(sent)) if (!on.includes(f.slice(0, -5))) drop(sent + f); // dismissed since
    while (list(box).length) { list(box).forEach(show); rest(1); } // leaving at once can lose one
    if (!clicked) return;
  }
  const on = showing(), when = (f) => (read(sent + f) || {}).at || 0, gone = list(sent).filter((f) => !on.includes(f.slice(0, -5))).sort((a, b) => when(b) - when(a));
  const all = list(sent), id = clicked || (gone[0] || (all.length === 1 ? all[0] : "")).slice(0, -5), n = read(sent + (id ? id + ".json" : all[0])); // can't tell which: Herdr alone
  $((clicked ? "told " : gone.length ? "missing " : "unsure ") + id).writeToFileAtomicallyEncodingError(dir + "/last-click", true, 4, null);
  if (!n) return;
  for (const x of ObjC.unwrap(center.deliveredNotifications)) if (x.identifier.js === id) center.removeDeliveredNotification(x);
  if (id) drop(sent + id + ".json");
  const bundle = /^(.*\\.app)\\/Contents\\/MacOS\\//.exec(n.herdr);
  if (bundle) start("/usr/bin/open", [bundle[1]]); else $.NSRunningApplication.runningApplicationWithProcessIdentifier(n.pid).activateWithOptions(3);
  if (id && n.action && n.action.name) start(n.herdr, ["do", n.action.name, JSON.stringify(n.action.args || {})], n.home);
}
`;

/** Run as sh -c SEND sh <folder> <version> <script> <notice> <Herdr home>. Makes the app if it's missing or old, leaves the notice for it, opens it in the background. */
export const SEND = `
set -e; umask 077; dir=$1; app="$dir/Coffee Bar.app"; herdr=$(ps -o comm= -p $PPID)
mkdir -p "$dir/notices" "$dir/shown"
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
/usr/bin/osascript -l JavaScript -e 'function run(a) { return JSON.stringify(Object.assign(JSON.parse(a[0]), { herdr: a[1], pid: +a[2], home: a[3], at: Date.now() })); }' "$4" "$herdr" "$PPID" "$5" > "$note.tmp"
mv "$note.tmp" "$note.json"
/usr/bin/open -g "$app"
`;
