jest.mock('../src/services/staticAnalysis', () => {
  const real = jest.requireActual('../src/services/staticAnalysis');
  return { ...real, analyzeStatic: jest.fn(real.analyzeStatic) };
});
const { analyzeStatic } = require('../src/services/staticAnalysis');
const { generateReview } = require('../src/services/aiReviewService');
const generateSuggestedCode = require('../src/services/suggestedCode');

const sourceCode = 'function same(value) { return value == 1; }';
const fixed = 'function same(value) { return value === 1; }';
const unsafe = 'function same(value) { return eval(value); }';
const review = { language: 'javascript', sourceCode, issues: [{ type: 'bug', severity: 'medium',
  title: 'Loose equality', line: 1, explanation: 'Coercion', suggestion: 'Use strict equality.' }] };
const block = code => '```js\n' + code + '\n```';
const sourceScans = () => analyzeStatic.mock.calls.filter(([, code]) => code === sourceCode).length;
beforeEach(() => analyzeStatic.mockClear());

test('initial review and recovery share a single original analysis without dropping candidate checks', async () => {
  const provider = { complete: jest.fn().mockResolvedValueOnce(JSON.stringify({ summary: 'Review', issues: [], improvedCode: unsafe }))
    .mockResolvedValueOnce(block(fixed)) };
  const result = await generateReview(review, provider);
  expect(result.improvedCode).toBe(fixed);
  expect(sourceScans()).toBe(1);
  expect(analyzeStatic.mock.calls.map(([, code]) => code)).toEqual([sourceCode, unsafe, fixed]);
  expect(provider.complete).toHaveBeenCalledTimes(2);
});

test('on-demand suggestion validates retry using one request-local original scan', async () => {
  const provider = { complete: jest.fn().mockResolvedValueOnce(block(unsafe))
    .mockResolvedValueOnce(JSON.stringify({ edits: [{ before: sourceCode, after: fixed }] })) };
  expect((await generateSuggestedCode(review, provider)).improvedCode).toBe(fixed);
  expect(sourceScans()).toBe(1);
  expect(analyzeStatic.mock.calls.map(([, code]) => code)).toEqual([sourceCode, unsafe, fixed]);
  // A future independent request must not reuse user code or a previous result.
  await generateSuggestedCode(review, { complete: async () => block(fixed) });
  expect(sourceScans()).toBe(2);
});
