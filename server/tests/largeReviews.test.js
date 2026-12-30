const { generateReview } = require('../src/services/aiReviewService');
const { initialReviewMode } = require('../src/services/reviewFormat');
const { applySuggestedEdits } = require('../src/services/codeEdits');
const gemini = require('../src/services/aiProviders/geminiProvider');
const env = require('../src/config/env');

const snippet = { language: 'c++', sourceCode: 'int main() { return 0; }' };
const scheduler = {
  language: 'c++',
  sourceCode: [
    '#include <mutex>',
    ...Array.from({ length: 2000 }, (_, i) => `int task_${i}() { return ${i}; }`),
    'int worker_count() { return 0; }',
  ].join('\n'),
};
const findings = {
  summary: 'The provided C++ code implements a scheduler.',
  issues: [{
    type: 'bug', severity: 'high', line: 2002, evidence: 'worker_count() { return 0; }', title: 'No workers',
    explanation: 'The worker count is zero.', suggestion: 'Create at least one worker.',
  }],
  strengths: ['Straightforward task definitions.'],
};

function answer(value, finishReason = 'STOP') {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return {
    ok: true,
    json: async () => ({ candidates: [{ finishReason, content: { parts: [{ text }] } }] }),
  };
}

function request(index) {
  return JSON.parse(global.fetch.mock.calls[index][1].body);
}

beforeEach(() => {
  env.geminiApiKey = 'test-fixture';
  env.geminiModel = 'gemini-2.5-flash';
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected call'));
});
afterEach(() => jest.restoreAllMocks());

test('keeps full rewrites for small inputs and switches on either size or line count', () => {
  expect(initialReviewMode(snippet.sourceCode)).toBe('full');
  expect(initialReviewMode('x'.repeat(6001))).toBe('edits');
  expect(initialReviewMode('x\n'.repeat(180))).toBe('edits');
});

test('submits all 2,002 lines once and reconstructs the suggested file without dropping other code', async () => {
  const edits = [
    { before: 'worker_count() { return 0; }', after: 'worker_count() { return 1; }' },
    { before: 'int task_0()', after: 'static int task_0()' },
  ];
  global.fetch.mockResolvedValueOnce(answer({ ...findings, edits }));
  const result = await generateReview(scheduler, gemini);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const { contents, generationConfig } = request(0);
  expect(generationConfig.responseJsonSchema.properties.issues.items.required).toContain('evidence');
  expect(contents[0].parts[0].text.endsWith(scheduler.sourceCode)).toBe(true);
  expect(contents[0].parts[0].text).not.toContain('return the original source code unchanged');
  expect(generationConfig.responseJsonSchema.required).toContain('edits');
  expect(generationConfig.responseJsonSchema.properties).not.toHaveProperty('improvedCode');
  expect(result.reviewMode).toBe('edits');
  expect(result.issues[0].line).toBe(2002);
  expect(result.scoreBreakdown.correctness).toBe(75);
  expect(result.improvedCode).toBe(scheduler.sourceCode
    .replace('int task_0()', 'static int task_0()')
    .replace('worker_count() { return 0;', 'worker_count() { return 1;'));
});

test('unmatched or ambiguous edits cannot discard a valid independent change', () => {
  const first = { before: 'abc', after: 'XYZ' };
  for (const before of ['absent', ' ', 'foo', 'x'.repeat(2401)]) {
    expect(applySuggestedEdits('abcd foo foo', [first, { before, after: 'test' }])).toEqual({
      improvedCode: 'XYZd foo foo', reviewMode: 'edits', skippedEdits: 1,
    });
  }
  expect(applySuggestedEdits('abcd', [{ before: 'a', after: '$&' }]).improvedCode).toBe('$&bcd');
});

test('overlapping changes are both skipped without touching unrelated edits', () => {
  const overlap = [{ before: 'abc', after: 'A' }, { before: 'bcd', after: 'B' }];
  expect(applySuggestedEdits('abcd', overlap)).toBeNull();
  expect(applySuggestedEdits('abcd xyz', [...overlap, { before: 'xyz', after: 'C' }]))
    .toMatchObject({ improvedCode: 'abcd C', skippedEdits: 2 });
});

test('malformed code preserves complete findings even when the second request fails', async () => {
  const broken = JSON.stringify(findings).slice(0, -1) + ', "edits": [{"before":"std::cout << "start"';
  global.fetch.mockResolvedValueOnce(answer(broken)).mockResolvedValueOnce(answer({ edits: [] }));
  const result = await generateReview(scheduler, gemini);
  expect(result).toMatchObject({ ...findings, issues: findings.issues.map(({evidence, ...issue}) => issue), reviewMode: 'findings', improvedCode: '' });
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test.each([
  ['truncated JSON', answer('{"summary": "The provided C++ code implements a multi-threaded scheduler", "issues": [')],
  ['token cap', answer('{"summary":"partial"', 'MAX_TOKENS')],
  ['invalid issue', answer({ issues: [{ title: 'bad' }] })],
  ['missing findings', answer({ summary: 'partial' })],
  ['temporary failure', { ok: false, status: 503, json: async () => ({}) }],
])('recovers from %s with one smaller answer and the full original input', async (_, failed) => {
  global.fetch.mockResolvedValueOnce(failed).mockResolvedValueOnce(answer(findings));
  const review = await generateReview(scheduler, gemini);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(request(1).contents[0].parts[0].text.endsWith(scheduler.sourceCode)).toBe(true);
  expect(request(1).generationConfig.responseJsonSchema.required).toEqual(['summary', 'issues', 'strengths', 'complexity', 'edits', 'suggestedComplexity']);
  expect(review).toMatchObject({ ...findings, issues: findings.issues.map(({evidence, ...issue}) => issue), improvedCode: '', reviewMode: 'findings' });
});

test('retries a broken response to a short but complex snippet without a rewrite', async () => {
  global.fetch.mockResolvedValueOnce(answer('{"summary":')).mockResolvedValueOnce(answer(findings));
  const review = await generateReview(snippet, gemini);
  expect(request(0).generationConfig.responseJsonSchema.required).toContain('improvedCode');
  expect(review.reviewMode).toBe('findings');
  expect(review.issues[0].line).toBeNull();
});

test('repeated malformed answers stop after two calls and never echo submitted text', async () => {
  global.fetch.mockResolvedValue(answer('{"summary":"PRIVATE SOURCE'));
  await expect(generateReview(scheduler, gemini)).rejects.toMatchObject({
    statusCode: 502, message: expect.not.stringContaining('PRIVATE SOURCE'),
  });
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test.each([400, 403, 429])('does not repeat a rejected HTTP %i request', async status => {
  global.fetch.mockResolvedValue({ ok: false, status, json: async () => ({}) });
  await expect(generateReview(scheduler, gemini)).rejects.toMatchObject({ retryable: false });
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('keeps a complete patch if Gemini runs out of tokens while estimating the updated file', async () => {
  const edits = [{ before: 'worker_count() { return 0; }', after: 'worker_count() { return 1; }' }];
  const clipped = JSON.stringify({ ...findings, edits }).slice(0, -1) + ', "suggestedComplexity": {"scope":"One';
  global.fetch.mockResolvedValueOnce(answer(clipped, 'MAX_TOKENS'));
  const result = await generateReview(scheduler, gemini);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(result.improvedCode).toContain('worker_count() { return 1; }');
  expect(result.suggestedComplexity).toBeUndefined();
});
