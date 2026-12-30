import assert from 'node:assert/strict';
import test from 'node:test';
import { createChangePlan, selectedDraft, changeLabel } from '../src/utils/selectedChanges.js';

const change = (a,b,c,d) => ({originalStartLineNumber:a, originalEndLineNumber:b, modifiedStartLineNumber:c, modifiedEndLineNumber:d});

test('independently select replacements without changing the source or unselected spans', () => {
  const source = 'one\na\nthree\nb\nfive\n';
  const suggestion = 'one\nA\nthree\nB\nfive\n';
  const p = createChangePlan(source, suggestion, [change(2,2,2,2),change(4,4,4,4)]);
  assert.equal(selectedDraft(p, []), source);
  assert.equal(selectedDraft(p, [0]), 'one\nA\nthree\nb\nfive\n');
  assert.equal(selectedDraft(p, [1]), 'one\na\nthree\nB\nfive\n');
  assert.equal(selectedDraft(p, [0,1]), suggestion);
  assert.equal(selectedDraft(p, [1,0,0,999]), suggestion);
  assert.equal(changeLabel(p.blocks[0]), 'Replace line 2');
});

test('handles insertions at beginning and EOF, and deletion in the middle', () => {
  const p = createChangePlan('a\nb\nc','start\na\nc\nend', [change(0,0,1,1),change(2,2,2,0),change(3,0,4,4)]);
  assert.ok(p);
  assert.equal(selectedDraft(p, [0]), 'start\na\nb\nc');
  assert.equal(selectedDraft(p, [1]), 'a\nc');
  assert.equal(selectedDraft(p, [2]), 'a\nb\nc\nend');
  assert.equal(selectedDraft(p, [0,2]), 'start\na\nb\nc\nend');
  assert.equal(selectedDraft(p, [0,1,2]), 'start\na\nc\nend');
  assert.equal(changeLabel(p.blocks[0]), 'Insert at beginning');
  assert.equal(changeLabel(p.blocks[1]), 'Remove line 2');
  assert.equal(changeLabel(p.blocks[2]), 'Insert after line 3');
});

test('preserves CRLF for a partial selection and exact endings for full and empty selections', () => {
  const a = 'a\r\nb\r\nc\r\nd\r\n';
  const b = 'A\nb\nc\nD';
  const p = createChangePlan(a,b,[change(1,1,1,1),change(4,5,4,4)]);
  assert.equal(selectedDraft(p, []), a);
  assert.equal(selectedDraft(p, [0]), 'A\r\nb\r\nc\r\nd\r\n');
  assert.equal(selectedDraft(p, [1]), 'a\r\nb\r\nc\r\nD');
  assert.equal(selectedDraft(p, [0,1]), b);
});

test('handles blank lines and final newline removal as a separate change', () => {
  const p = createChangePlan('a\n\nc\n', 'A\n\nc', [change(1,1,1,1),change(4,4,3,0)]);
  assert.equal(selectedDraft(p,[1]),'a\n\nc');
  assert.equal(selectedDraft(p,[0]),'A\n\nc\n');
});

test('refuses incomplete or misaligned changes, overlaps, invalid ranges and mixed source endings', () => {
  const a = 'one\ntwo\nthree', b = 'ONE\ntwo\nTHREE';
  for (const bad of [[],[change(1,1,1,1)],[change(1,1,2,2)],[change(1,1,1,1),change(1,3,1,3)],[change(1,4,1,3)],[change(-1,0,1,1)],[null]]) {
    assert.equal(createChangePlan(a,b,bad),null);
  }
  assert.equal(createChangePlan('one\r\ntwo\nthree',b,[change(1,3,1,3)]),null);
  assert.equal(createChangePlan(a,b,Array(501).fill(change(1,1,1,1))),null);
});

test('line-ending-only changes do not fabricate a selectable code block', () => {
  const p = createChangePlan('a\r\nb\r\n','a\nb\n',[]);
  assert.equal(p.blocks.length,0);
  assert.equal(selectedDraft(p,[]),'a\r\nb\r\n');
});
