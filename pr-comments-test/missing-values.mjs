// Tries `total` on items with missing or wrong values: node missing-values.mjs
import { setTimeout as pause } from 'node:timers/promises';
import { total } from './prices.js';

const good = { price: 5, count: 2 };
const cases = [
  ['missing price', { count: 3 }],
  ['missing count', { price: 3 }],
  ['text price', { price: '3', count: 3 }],
  ['text price, not a number', { price: 'three', count: 3 }],
  ['null item', null],
];

// Each one comes after a good item worth 10, as in a real order.
for (const [i, [kind, item]] of cases.entries()) {
  if (i) await pause(12000);
  try {
    console.log(`${kind}:`, total([good, item]));
  } catch (error) {
    console.log(`${kind}: ${error.name}: ${error.message}`);
  }
}
