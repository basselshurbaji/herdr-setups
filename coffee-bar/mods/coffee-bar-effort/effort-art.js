// Draws the effort cups and hats. Two frames each, swapped natively.
import { div, image } from "gpui-kit";
import { CUPS, HATS } from "./effort.js";

const ART = "mods/coffee-bar/art/";
const PERIOD = { none: 0, low: 0, medium: 4200, high: 3800, xhigh: 3200, max: 2800, ultra: 2400 };
/** One column of a sheet, w by h, moving unless `still`. */
function moving(id, file, cols, col, w, h, period, still) {
  const frame = (f) => div().id(`${id}-${f}`).absolute().left(0).top(0).w(w).h(h).overflow_hidden().child(image(`${ART}${file}.svg`).absolute().left(-(col * 2 + f) * w).top(0).w(w * cols * 2).h(h));
  const box = div().id(id).w(w).h(h).flex_none();
  if (still || !period) return box.relative().child(frame(0));
  // A slow fade from one frame to the other. Both are mostly there halfway, so the cup itself never thins out.
  return box.relative().child(frame(0).loop("opacity", { from: 2, to: -0.5, period, easing: "linear" })).child(frame(1).loop("opacity", { from: -0.5, to: 2, period, easing: "linear" }));
}
/** The cup for a level, `h` high. */
export const cup = (id, key, h, still) => moving(id, "effort-cups", CUPS.length, Math.max(0, CUPS.indexOf(key)), h * 0.8, h, PERIOD[key ?? "none"], still);
/** The hat for a level, `size` wide and high. The plain ones don't move. */
export const hat = (id, key, size, still) => moving(id, "effort-hats", Object.keys(HATS).length, Object.keys(HATS).indexOf(key), size, size, PERIOD[key], still || !["xhigh", "max", "ultra"].includes(key));
