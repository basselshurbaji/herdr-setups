// Runs one sample order through the whole flow: node flow.mjs [order id] [discount percent]
import { setTimeout as pause } from 'node:timers/promises';
import { findOrder, label } from './orders.js';
import { total, discount } from './prices.js';

// `count` is the number of things in the order, for the label.
const orders = [
  { id: 1, name: 'Espresso', count: 2, items: [{ price: 3, count: 2 }] },
  { id: 2, name: 'Breakfast', count: 4, items: [{ price: 4.5, count: 2 }, { price: 2.25, count: 2 }] },
  { id: 3, name: 'Beans', count: 6, items: [{ price: 12, count: 5 }, { price: 40, count: 1 }] },
  { id: 4, name: 'Empty box', count: 0, items: [] },
];

const id = Number(process.argv[2] ?? 1);
const percent = Number(process.argv[3] ?? 10);

const order = findOrder(orders, id);
console.log('1. find:', order ?? `no order ${id}`);
if (!order) process.exit(1);
await pause(5000);

const sum = total(order.items);
console.log('2. total:', sum);
await pause(5000);

console.log(`3. discount ${percent}%:`, discount(sum, percent));
await pause(5000);

console.log('4. label:', label(order));
