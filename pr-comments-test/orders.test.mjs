import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOrder } from './orders.js';

test('findOrder returns the order with the given id', () => {
  const orders = [{ id: 1, name: 'Latte' }, { id: 2, name: 'Mocha' }, { id: 3, name: 'Tea' }];
  assert.equal(findOrder(orders, 2), orders[1]);
});

test('findOrder returns undefined when no order has the id', () => {
  assert.equal(findOrder([{ id: 1, name: 'Latte' }], 9), undefined);
});

test('findOrder returns the first of two orders with the same id', () => {
  const orders = [{ id: 1, name: 'Latte' }, { id: 2, name: 'Mocha' }, { id: 2, name: 'Tea' }];
  assert.equal(findOrder(orders, 2), orders[1]);
});

test('findOrder returns undefined for an empty list', () => {
  assert.equal(findOrder([], 1), undefined);
});
