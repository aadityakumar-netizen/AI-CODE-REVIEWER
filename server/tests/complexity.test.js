const { generateReview } = require('../src/services/aiReviewService');
const { reviewSchema } = require('../src/services/reviewFormat');
const normalizeComplexity = require('../src/utils/normalizeComplexity');
const Review = require('../src/models/Review');

const sourceCode = 'function total(values) { return values.reduce((x, y) => x + y, 0); }';
const input = { language: 'javascript', sourceCode };
const analysis = {
  scope: 'One call to total with n numbers.',
  time: 'O(n)',
  timeReason: 'The reduction visits each number once.',
  space: 'O(1)',
  spaceReason: 'Only the running sum is retained.',
  optimization: null,
};
const report = { summary: 'A single pass.', issues: [], strengths: ['Clear intent'] };
const providerFor = (...replies) => ({
  complete: jest.fn(async () => {
    const reply = replies.shift();
    if (reply === undefined) throw new Error('Unexpected AI call');
    return typeof reply === 'string' ? reply : JSON.stringify(reply);
  }),
});

test.each(['full', 'edits', 'findings'])('requests explanations and nullable bounds in %s mode', mode => {
  const schema = reviewSchema(mode);
  expect(schema.required).toContain('complexity');
  expect(schema.properties.complexity.required).toEqual(Object.keys(analysis));
  for (const key of ['time', 'space', 'optimization']) {
    expect(schema.properties.complexity.properties[key].type).toEqual(['string', 'null']);
  }
});

test('code-only requests do not repeat the analysis', () => {
  for (const mode of ['editsOnly', 'lineEdits']) expect(reviewSchema(mode).required).toEqual(['edits']);
});

test('saves the analysis for a clean review in one call without changing scores or legacy records', async () => {
  const provider = providerFor({ ...report, complexity: { ...analysis, score: 11 }, improvedCode: sourceCode });
  const result = await generateReview(input, provider);
  expect(provider.complete).toHaveBeenCalledTimes(1);
  const [prompt] = provider.complete.mock.calls[0];
  expect(prompt).toContain('worst-case time');
  expect(prompt).toContain('auxiliary space');
  expect(prompt).toContain('call stack');
  expect(result.score).toBe(100);
  expect(result.complexity).toEqual(analysis);
  const fields = { ...input, ...result, user: '507f1f77bcf86cd799439011' };
  const stored = new Review(fields);
  await stored.validate();
  expect(stored.toJSON().complexity).toEqual(analysis);
  expect(new Review({ ...fields, complexity: undefined }).toJSON()).not.toHaveProperty('complexity');
});

test('keeps the estimate for the original file across the code recovery request', async () => {
  const issue = { type: 'style', severity: 'low', line: 1, title: 'Naming',
    explanation: 'The accumulator has a short name.', suggestion: 'Rename x to sum.' };
  const findings = { ...report, issues: [issue], complexity: analysis };
  const broken = JSON.stringify(findings).slice(0, -1) + ', "improvedCode": "unfinished';
  const fixed = sourceCode.replaceAll('x', 'sum');
  const provider = providerFor(broken, ['```js', fixed, '```'].join('\n'));
  const result = await generateReview(input, provider);
  expect(result).toMatchObject({ complexity: analysis, improvedCode: fixed });
  expect(provider.complete).toHaveBeenCalledTimes(2);
});

test('compact recovery can still return an estimate and does not start a third request', async () => {
  const provider = providerFor('{"summary":', { ...report, complexity: analysis, edits: [] });
  const large = { ...input, sourceCode: '// row\n'.repeat(210) + sourceCode };
  const result = await generateReview(large, provider);
  expect(provider.complete.mock.calls.map(([, opts]) => opts.mode)).toEqual(['edits', 'findings']);
  expect(result.complexity).toEqual(analysis);
});

test('unknown and partial estimates keep their explanations and do not invent a bound', () => {
  const uncertain = { ...analysis, time: null, timeReason: 'The cost of lookup is unknown.' };
  expect(normalizeComplexity(uncertain)).toEqual(uncertain);
  expect(normalizeComplexity({ ...analysis, space: {}, optimization: ['bad'] }))
    .toEqual({ ...analysis, space: null, spaceReason: null });
  expect(normalizeComplexity({ ...analysis, timeReason: '' }).time).toBeNull();
});

test('accepts common and multi-variable Big O forms and discards non-expressions', () => {
  for (const time of ['O(n²)', 'O(n^2)', 'O(2^n)', 'O(n log n)', 'O((V + E) log V)', 'O(n!)', 'O(√n)']) {
    expect(normalizeComplexity({ ...analysis, time }).time).toBe(time);
  }
  for (const time of ['O()', 'O(?)', 'O(unknown)', 'O(n) or O(m)', 'O(log(n)', 'O(<img>)', 'fast', 42]) {
    expect(normalizeComplexity({ ...analysis, time }).time).toBeNull();
  }
});

test('missing, malformed or truncated complexity never discards completed findings', async () => {
  for (const reply of [
    report, { ...report, complexity: 'O(n)' }, { ...report, complexity: { ...analysis, scope: 'x'.repeat(501) } },
    JSON.stringify(report).slice(0, -1) + ', "complexity": {"scope":"Bad',
  ]) {
    const provider = providerFor(reply);
    const result = await generateReview(input, provider);
    expect(result.complexity).toBeUndefined();
    expect(result).toMatchObject({ ...report, score: 100 });
    expect(provider.complete).toHaveBeenCalledTimes(1);
  }
});
