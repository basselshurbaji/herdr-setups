// Draws the effort cups and what burns around them. Two frames each, swapped natively.
import { div, image } from "gpui-kit";
import { CUPS, AURAS } from "./effort.js";

const ART = "mods/coffee-bar/art/";
const PERIOD = { none: 0, low: 0, medium: 1800, high: 1300, xhigh: 700, max: 420, ultra: 340 };
/** One column of a sheet, w by h, moving unless `still`. */
function moving(id, file, cols, col, w, h, period, still) {
  const frame = (f) => div().id(`${id}-${f}`).absolute().left(0).top(0).w(w).h(h).overflow_hidden().child(image(`${ART}${file}.svg`).absolute().left(-(col * 2 + f) * w).top(0).w(w * cols * 2).h(h));
  const box = div().id(id).w(w).h(h).flex_none();
  if (still || !period) return box.relative().child(frame(0));
  // Far past 0 and 1: a cut between the frames, not a fade.
  return box.relative().child(frame(0).loop("opacity", { from: 9, to: -8, period, easing: "linear" })).child(frame(1).loop("opacity", { from: -8, to: 9, period, easing: "linear" }));
}
/** The cup for a level, `h` high. */
export const cup = (id, key, h, still) => moving(id, "effort-cups", CUPS.length, Math.max(0, CUPS.indexOf(key)), h * 0.8, h, PERIOD[key ?? "none"], still);
/** Fire along the bottom of a box w wide. */
export const fire = (id, w, h, still) => moving(id, "effort-fire", 1, 0, w, h, PERIOD.ultra, still);
/** Steam, sparks or flames around a barista of scale k, to go behind it. Null below that. */
export const aura = (id, key, k, still) => (AURAS.includes(key) ? div().absolute().left(-6 * k).top(-12 * k).w(36 * k).h(46 * k).child(moving(id, "effort-aura", AURAS.length, AURAS.indexOf(key), 36 * k, 46 * k, PERIOD[key], still)) : null);
