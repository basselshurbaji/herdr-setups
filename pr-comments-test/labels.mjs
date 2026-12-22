// Prints labels for unusual names: node labels.mjs
import { setTimeout as pause } from 'node:timers/promises';
import { label } from './orders.js';

const names = [
  ['empty', ''],
  ['very long', 'Extra large iced caramel oat milk latte with two extra shots, light ice and cinnamon on top '.repeat(2).trim()],
  ['Arabic', 'قهوة عربية'],
  ['emoji', '☕️🥐'],
];

for (const [i, [kind, name]] of names.entries()) {
  if (i) await pause(12000);
  console.log(`${kind}: [${label({ name, count: 2 })}]`);
}
