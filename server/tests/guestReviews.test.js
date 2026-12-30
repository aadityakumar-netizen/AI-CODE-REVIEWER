process.env.JWT_SECRET = 'guest-test-secret';
const request = require('supertest');

jest.mock('../src/services/aiReviewService', () => ({ generateReview: jest.fn() }));
jest.mock('../src/models/Review', () => ({ create: jest.fn() }));
jest.mock('../src/models/GuestQuota', () => ({
  findById: jest.fn(),
  updateOne: jest.fn(),
}));

const app = require('../src/app');
const GuestQuota = require('../src/models/GuestQuota');
const Review = require('../src/models/Review');
const { generateReview } = require('../src/services/aiReviewService');
const { scope, reserveBucket } = require('../src/services/guestAllowance');
const { generateToken } = require('../src/utils/token');
const ReviewError = require('../src/services/reviewError');

const input = { language: 'javascript', sourceCode: 'function add(a, b) { return a - b; }' };
const findings = {
  summary: 'Subtraction instead of addition.', issues: [],
  strengths: [], improvedCode: 'function add(a, b) { return a + b; }',
  score: 80, scoreBreakdown: { correctness: 80, security: 80, performance: 80, maintainability: 80, quality: 80 },
};
let records;

beforeEach(() => {
  delete process.env.VERCEL;
  delete process.env.GUEST_DAILY_BUDGET;
  jest.clearAllMocks();
  records = new Map();
  GuestQuota.findById.mockImplementation(id => ({ lean: async () => records.get(id) }));
  // Model the unique _id + conditional atomic update semantics of MongoDB.
  GuestQuota.updateOne.mockImplementation(async (filter, update, options = {}) => {
    const current = records.get(filter._id);
    if (current && (filter.count.$lt === undefined || current.count < filter.count.$lt) &&
        (filter.count.$gt === undefined || current.count > filter.count.$gt)) {
      records.set(filter._id, { ...current, count: current.count + update.$inc.count });
      return { modifiedCount: 1 };
    }
    if (options.upsert && current) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    if (options.upsert) {
      records.set(filter._id, { count: update.$inc.count, expiresAt: update.$setOnInsert.expiresAt });
      return { upsertedCount: 1 };
    }
    return { modifiedCount: 0 };
  });
  generateReview.mockResolvedValue(findings);
  Review.create.mockImplementation(async review => ({ ...review, _id: 'saved' }));
});

afterEach(() => {
  delete process.env.VERCEL;
  delete process.env.GUEST_DAILY_BUDGET;
});

const guest = () => request(app).post('/api/guest-reviews').send(input);

test('guest gets an actual structured result without a database review or user id', async () => {
  const initial = await request(app).get('/api/guest-reviews/allowance');
  expect(initial.body.data).toMatchObject({ limit: 3, remaining: 3, available: true });
  const res = await guest();
  expect(res.status).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body.data).toMatchObject({ ...input, ...findings, guest: true });
  expect(res.body.data).not.toHaveProperty('_id');
  expect(Review.create).not.toHaveBeenCalled();
  expect(generateReview).toHaveBeenCalledWith({ ...input, singleAttempt: true });
  expect((await request(app).get('/api/guest-reviews/allowance')).body.data.remaining).toBe(2);
});

test('concurrent requests permit only three AI attempts even on the same day', async () => {
  const attempts = await Promise.all(Array.from({ length: 7 }, guest));
  expect(attempts.filter(res => res.status === 200)).toHaveLength(3);
  expect(attempts.filter(res => res.status === 429)).toHaveLength(4);
  expect(generateReview).toHaveBeenCalledTimes(3);
  const blocked = attempts.find(res => res.status === 429);
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  expect(blocked.body.allowance.reason).toBe('network');
});

test('site-wide budget holds across different Vercel IPs and concurrent requests', async () => {
  process.env.VERCEL = '1';
  process.env.GUEST_DAILY_BUDGET = '2';
  const attempts = await Promise.all(Array.from({ length: 5 }, (_, index) =>
    guest().set('x-vercel-forwarded-for', '192.0.2.' + (index + 1))));
  expect(attempts.filter(res => res.status === 200)).toHaveLength(2);
  expect(attempts.filter(res => res.status === 429)).toHaveLength(3);
  expect(generateReview).toHaveBeenCalledTimes(2);
});

