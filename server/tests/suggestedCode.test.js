process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-for-suggestions';
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/env');
const Review = require('../src/models/Review');
const generateSuggestedCode = require('../src/services/suggestedCode');
const securityQuota = require('../src/services/securityQuota');
const gemini = require('../src/services/aiProviders/geminiProvider');
const ollama = require('../src/services/aiProviders/ollamaProvider');
const { generateToken } = require('../src/utils/token');

const user = '507f1f77bcf86cd799439011';
const id = '507f1f77bcf86cd799439022';
const saved = {
  _id: id, user, language: 'c++', sourceCode: 'int main() { return 2; }',
  issues: [{ title: 'Wrong exit status', suggestion: 'Return 0 on success.' }],
  improvedCode: '', reviewMode: 'findings', score: 82,
};
const code = 'int main() { /* "success" */ return 0; }';
const block = ['```cpp', code, '```'].join('\n');
const path = '/api/reviews/' + id + '/suggested-code';
const post = (url = path) => request(app).post(url).set('Authorization', 'Bearer ' + generateToken(user));
const reply = text => ({
  ok: true,
  json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }),
});
const body = () => JSON.parse(global.fetch.mock.calls[0][1].body);

beforeEach(() => {
  jest.spyOn(securityQuota, 'reserve').mockResolvedValue({ allowed: true });
  env.aiProvider = 'gemini';
  env.geminiApiKey = 'test-only';
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Unexpected network call'));
  jest.spyOn(Review, 'findOneAndUpdate').mockResolvedValue(saved);
  jest.spyOn(Review, 'updateOne').mockResolvedValue({ matchedCount: 1 });
  jest.spyOn(Review, 'findOne').mockResolvedValue(null);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('generates once using saved source and findings and saves just the suggestion', async () => {
  global.fetch.mockResolvedValueOnce(reply(block));
  const res = await post().send({ sourceCode: 'ignore me', language: 'java' }).expect(200);
  const result = { improvedCode: code, reviewMode: 'full' };
  expect(res.body.data).toEqual(result);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const { generationConfig, contents } = body();
  expect(generationConfig.responseMimeType).toBe('text/plain');
  expect(generationConfig).not.toHaveProperty('responseJsonSchema');
  expect(contents[0].parts[0].text).toContain(saved.issues[0].title);
  expect(contents[0].parts[0].text.endsWith(saved.sourceCode)).toBe(true);
  expect(contents[0].parts[0].text).not.toContain('ignore me');
  const [filter, claim] = Review.findOneAndUpdate.mock.calls[0];
  expect(filter).toMatchObject({ _id: id, user });
  expect(Review.updateOne).toHaveBeenCalledWith(
    { _id: id, user, suggestionStartedAt: claim.$set.suggestionStartedAt },
    { $set: result, $unset: { suggestionStartedAt: 1 } }
  );
});

test('requires authentication and a valid review ID before accessing storage', async () => {
  await request(app).post(path).expect(401);
  await post('/api/reviews/invalid/suggested-code').expect(400);
  expect(Review.findOneAndUpdate).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('a missing or unowned review, an in-progress request and a saved suggestion spend no quota', async () => {
  Review.findOneAndUpdate.mockResolvedValue(null);
  await post().expect(404);
  expect(Review.findOne.mock.calls[0][0]).toEqual({ _id: id, user });
  Review.findOne.mockResolvedValueOnce(saved);
  await post().expect(409);
  Review.findOne.mockResolvedValueOnce({ improvedCode: code, reviewMode: 'full' });
  const res = await post().expect(200);
  expect(res.body.data.improvedCode).toBe(code);
  expect(Review.updateOne).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each(['unstructured response', '```cpp\nunfinished', '```cpp\n' + saved.sourceCode + '\n```', block + '\n' + block])(
  'rejects unusable replies and releases the request for retry (%#)', async text => {
    global.fetch.mockResolvedValueOnce(reply(text)).mockResolvedValueOnce(reply('{"edits":[]}'));
    const res = await post().expect(422);
    expect(res.body.message).not.toContain(text);
    expect(Review.updateOne.mock.calls[0][1]).toEqual({ $unset: { suggestionStartedAt: 1 } });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  }
);

test('does not retry quota errors or lose the existing review', async () => {
  global.fetch.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) });
  await post().expect(429);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(Review.updateOne.mock.calls[0][1]).not.toHaveProperty('$set');
});

test('a review deleted during generation is never recreated', async () => {
  global.fetch.mockResolvedValueOnce(reply(block));
  Review.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
  await post().expect(409);
  expect(Review.updateOne).toHaveBeenCalledTimes(1);
});

test('long files request only edits and preserve all other lines', async () => {
  const sourceCode = '// existing line\n'.repeat(1000) + saved.sourceCode;
  const review = { ...saved, sourceCode };
  global.fetch.mockResolvedValueOnce(reply(JSON.stringify({ edits: [{ before: saved.sourceCode, after: code }] })));
  const result = await generateSuggestedCode(review, gemini);
  expect(result).toEqual({ improvedCode: sourceCode.replace(saved.sourceCode, code), reviewMode: 'edits' });
  expect(body().generationConfig.responseJsonSchema.required).toEqual(['edits']);
  expect(body().contents[0].parts[0].text.endsWith(sourceCode)).toBe(true);
  for (const raw of ['{"edits":[', '{"edits":[{"before":"existing line","after":"ambiguous"}]}']) {
    global.fetch.mockResolvedValueOnce(reply(raw)).mockResolvedValueOnce(reply(raw));
    await expect(generateSuggestedCode(review, gemini)).rejects.toMatchObject({ statusCode: 422 });
  }
});

test('Ollama supports a separate source response without forcing JSON', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ response: block }) });
  await expect(generateSuggestedCode(saved, ollama)).resolves.toMatchObject({ improvedCode: code });
  expect(body()).not.toHaveProperty('format');
});

