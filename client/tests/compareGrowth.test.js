import assert from 'node:assert/strict';
import test from 'node:test';
import { compareGrowth } from '../src/utils/compareGrowth.js';

test('reports a time versus memory trade-off independently', () => {
  assert.equal(compareGrowth('O(n²)', 'O(n)'), 'lower');
  assert.equal(compareGrowth('O(1)', 'O(n)'), 'higher');
  assert.equal(compareGrowth('O(N)', 'O(N log N)'), 'higher');
  assert.equal(compareGrowth('O(n log n)', 'O(log(n))'), 'lower');
  assert.equal(compareGrowth('O(√n)', 'O(n)'), 'higher');
  assert.equal(compareGrowth('O(2^n)', 'O(n^3)'), 'lower');
});

test('equivalent notation and identical multi-input expressions show the same growth', () => {
  assert.equal(compareGrowth('O(n²)', 'O(n^2)'), 'same');
  assert.equal(compareGrowth('O(n * log(n))', 'O(n log n)'), 'same');
  assert.equal(compareGrowth('O(V + E)', 'O(V + E)'), 'same');
});

test('never ranks missing estimates, unrelated variables or unfamiliar expressions', () => {
  assert.equal(compareGrowth(null, 'O(n)'), null);
  assert.equal(compareGrowth(null, null), null);
  assert.equal(compareGrowth('O(N)', 'O(m^2)'), null);
  assert.equal(compareGrowth('O(n)', 'O(n log m)'), null);
  assert.equal(compareGrowth('O(V + E)', 'O(V)'), null);
  assert.equal(compareGrowth('O(n)', 'O(log log n)'), null);
});
