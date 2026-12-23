// Draws the effort hats: the level's own, on fire while Ultra is on. Two frames each, faded natively.
import { div, image } from "gpui-kit";
import { COLUMNS, HEAD, columnOf } from "./effort.js";

const ART = "mods/coffee-bar/art/";
const PERIOD = { xhigh: 3200, max: 2800 }, FIRE = 2400; // the plain ones don't move
/** The hat for an effort, { level, ultra }, `size` wide and high. A grey one when the level isn't known. */
export function hat(id, effort, size, still) {
  const col = columnOf(effort), period = effort.ultra ? FIRE : PERIOD[effort.level], box = div().id(id).w(size).h(size).flex_none().relative();
  const frame = (f) => div().id(`${id}-${f}`).absolute().left(0).top(0).w(size).h(size).overflow_hidden().child(image(`${ART}effort-hats.svg`).absolute().left(-(col * 2 + f) * size).top(0).w(size * COLUMNS.length * 4).h(size));
  if (still || !period) return box.child(frame(0));
  // A slow fade from one frame to the other. Both are mostly there halfway, so the hat itself never thins out.
  return box.child(frame(0).loop("opacity", { from: 2, to: -0.5, period, easing: "linear" })).child(frame(1).loop("opacity", { from: -0.5, to: 2, period, easing: "linear" }));
}
/** Just the hat, cut to its edges, for a line of text. */
export const badge = (id, effort) => div().relative().flex_none().w(26).h(22).overflow_hidden().child(div().absolute().left(-3).top(-6).child(hat(id, effort, 32, true)));
/** A barista of look `look` down to the shoulders, in the hat for an effort. 24 by 33 times k. */
export const wearing = (id, effort, look, k, still) => div().relative().flex_none().w(24 * k).h(33 * k).overflow_hidden()
  .child(div().absolute().left(0).top((22 - HEAD) * k).w(24 * k).h(32 * k).overflow_hidden().child(image(`${ART}barista-${look}.svg`).absolute().left(-ORDER * 24 * k).top(0).w(24 * SHEET * k).h(32 * k)))
  .child(div().absolute().left(0).top(0).child(hat(id, effort, 24 * k, still)));
/** Where the "order" pose is in a barista's sheet, and how many frames that has. */
export const ORDER = 4, SHEET = 34;
