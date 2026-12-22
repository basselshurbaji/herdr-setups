// The tools an agent has in hand, and the browser window it opened. Pure: main.js does the asking.
/** kind -> what to call it, in the order they are shown. Each has a picture in tools/. */
export const TOOLS = { browser: "Browser", chrome: "Chrome", terminal: "Terminal", edit: "Editing files", file: "Reading files", search: "Searching the code", web: "Web", helper: "Helpers", git: "Git", github: "GitHub", docker: "Docker",
  kubernetes: "Kubernetes", slack: "Slack", asana: "Asana", notion: "Notion", figma: "Figma", linear: "Linear", datadog: "Datadog", sentry: "Sentry", plug: "Connected tool" };
const LATELY = 45e3, STUCK = 600e3;

/** [{ kind, now }]: in use this moment, or in the last 45 seconds. */
export function using(act, now, browser) {
  const open = new Set(Object.values(act?.open ?? {}).filter(([, at]) => now - at < STUCK).map(([kind]) => kind));
  if (browser) open.add("browser");
  return Object.keys(TOOLS).filter((k) => open.has(k) || now - (act?.tools?.[k] ?? 0) < LATELY).map((kind) => ({ kind, now: open.has(kind) }));
}

const APP = /^(\/.*?\/((?:Google Chrome|Chromium|Microsoft Edge|Brave Browser|Firefox|Nightly|Vivaldi|Opera|Arc|Dia|Zen|Comet|ChatGPT Atlas)[^/]*)\.app)\/Contents\/MacOS\//;
const PLAIN = /^\/\S*\/(?:chrome|chromium|chrome-headless-shell|firefox|google-chrome|msedge|brave)(?=\s|$)/;
const BRIDGE = /chrome-native-host|chrome-extension:\/\/fcoeoabgfenejglbffodgkkbkcdhcgfn/; // how Claude in Chrome talks to the browser it's installed in
/** From `ps -axo pid=,ppid=,command=` and { terminal: its first pid }: { terminal: { pid, app, name, hidden } }, the browser each one's
 *  programs started. One with a window goes before a headless one. Under "" is the person's own, the one Claude in Chrome is connected to. */
export function browsers(ps, roots) {
  const up = new Map(), all = new Map(), owner = new Map(Object.entries(roots).filter(([, pid]) => pid).map(([id, pid]) => [Number(pid), id])), out = {}, bridges = [];
  for (const line of String(ps).split("\n")) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = +m[1], [, app = null, name = "Browser"] = m[3].match(APP) ?? [];
    up.set(pid, +m[2]);
    if (BRIDGE.test(m[3])) bridges.push(+m[2]);
    if ((app || PLAIN.test(m[3])) && !/\s--?(type=|contentproc)/.test(m[3])) all.set(pid, { pid, app, name, hidden: /headless/.test(m[3]) });
  }
  for (const b of all.values()) {
    let p = b.pid;
    for (let n = 0; n < 40 && p > 1 && !owner.has(p); n++) p = up.get(p) ?? 0;
    const id = owner.get(p);
    if (id && (!out[id] || (out[id].hidden && !b.hidden))) out[id] = b;
  }
  const mine = bridges.map((pid) => all.get(pid)).find(Boolean);
  return mine ? { ...out, "": mine } : out;
}

/** Saves an app's own icon as a picture: arguments app, file. */
export const ICON = `function run(a) { ObjC.import("AppKit"); const n = 64, c = $.NSGraphicsContext, img = $.NSWorkspace.sharedWorkspace.iconForFile(a[0]);
  const r = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, n, n, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
  c.saveGraphicsState; c.setCurrentContext(c.graphicsContextWithBitmapImageRep(r)); img.drawInRect($.NSMakeRect(0, 0, n, n)); c.restoreGraphicsState;
  $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError($(a[1]).stringByDeletingLastPathComponent, true, $(), null);
  return r.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(a[1], true); }`;

/** Brings one program to the front by its pid: several test browsers can share a name. Asked once: asking again loses the focus. */
export const FRONT = `function run(a) { ObjC.import("AppKit"); const p = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(a[0])); if (p.isNil()) return "gone"; p.unhide; return p.activateWithOptions(3); }`;
