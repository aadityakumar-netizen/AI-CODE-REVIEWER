import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGE_LABELS, reviewInputError } from '../src/utils/languageMismatch.js';
import { languageForFile, MAX_SOURCE_FILE_BYTES, readSourceFile, sampleFor, isReviewShortcut } from '../src/utils/editorDraft.js';

test('samples contain valid review input for every supported language', () => {
  for (const language of Object.keys(LANGUAGE_LABELS)) {
    const sample = sampleFor(language);
    assert.ok(sample);
    assert.equal(reviewInputError(sample, language), null, language);
    assert.ok(sample.length < 6000);
  }
  assert.equal(sampleFor('rust'), null);
});

test('recognizes supported filename extensions without relying on MIME types', () => {
  for (const [name, expected] of [
    ['client.JSX', 'javascript'], ['index.mjs', 'javascript'], ['app.TSX','typescript'],
    ['main.py', 'python'], ['Main.java','java'], ['test.go','go'], ['main.CPP','c++'],
    ['header.hpp','c++'], ['script.py.exe',null], ['.env',null], ['README.md',null],
  ]) assert.equal(languageForFile(name), expected);
});

const file = (name, bytes) => ({
  name, size: bytes.length,
  arrayBuffer: async () => Uint8Array.from(bytes).buffer,
});
const textFile = (name, text) => file(name, new TextEncoder().encode(text));
test('loads UTF-8 source exactly, including Unicode and CRLF', async () => {
  assert.deepEqual(await readSourceFile(textFile('main.py', 'print("नमस्ते")\r\n')), {
    language:'python', sourceCode:'print("नमस्ते")\r\n', fileName:'main.py',
  });
});

test('rejects unsupported, empty, whitespace, oversize, invalid UTF-8 and binary files', async () => {
  await assert.rejects(readSourceFile(textFile('archive.zip', 'data')), /supported source file/);
  await assert.rejects(readSourceFile(textFile('app.js', '')), /empty/);
  await assert.rejects(readSourceFile(textFile('app.js', '  \n')), /no code/);
  await assert.rejects(readSourceFile({name:'app.js',size:MAX_SOURCE_FILE_BYTES+1,arrayBuffer(){throw Error('must not read');}}), /256 KB/);
  await assert.rejects(readSourceFile(file('app.js', [255, 254, 0])), /UTF-8/);
  await assert.rejects(readSourceFile(file('app.js', [65, 0, 66])), /binary/);
});

test('review shortcut is Ctrl or Command + Enter only, never a plain Enter or composition', () => {
  assert.equal(isReviewShortcut({key:'Enter',ctrlKey:true}),true);
  assert.equal(isReviewShortcut({key:'Enter',metaKey:true}),true);
  assert.equal(isReviewShortcut({key:'Enter'}),false);
  assert.equal(isReviewShortcut({key:'Enter',ctrlKey:true,shiftKey:true}),false);
  assert.equal(isReviewShortcut({key:'Enter',metaKey:true,altKey:true}),false);
  assert.equal(isReviewShortcut({key:'Enter',ctrlKey:true,isComposing:true}),false);
});
