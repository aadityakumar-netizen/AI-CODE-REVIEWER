process.env.JWT_SECRET = 'history-test-secret';
const request = require('supertest');
jest.mock('../src/models/Review', () => ({ aggregate: jest.fn(), countDocuments: jest.fn(), findOne: jest.fn() }));
const Review = require('../src/models/Review');
const { generateToken } = require('../src/utils/token');
const app = require('../src/app');
const { HISTORY_FIELDS, parseHistoryParams, historyFilter, historyPipeline } = require('../src/services/historyQuery');
const account = '507f1f77bcf86cd799439011';
const selected = '507f1f77bcf86cd799439022';
const auth = () => request(app).get('/api/reviews/history').set('Authorization', 'Bearer ' + generateToken(account));
let aggregate, metadata;

beforeEach(() => {
  jest.clearAllMocks();
  aggregate = { exec: jest.fn().mockResolvedValue([{ _id: selected, language: 'c++', score: 90 }]) };
  metadata = { select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({ _id: selected, language: 'c++' }) };
  Review.aggregate.mockReturnValue(aggregate);
  Review.countDocuments.mockResolvedValue(250);
  Review.findOne.mockReturnValue(metadata);
});

test('requires account authentication and rejects dangerous or oversized queries before database access', async () => {
  await request(app).get('/api/reviews/history').expect(401);
  for (const query of [
    { limit: '51' }, { page: '-1' }, { page: '1e3' }, { page: '9007199254740993' },
    { sort: 'arbitrary' }, { language: 'invalid' }, { severity: 'x' },
    { query: 'a'.repeat(201) }, { query: ['abc', 'def'] }, { include: 'not-an-id' },
  ]) await auth().query(query).expect(400);
  expect(Review.aggregate).not.toHaveBeenCalled();
  expect(Review.countDocuments).not.toHaveBeenCalled();
});

test('bounds default pages and projects only list metadata; counts the account once', async () => {
  const response = await auth().query({ page: 2, user: 'another-account' }).expect(200);
  const pipeline = Review.aggregate.mock.calls[0][0];
  expect(String(pipeline[0].$match.user)).toBe(account);
  expect(pipeline.slice(1, 4)).toEqual([{ $sort: { createdAt: -1, _id: -1 } }, { $skip: 12 }, { $limit: 12 }]);
  const projection = pipeline.at(-1).$project;
  expect(Object.keys(projection)).toEqual(HISTORY_FIELDS.split(' '));
  expect(projection).not.toHaveProperty('sourceCode');
  expect(projection).not.toHaveProperty('improvedCode');
  expect(projection).not.toHaveProperty('issues.explanation');
  expect(Review.countDocuments).toHaveBeenCalledTimes(1);
  expect(response.headers['cache-control']).toBe('private, no-store');
  expect(response.body).toMatchObject({ total: 250, matching: 250, nextPage: 3, included: null });
});

test('filters/search count the entire account, search is literal, and deep-linked selection stays account-scoped', async () => {
  Review.countDocuments.mockResolvedValueOnce(250).mockResolvedValueOnce(13);
  const response = await auth().query({ page: 2, query: 'C++ [x] high', language: 'c++', severity: 'priority', sort: 'highest', include: selected }).expect(200);
  const pipeline = Review.aggregate.mock.calls[0][0];
  const match = pipeline[0].$match;
  expect(match.language).toBe('c++');
  expect(match['issues.severity']).toEqual({ $in: ['high', 'critical'] });
  expect(match.$and).toHaveLength(3);
  const regex = match.$and[0].$or[0].language;
  expect(regex.test('C++')).toBe(true);
  expect(regex.test('CCCC')).toBe(false);
  expect(match.$and[1].$or[1].summary.test('[X]')).toBe(true);
  expect(match.$and[1].$or[1].summary.test('X')).toBe(false);
  expect(pipeline.find(stage => stage.$sort).$sort).toEqual({ numericScore: -1, score: -1, createdAt: -1, _id: -1 });
  expect(Review.countDocuments.mock.calls[1][0]).toEqual(match);
  expect(String(Review.findOne.mock.calls[0][0].user)).toBe(account);
  expect(Review.findOne.mock.calls[0][0]._id).toBe(selected);
  expect(metadata.select).toHaveBeenCalledWith(HISTORY_FIELDS);
  expect(response.body).toMatchObject({ total: 250, matching: 13, nextPage: null, included: { _id: selected } });
});

test('sorts and filters preserve legacy missing-score and empty-findings semantics', () => {
  const params = parseHistoryParams({ sort: 'lowest', severity: 'clean', limit: '50', query: 'other' });
  const filter = historyFilter(account, params);
  expect(filter['issues.0']).toEqual({ $exists: false });
  expect(filter.$and[0].$or.at(-1).language.$nin).toContain('javascript');
  const pipeline = historyPipeline(filter, params);
  expect(pipeline.find(stage => stage.$addFields).$addFields.numericScore).toEqual({ $isNumber: '$score' });
  expect(pipeline.find(stage => stage.$sort).$sort.numericScore).toBe(-1);
  expect(pipeline.find(stage => stage.$sort).$sort.score).toBe(1);
  expect(historyPipeline({}, parseHistoryParams({ sort: 'oldest' }))[1]).toEqual({ $sort: { createdAt: 1, _id: 1 } });
  expect(historyFilter(account, parseHistoryParams({ severity: 'findings' }))['issues.0']).toEqual({ $exists: true });
});

test('an unknown or unowned included selection does not disclose a document', async () => {
  metadata.lean.mockResolvedValue(null);
  const response = await auth().query({ include: selected }).expect(200);
  expect(response.body.included).toBeNull();
  expect(String(Review.findOne.mock.calls[0][0].user)).toBe(account);
});

test('storage errors report an actionable failure rather than empty history or internal details', async () => {
  aggregate.exec.mockRejectedValue(new Error('PRIVATE query data'));
  const response = await auth().expect(503);
  expect(response.body.success).toBe(false);
  expect(response.body.message).toMatch(/retry/i);
  expect(JSON.stringify(response.body)).not.toContain('PRIVATE');
});
