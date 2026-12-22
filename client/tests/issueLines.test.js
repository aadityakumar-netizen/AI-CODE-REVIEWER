import assert from 'node:assert/strict';
import test from 'node:test';
import { hasIssueLine, issueDecorations, plainLineRange } from '../src/utils/issueLines.js';

const model = { getLineCount: () => 204, getLineMaxColumn: () => 32 };
const finding = (line, severity = 'low', title = 'Check bounds') => ({ line, severity, title });

test('only valid one-based lines can be opened, including both ends of the file', () => {
  const invalid = [null, undefined, NaN, '1', 0, -1, 1.5, 205];
  for (const line of invalid) assert.equal(hasIssueLine(line, 204), false);
  const marks = issueDecorations([...invalid, 1, 204].map(n => finding(n)), model, 204);
  assert.deepEqual(marks.map(mark => mark.range.startLineNumber), [1, 204]);
  assert.equal(marks[1].range.endColumn, 32);
  assert.doesNotMatch(marks[0].options.className, /mark-active/);
  assert.match(marks[1].options.className, /mark-active/);
});

test('shared lines keep every title and use the highest severity without merging the cards', () => {
  const issues = [finding(10, 'critical', 'Invalid index'), finding(10, 'medium'), finding(11, 'high')];
  const marks = issueDecorations(issues, model);
  assert.equal(marks.length, 2);
  assert.match(marks[0].options.className, /mark-critical/);
  assert.match(marks[0].options.hoverMessage.value, /Invalid index[\s\S]*Check bounds/);
  assert.match(marks[1].options.className, /mark-high/);
  assert.deepEqual(issueDecorations([], model), []);
});

test('multi-line issue titles stay in plain text inside the hover', () => {
  const [mark] = issueDecorations([finding(2, 'low', 'Title\r\n\n[link](example)')], model);
  assert.equal(mark.options.hoverMessage.value, '    low · Title [link](example)');
});

test('plain text jumps preserve UTF-16 offsets and blank lines', () => {
  const value = '🌎\n\n  print(x)';
  assert.deepEqual(plainLineRange(value, 1), [0, 2]);
  assert.deepEqual(plainLineRange(value, 2), [3, 3]);
  const [start, end] = plainLineRange(value, 3);
  assert.equal(value.slice(start, end), '  print(x)');
  assert.equal(plainLineRange(value, 4), null);
});
