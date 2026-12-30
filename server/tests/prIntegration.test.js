process.env.JWT_SECRET = 'pr-automation-test-secret';
const request = require('supertest');
jest.mock('../src/models/PrIntegration', () => ({
  findById: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn(),
}));
jest.mock('../src/models/GuestQuota', () => ({ findById: jest.fn(), updateOne: jest.fn() }));
jest.mock('../src/services/aiReviewService', () => ({ generateReview: jest.fn() }));
jest.mock('../src/models/Review', () => ({ create: jest.fn() }));
const app = require('../src/app');
const Model = require('../src/models/PrIntegration');
const Quota = require('../src/models/GuestQuota');
const Review = require('../src/models/Review');
const policy = require('../src/services/prReviewPolicy');
const { generateReview } = require('../src/services/aiReviewService');
const { generateToken } = require('../src/utils/token');
const userId = '507f1f77bcf86cd799439011';
const jwt = generateToken(userId);
const token = policy.createToken();
const repo = 'octocat/reviewer';
const input = { repository: repo, path: 'src/main.js', pullNumber: 4, headSha: 'a'.repeat(40),
  sourceCode: 'function add(a,b) { return a-b; }\nfunction same(x) { return x == 1; }', changedLines: [2] };
const finding = { type: 'style', severity: 'low', line: 2, title: 'Loose equality', explanation: 'Type coercion.', suggestion: 'Use strict equality.', ruleId: 'eqeqeq', source: 'static' };
const review = { staticAnalysis: { status: 'completed' }, issues: [finding, { ...finding, line: 1, source: 'ai' }, { ...finding, line: null }], improvedCode: 'do not return this' };
let record, counts;
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.PR_REVIEW_DAILY_BUDGET;
  record = { _id: userId, repository: repo, tokenHash: policy.tokenHash(token), createdAt: new Date(), lastUsedAt: null };
  counts = new Map();
  Model.findOne.mockImplementation(filter => ({ lean: async () => record && filter.repository === record.repository && filter.tokenHash === record.tokenHash ? record : null }));
  Model.findById.mockImplementation(id => ({ lean: async () => record && id === record._id ? record : null }));
  Model.findOneAndUpdate.mockImplementation(async (filter, update) => (record = { _id: filter._id, ...update.$set }));
  Model.deleteOne.mockImplementation(async () => { record = null; });
  Model.updateOne.mockImplementation(async () => ({ modifiedCount: 1 }));
  Quota.findById.mockImplementation(id => ({ lean: async () => ({ count: counts.get(id) || 0 }) }));
  Quota.updateOne.mockImplementation(async (filter, update, options) => {
    const has = counts.has(filter._id);
    const count = counts.get(filter._id) || 0;
    if (has && (filter.count.$lt === undefined || count < filter.count.$lt) && (filter.count.$gt === undefined || count > filter.count.$gt)) {
      counts.set(filter._id, count + update.$inc.count); return { modifiedCount: 1 };
    }
    if (has && options?.upsert) throw Object.assign(new Error('duplicate'), { code: 11000 });
    if (options?.upsert) { counts.set(filter._id, update.$inc.count); return { upsertedCount: 1 }; }
    return { modifiedCount: 0 };
  });
  generateReview.mockResolvedValue(review);
});
afterEach(() => delete process.env.PR_REVIEW_DAILY_BUDGET);
const manage = (method = 'get') => request(app)[method]('/api/github/automation').set('Authorization', 'Bearer ' + jwt);
const run = (body = input, secret = token) => request(app).post('/api/github/pull-review').set('Authorization', 'Bearer ' + secret).send(body);

