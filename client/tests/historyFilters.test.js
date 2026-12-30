import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_DEFAULTS, filterHistory, findingCounts, reviewDateLabel } from '../src/utils/historyFilters.js';

const reviews = [
  { _id: 'a', language: 'python', score: 86, summary: 'Mutable default argument', createdAt: '2026-12-28T10:00:00Z', issues: [{ title: 'Shared list', severity: 'high', type: 'bug', ruleId: 'py-mutable-default' }] },
  { _id: 'b', language: 'javascript', score: 99, summary: 'Strict equality', createdAt: '2026-12-29T10:00:00Z', issues: [{ title: 'Loose equality', severity: 'low', ruleId: 'eqeqeq' }] },
  { _id: 'c', language: 'python', score: 100, summary: 'Looks good', createdAt: '2026-12-27T10:00:00Z', issues: [] },
  { _id: 'd', language: 'c++', score: null, summary: 'Legacy result', createdAt: 'invalid' },
];
const ids = (filters) => filterHistory(reviews, { ...HISTORY_DEFAULTS, ...filters }).map(r => r._id);

test('searches case-insensitive metadata including language label, issue title and rule ID', () => {
  assert.deepEqual(ids({query:' Python  SHARED  '}), ['a']);
  assert.deepEqual(ids({query:'eqeqeq'}), ['b']);
  assert.deepEqual(ids({query:'C++'}), ['d']);
  assert.deepEqual(ids({query:'missing'}), []);
});
test('combines language and severity filters without counting missing issues as high priority', () => {
  assert.deepEqual(ids({language:'python', severity:'priority'}), ['a']);
  assert.deepEqual(ids({language:'python', severity:'clean'}), ['c']);
  assert.deepEqual(ids({severity:'findings'}), ['b','a']);
  assert.deepEqual(ids({language:'java',severity:'all'}), []);
});
test('sorting is non-mutating and invalid dates and missing scores sort last', () => {
  assert.deepEqual(ids({sort:'newest'}), ['b','a','c','d']);
  assert.deepEqual(ids({sort:'oldest'}), ['c','a','b','d']);
  assert.deepEqual(ids({sort:'highest'}), ['c','b','a','d']);
  assert.deepEqual(ids({sort:'lowest'}), ['a','b','c','d']);
  assert.deepEqual(reviews.map(r=>r._id), ['a','b','c','d']);
});
test('computes finding counts and handles legacy or unavailable metadata', () => {
  assert.deepEqual(findingCounts(reviews[0]), {total:1,high:1});
  assert.deepEqual(findingCounts(reviews[3]), {total:0,high:0});
  assert.equal(reviewDateLabel(undefined), 'Unknown date');
  assert.equal(reviewDateLabel('invalid'), 'Unknown date');
});