test('caller-supplied forwarding headers do not change local identity', async () => {
  for (let i = 0; i < 3; i++) {
    expect((await guest().set('x-vercel-forwarded-for', '192.0.2.' + i)).status).toBe(200);
  }
  expect((await guest().set('x-forwarded-for', '192.0.2.100')).status).toBe(429);
  expect(generateReview).toHaveBeenCalledTimes(3);
});

test('quota resets at UTC midnight and IPv6 addresses in the same subnet share a hashed key', () => {
  process.env.VERCEL = '1';
  const req = ip => ({ get: () => ip });
  const before = scope(req('2001:db8:1234:5600::1'), new Date('2026-12-29T23:59:59Z'));
  const same = scope(req('2001:db8:1234:5600::2'), new Date('2026-12-29T23:59:59Z'));
  const after = scope(req('2001:db8:1234:5600::1'), new Date('2026-12-30T00:00:00Z'));
  expect(before.networkId).toBe(same.networkId);
  expect(before.networkId).not.toContain('2001:db8');
  expect(before.resetAt.toISOString()).toBe('2026-12-30T00:00:00.000Z');
  expect(after.networkId).not.toBe(before.networkId);
  expect(after.globalId).not.toBe(before.globalId);
});

test('conditional upsert falls back to update-only after duplicate insert race', async () => {
  GuestQuota.updateOne.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: 11000 }))
    .mockResolvedValueOnce({ modifiedCount: 1 });
  expect(await reserveBucket('key', 3, new Date())).toBe(true);
  expect(GuestQuota.updateOne.mock.calls[1]).toHaveLength(2);
});

test('invalid input or oversize code does not spend quota or invoke AI', async () => {
  expect((await request(app).post('/api/guest-reviews').send({language:'javascript'})).status).toBe(400);
  expect((await request(app).post('/api/guest-reviews').send({ ...input, sourceCode: 'x'.repeat(6001) })).status).toBe(413);
  expect((await request(app).post('/api/guest-reviews').send({ ...input, sourceCode: 'let x = 1;\n'.repeat(181) })).status).toBe(413);
  expect(generateReview).not.toHaveBeenCalled();
  expect(GuestQuota.updateOne).not.toHaveBeenCalled();
});

test('guest AI failure still charges an attempt, preventing unlimited retries', async () => {
  generateReview.mockRejectedValueOnce(new ReviewError('The AI service is temporarily unavailable.', 503));
  expect((await guest()).status).toBe(503);
  expect((await request(app).get('/api/guest-reviews/allowance')).body.data.remaining).toBe(2);
});

test('quota database failure, disabled feature and missing Vercel IP fail closed', async () => {
  GuestQuota.findById.mockImplementationOnce(() => ({ lean: async () => { throw new Error('DB offline'); } }));
  expect((await guest()).status).toBe(503);
  process.env.GUEST_DAILY_BUDGET = '0';
  expect((await guest()).status).toBe(503);
  process.env.VERCEL = '1';
  expect((await guest()).status).toBe(503);
  expect(generateReview).not.toHaveBeenCalled();
});

test('protected history, creation, suggestions and GitHub import remain protected; registered creation keeps persistence', async () => {
  for (const res of await Promise.all([
    request(app).post('/api/reviews').send(input),
    request(app).get('/api/reviews'),
    request(app).post('/api/reviews/507f1f77bcf86cd799439011/suggested-code'),
    request(app).get('/api/github/repository'),
  ])) expect(res.status).toBe(401);
  const token = generateToken('507f1f77bcf86cd799439011');
  const saved = await request(app).post('/api/reviews').set('Authorization', 'Bearer ' + token).send(input);
  expect(saved.status).toBe(201);
  expect(Review.create).toHaveBeenCalledWith(expect.objectContaining({ user: '507f1f77bcf86cd799439011' }));
  expect(generateReview).toHaveBeenCalledWith(input);
});