test('setup requires a JWT and affirmative consent; returns raw token only on creation', async () => {
  expect((await request(app).get('/api/github/automation')).status).toBe(401);
  expect((await manage('post').send({ repository: repo })).status).toBe(400);
  const response = await manage('post').send({ repository: 'https://github.com/Octocat/Reviewer.git', consent:true });
  expect(response.status).toBe(201);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.data.integration.repository).toBe(repo);
  expect(policy.isReviewToken(response.body.data.token)).toBe(true);
  expect(record.tokenHash).toBe(policy.tokenHash(response.body.data.token));
  expect(JSON.stringify(record)).not.toContain(response.body.data.token);
  const status = await manage();
  expect(status.status).toBe(200);
  expect(status.body.data).not.toHaveProperty('token');
  expect(status.body.data.integration).not.toHaveProperty('tokenHash');
  expect(status.body.data.allowance).toMatchObject({ limit:10, remaining:10, maxFilesPerRun:3 });
});

test('returns only changed-line findings with provenance and spends one attempt', async () => {
  const response = await run();
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual({analysis:'completed', issues:[finding], omittedFindings:2});
  expect(generateReview).toHaveBeenCalledWith({language:'javascript', sourceCode:input.sourceCode, singleAttempt:true, changedLines:[2]});
  expect(Review.create).not.toHaveBeenCalled();
  expect(Model.updateOne).toHaveBeenCalledTimes(1);
  expect((await manage()).body.data.allowance.remaining).toBe(9);
});

test('invalid, mismatched and revoked tokens spend no model calls', async () => {
  expect((await run(input,jwt)).status).toBe(401);
  expect((await run({...input,repository:'other/repo'})).status).toBe(401);
  const rotated = await manage('post').send({repository:repo,consent:true});
  expect((await run()).status).toBe(401);
  expect((await manage('delete')).status).toBe(200);
  expect((await run(input,rotated.body.data.token)).status).toBe(401);
  expect(generateReview).not.toHaveBeenCalled();
});

test('validates path, source size, numbers and changed lines before AI', async () => {
  for (const data of [{...input,path:'../file.js'},{...input,path:'.env.js'},{...input,path:'dist/file.js'}, {...input,path:'file.constructor'}, {...input,changedLines:[0]}, {...input,changedLines:[3]}, {...input,changedLines:['2']}, {...input,headSha:['a'.repeat(40)]}]) {
    expect((await run(data)).status).toBe(400);
  }
  expect((await run({...input,sourceCode:'a'.repeat(12001)})).status).toBe(413);
  expect(generateReview).not.toHaveBeenCalled();
});

test('site-wide daily budget holds under concurrent calls and AI failures count', async () => {
  process.env.PR_REVIEW_DAILY_BUDGET = '2';
  generateReview.mockRejectedValueOnce(new Error('provider outage'));
  const responses = await Promise.all(Array.from({length:5}, () => run()));
  expect(responses.filter(r => r.status === 200)).toHaveLength(1);
  expect(responses.filter(r => r.status === 502)).toHaveLength(1);
  expect(responses.filter(r => r.status === 429)).toHaveLength(3);
  expect(generateReview).toHaveBeenCalledTimes(2);
  expect((await manage()).body.data.allowance.remaining).toBe(0);
});

test('per-account daily limit and time scopes do not reset on token rotation', async () => {
  for(let i=0;i<10;i++) expect((await run()).status).toBe(200);
  const rotated = await manage('post').send({repository:repo,consent:true});
  expect((await run(input,rotated.body.data.token)).status).toBe(429);
  expect(generateReview).toHaveBeenCalledTimes(10);
  expect(policy.quotaScope(userId,new Date('2026-12-29T23:59:59Z')).user)
    .not.toBe(policy.quotaScope(userId,new Date('2026-12-30T00:00:00Z')).user);
});

test('automatic PR review accounts for capped static observations in the omitted count', async () => {
  generateReview.mockResolvedValueOnce({...review,staticAnalysis:{status:'completed',truncated:true,totalFindings:29,reportedFindings:24}});
  const response=await run();
  expect(response.status).toBe(200);
  expect(response.body.data.omittedFindings).toBe(7);
});
