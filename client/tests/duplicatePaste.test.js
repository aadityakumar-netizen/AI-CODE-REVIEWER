import assert from 'node:assert/strict';
import test from 'node:test';
import { isDuplicatePaste } from '../src/utils/duplicatePaste.js';

const code = 'def hello():\n    print("Hello 🌎")';

test('recognizes identical snippets including Windows line endings and blank outer lines', () => {
  assert.equal(isDuplicatePaste(code, code), true);
  assert.equal(isDuplicatePaste(code + '\n', '\r\n' + code.replaceAll('\n', '\r\n')), true);
  assert.equal(isDuplicatePaste('const n = 42;', 'const n = 42;'), true);
});

test('allows new code and partial snippets without ignoring indentation or string contents', () => {
  assert.equal(isDuplicatePaste(code, code.replace('hello', 'greet')), false);
  assert.equal(isDuplicatePaste(code, '    print("Hello 🌎")'), false);
  assert.equal(isDuplicatePaste(code, code.replace('Hello ', 'Hello  ')), false);
  assert.equal(isDuplicatePaste(code, '    ' + code), false);
  assert.equal(isDuplicatePaste(code, code.replace('    ', '\t')), false);
});

test('allows pasting after clearing the editor and ignores empty clipboard events', () => {
  assert.equal(isDuplicatePaste('', code), false);
  assert.equal(isDuplicatePaste(code, ''), false);
  assert.equal(isDuplicatePaste(code, undefined), false);
  assert.equal(isDuplicatePaste(' ', ' '), false);
});
