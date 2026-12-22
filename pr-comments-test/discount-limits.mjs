// Prints `discount` at and beyond its limits: node discount-limits.mjs
import { setTimeout as pause } from 'node:timers/promises';
import { discount } from './prices.js';

const price = 200;

for (const [i, percent] of [-10, 0, 50, 100, 150].entries()) {
  if (i) await pause(10000);
  console.log(`${percent}% off ${price}:`, discount(price, percent));
}
