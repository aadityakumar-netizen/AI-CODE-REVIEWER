const { applySuggestedEdits, isUsable } = require('../src/services/codeEdits');
const { generateReview } = require('../src/services/aiReviewService');
const generateSuggestedCode = require('../src/services/suggestedCode');
const ReviewError = require('../src/services/reviewError');

const language = 'typescript';
const sourceCode = '// worker\r\n'.repeat(203) + '  const limit = 20;\r\n' + '// footer\r\n'.repeat(16);
const issues = [{
  type: 'bug', severity: 'high', line: 204, evidence: 'const limit = 20;', title: 'Size limit',
  explanation: 'The configured limit is incorrect.', suggestion: 'Use a limit of 10.',
}];
const review = { language, sourceCode, issues };
const result = edits => JSON.stringify({ summary: 'Check body size.', strengths: [], issues, edits });
const first = { before: 'const limit=20;', after: 'const limit = 10;' };
const fixed = sourceCode.replace('20;', '10;');
const block = code => ['```ts', code, '```'].join('\n');
const mock = (...answers) => ({
  complete: jest.fn(async () => {
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    if (answer == null) throw new Error('Unexpected provider request');
    return answer;
  }),
});
const modes = provider => provider.complete.mock.calls.map(([, options]) => options.mode);

test('220-line TypeScript input retains valid changes, CRLF and indentation on both paths', async () => {
  const raw = result([first, { before: 'missing', after: 'oops' }]);
  for (const generate of [generateReview, generateSuggestedCode]) {
    const provider = mock(raw);
    expect(await generate(review, provider)).toMatchObject({
      improvedCode: fixed, skippedEdits: 1, reviewMode: 'edits',
    });
    expect(provider.complete).toHaveBeenCalledTimes(1);
  }
});

test('does not guess between matches, change literal contents, or ignore Python indentation', () => {
  expect(applySuggestedEdits(sourceCode + 'const limit= 20;', [first], language)).toBeNull();
  expect(applySuggestedEdits('const x = "a b";', [{ before: 'const x = "ab";', after: 'x' }], language)).toBeNull();
  expect(applySuggestedEdits('x = 1', [{ before: '  x = 1', after: 'x = 3' }], 'python')).toBeNull();
});

test('one invalid TypeScript change does not erase a separate valid fix', () => {
  const code = 'const x: number = 0;\nconst y = 1;';
  const edits = [
    { before: '0;', after: '2;' }, { before: 'y = 1;', after: 'y = ;' },
  ];
  expect(applySuggestedEdits(code, edits, language)).toMatchObject({
    improvedCode: code.replace('0;', '2;'), skippedEdits: 1,
  });
  expect(isUsable('const y = ;', code, 'javascript')).toBe(false);
  expect(isUsable('// ... rest of code unchanged', code, 'c++')).toBe(false);
});

test('unusable edits trigger a complete code-only answer for medium inputs', async () => {
  for (const generate of [generateReview, generateSuggestedCode]) {
    const provider = mock(result([]), block(fixed));
    expect(await generate(review, provider)).toMatchObject({ improvedCode: fixed, reviewMode: 'full' });
    expect(modes(provider)).toEqual([generate === generateReview ? 'edits' : 'editsOnly', 'code']);
  }
});

test('numbered fallback for big files verifies both lines and preserves the rest', async () => {
  const large = { ...review, sourceCode: sourceCode + '// more content\r\n'.repeat(1500) };
  const range = {
    startLine: 204, endLine: 204, firstLine: 'const limit = 20;', lastLine: 'const limit = 20;',
    after: '  const limit = 10;',
  };
  for (const generate of [generateReview, generateSuggestedCode]) {
    const provider = mock(result([]), result([range]));
    const output = await generate(large, provider);
    expect(output.improvedCode).toBe(large.sourceCode.replace('20;', '10;'));
    expect(modes(provider)[1]).toBe('lineEdits');
    expect(provider.complete.mock.calls[1][0]).toContain('204|  const limit = 20;');
  }
  for (const bad of [{ lastLine: 'wrong' }, { startLine: 0 }, { endLine: 22000 }, { startLine: 205 }]) {
    expect(applySuggestedEdits(large.sourceCode, [{ ...range, ...bad }], language, true)).toBeNull();
  }
});

test('a malformed first review can recover findings and code in the same second call', async () => {
  const provider = mock('{"summary":', result([first]));
  expect(await generateReview(review, provider)).toMatchObject({ improvedCode: fixed, issues: issues.map(({evidence,...issue}) => issue) });
  expect(modes(provider)).toEqual(['edits', 'findings']);
});

test('preserves the report when a code retry hits a quota or returns unchanged code', async () => {
  for (const second of [new ReviewError('quota', 429), block(sourceCode)]) {
    const provider = mock(result([]), second);
    expect(await generateReview(review, provider)).toMatchObject({ improvedCode: '', issues: issues.map(({evidence,...issue}) => issue) });
    expect(provider.complete).toHaveBeenCalledTimes(2);
  }
});

test('short invalid or unchanged rewrites recover without exceeding two calls', async () => {
  const short = { ...review, sourceCode: 'const limit = 20;' };
  const provider = mock(block('const limit = ;'), result([first]));
  expect((await generateSuggestedCode(short, provider)).improvedCode).toBe('const limit = 10;');
  expect(modes(provider)).toEqual(['code', 'editsOnly']);
  const initial = mock(JSON.stringify({ issues, improvedCode: short.sourceCode }), block('const limit = 10;'));
  expect((await generateReview(short, initial)).improvedCode).toBe('const limit = 10;');
  expect(modes(initial)).toEqual(['full', 'code']);
});

test('no extra call when the AI reports no issues, and a transient error retries just once', async () => {
  const clean = mock(JSON.stringify({ issues: [], edits: [] }));
  await generateReview(review, clean);
  expect(clean.complete).toHaveBeenCalledTimes(1);
  const provider = mock(new ReviewError('truncated', 502, true), block(fixed));
  expect((await generateSuggestedCode(review, provider)).improvedCode).toBe(fixed);
  expect(modes(provider)).toEqual(['editsOnly', 'code']);
});
