import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discount, total } from './prices.js';

// Prices are floating point, so sums of decimals are compared to well under a cent.
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not close to ${expected}`);

test('total of an empty order is 0', () => {
  assert.equal(total([]), 0);
});

test('total adds price times count over several items', () => {
  assert.equal(total([{ price: 5, count: 2 }, { price: 3, count: 1 }, { price: 10, count: 4 }]), 53);
  near(total([{ price: 19.99, count: 3 }, { price: 0.1, count: 7 }, { price: 4.5, count: 0 }]), 60.67);
});

test('discount of 0 percent keeps the price', () => {
  assert.equal(discount(19.99, 0), 19.99);
});

test('discount of 10 percent takes a tenth off', () => {
  assert.equal(discount(200, 10), 180);
  near(discount(19.99, 10), 17.991);
});

test('discount of 100 percent is free', () => {
  assert.equal(discount(19.99, 100), 0);
});