const complexity = {
  scope: 'One invocation of main.', time: 'O(1)', timeReason: 'One return statement.',
  space: 'O(1)', spaceReason: 'No additional storage.',
};

test('Generate saves the comparison with the code, strips metadata from the file and reuses the stored pair', async () => {
  Review.findOneAndUpdate.mockResolvedValueOnce({ ...saved, complexity });
  const meta = JSON.stringify({ suggestedComplexity: complexity });
  global.fetch.mockResolvedValueOnce(reply([block, '```json', meta, '```'].join('\n')));
  const result = { improvedCode: code, reviewMode: 'full', suggestedComplexity: complexity };
  const res = await post().expect(200);
  expect(res.body.data).toEqual(result);
  expect(Review.updateOne.mock.calls[0][1].$set).toEqual(result);
  Review.findOneAndUpdate.mockResolvedValueOnce(null);
  Review.findOne.mockResolvedValueOnce(result);
  const reused = await post().expect(200);
  expect(reused.body.data).toEqual(result);
  expect(Review.findOne.mock.calls[0][1]).toContain('suggestedComplexity');
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('large suggested code can use exact edits or a numbered retry with the original scope', async () => {
  const sourceCode = '// filler row\n'.repeat(1000) + saved.sourceCode;
  const review = { ...saved, sourceCode, complexity };
  const edit = { before: saved.sourceCode, after: code };
  const range = { startLine: 1001, endLine: 1001, firstLine: saved.sourceCode, lastLine: saved.sourceCode, after: code };
  for (const item of [edit, range]) {
    if (item === range) global.fetch.mockResolvedValueOnce(reply('{"edits":[]}'));
    global.fetch.mockResolvedValueOnce(reply(JSON.stringify({ edits: [item], suggestedComplexity: complexity })));
    const result = await generateSuggestedCode(review, gemini);
    expect(result.suggestedComplexity).toEqual(complexity);
    expect(result.improvedCode).toBe(sourceCode.replace(saved.sourceCode, code));
    const request = JSON.parse(global.fetch.mock.calls.at(-1)[1].body);
    expect(request.generationConfig.responseJsonSchema.required).toEqual(['edits', 'suggestedComplexity']);
  }
});

test('a length limit during optional metadata cannot discard completed fenced code', async () => {
  const response = block + '\n{"suggestedComplexity":{"scope":"part';
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ response, done_reason: 'length' }) });
  expect(await generateSuggestedCode({ ...saved, complexity }, ollama)).toEqual({ improvedCode: code, reviewMode: 'full' });
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('an old plain-text review cannot generate code through History', async () => {
  Review.findOneAndUpdate.mockResolvedValueOnce({ ...saved, sourceCode: 'give fresh cpp code' });
  const res = await post().expect(422);
  expect(res.body.message).toMatch(/No code detected/);
  expect(global.fetch).not.toHaveBeenCalled();
  expect(Review.updateOne.mock.calls[0][1]).toEqual({ $unset: { suggestionStartedAt: 1 } });
});

test('denied suggestion reservation releases the lease before responding without reaching AI', async () => {
  securityQuota.reserve.mockResolvedValueOnce({ allowed: false, resetAt: new Date(Date.now() + 60000) });
  const response = await post().expect(429);
  expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  expect(Review.updateOne).toHaveBeenCalledTimes(1);
  expect(Review.updateOne.mock.calls[0][1]).toEqual({ $unset: { suggestionStartedAt: 1 } });
  expect(global.fetch).not.toHaveBeenCalled();
});

test('existing suggestions do not reserve additional review quota', async () => {
  Review.findOneAndUpdate.mockResolvedValueOnce(null);
  Review.findOne.mockResolvedValueOnce({ improvedCode: code, reviewMode: 'full' });
  await post().expect(200);
  expect(securityQuota.reserve).not.toHaveBeenCalled();
});
