import assert from 'node:assert/strict';
import test from 'node:test';
import { changeStats } from '../src/utils/changeStats.js';

function change(originalStartLineNumber, originalEndLineNumber, modifiedStartLineNumber, modifiedEndLineNumber) {
  return { originalStartLineNumber, originalEndLineNumber, modifiedStartLineNumber, modifiedEndLineNumber };
}

test('counts an insertion at the start and a deletion at the end without counting the empty sides', () => {
  const changes = [change(0, 0, 1, 3), change(2001, 2002, 2003, 0)];
  assert.deepEqual(changeStats(changes), { blocks: 2, removed: 2, added: 3 });
});

test('counts a replacement as one block with both removed and added lines', () => {
  assert.deepEqual(changeStats([change(12, 12, 12, 13)]), { blocks: 1, removed: 1, added: 2 });
});

test('reports no changes when the models have identical lines', () => {
  assert.deepEqual(changeStats([]), { blocks: 0, removed: 0, added: 0 });
});
