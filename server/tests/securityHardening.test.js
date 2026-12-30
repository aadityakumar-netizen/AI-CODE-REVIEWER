process.env.JWT_SECRET = 'security-test-secret';
const request = require('supertest');
const bcrypt = require('bcryptjs');
jest.mock('../src/models/GuestQuota', () => ({ updateOne: jest.fn() }));
jest.mock('../src/models/User', () => ({ findOne: jest.fn(), create: jest.fn(), findById: jest.fn() }));
jest.mock('../src/models/Review', () => ({ create: jest.fn() }));
jest.mock('../src/services/aiReviewService', () => ({ generateReview: jest.fn() }));

const app = require('../src/app');
const Quota = require('../src/models/GuestQuota');
const User = require('../src/models/User');
const Review = require('../src/models/Review');
const { generateReview } = require('../src/services/aiReviewService');
const { generateToken, verifyToken } = require('../src/utils/token');
const { scopes } = require('../src/services/securityQuota');
const account = '507f1f77bcf86cd799439011';
const email = 'someone@example.com';
const password = 'a-long-example-passphrase';
const signed = generateToken(account);
const code = { language: 'javascript', sourceCode: 'function add(a,b){ return a+b; }' };
const findings = { summary: 'Reviewed', issues: [], strengths: [], improvedCode: '', score: 100,
  scoreBreakdown: { correctness: 100, security: 100, performance: 100, maintainability: 100, quality: 100 } };
let records;
beforeEach(() => {
  delete process.env.VERCEL;
  delete process.env.ACCOUNT_REVIEW_DAILY_BUDGET;
  jest.clearAllMocks();
  records = new Map();
  Quota.updateOne.mockImplementation(async (filter, update, options = {}) => {
    const count = records.get(filter._id);
    if (count !== undefined && count < filter.count.$lt) {
      records.set(filter._id, count + update.$inc.count);
      return { modifiedCount: 1 };
    }
    if (options.upsert && count !== undefined) throw Object.assign(new Error('duplicate key'), { code: 11000 });
    if (options.upsert) {
      records.set(filter._id, update.$inc.count);
      return { upsertedCount: 1 };
    }
    return { modifiedCount: 0 };
  });
  User.findOne.mockReturnValue({ select: async () => null });
  User.create.mockImplementation(async input => ({ _id: account, email: input.email }));
  generateReview.mockResolvedValue(findings);
  Review.create.mockImplementation(async input => ({ ...input, _id: 'saved' }));
  jest.spyOn(bcrypt, 'compare').mockResolvedValue(false);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.VERCEL;
  delete process.env.ACCOUNT_REVIEW_DAILY_BUDGET;
});

test('malformed credentials, query operators, too-short and overlong new passwords are rejected before storage', async () => {
  for (const body of [{ email: { $ne: null }, password }, { email, password: [] }, { email, password: 'short' },
    { email, password: 'é'.repeat(37) }, { email: 'bad address', password }]) {
    await request(app).post('/api/auth/register').send(body).expect(400);
  }
  await request(app).post('/api/auth/login').send({ email: { $ne: null }, password }).expect(400);
  expect(User.findOne).not.toHaveBeenCalled();
  expect(Quota.updateOne).not.toHaveBeenCalled();
});

test('register normalizes email, returns only account and token and handles duplicate-index races', async () => {
  User.findOne.mockResolvedValueOnce(null);
  const res = await request(app).post('/api/auth/register').send({ email: ' Someone@Example.com ', password, role: 'admin' }).expect(201);
  expect(User.create).toHaveBeenCalledWith({ email, password });
  expect(res.headers['cache-control']).toBe('private, no-store');
  expect(verifyToken(res.body.data.token).id).toBe(account);
  expect(JSON.stringify(res.body)).not.toContain(password);
  User.findOne.mockResolvedValueOnce(null);
  User.create.mockRejectedValueOnce(Object.assign(new Error('PRIVATE duplicate details'), { code: 11000 }));
  const duplicate = await request(app).post('/api/auth/register').send({ email, password }).expect(409);
  expect(duplicate.body.message).not.toContain('PRIVATE');
});

test('old short passwords still sign in, wrong and unknown credentials share response, unknown performs bcrypt', async () => {
  User.findOne.mockReturnValueOnce({ select: async () => ({ _id: account, email, comparePassword: async p => p === 'old123' }) });
  const valid = await request(app).post('/api/auth/login').send({ email, password: 'old123' }).expect(200);
  expect(verifyToken(valid.body.data.token).id).toBe(account);
  User.findOne.mockReturnValueOnce({ select: async () => ({ _id: account, email, comparePassword: async () => false }) });
  const wrong = await request(app).post('/api/auth/login').send({ email, password: 'wrong' }).expect(401);
  const unknown = await request(app).post('/api/auth/login').send({ email, password: 'wrong' }).expect(401);
  expect(wrong.body).toEqual(unknown.body);
  expect(bcrypt.compare).toHaveBeenCalledWith('wrong', expect.stringMatching(/^\$2[aby]\$10\$/));
});

test('login pair throttle is enforced across concurrent attempts and forwarding-header spoofing', async () => {
  const attempts = await Promise.all(Array.from({ length: 13 }, (_, i) => request(app).post('/api/auth/login')
    .set('x-forwarded-for', '192.0.2.' + (i+1)).set('x-vercel-forwarded-for', '192.0.2.' + (i+1)).send({ email, password: 'wrong' })));
  expect(attempts.filter(r => r.status === 401)).toHaveLength(10);
  expect(attempts.filter(r => r.status === 429)).toHaveLength(3);
  expect(User.findOne).toHaveBeenCalledTimes(10);
  expect(Number(attempts.find(r => r.status === 429).headers['retry-after'])).toBeGreaterThan(0);
  expect([...records.keys()].join(' ')).not.toContain(email);
  const other = await request(app).post('/api/auth/login').send({ email: 'other@example.com', password: 'wrong' });
  expect(other.status).toBe(401);
});

test('registration permits five attempts per network per 15-minute window', async () => {
  User.findOne.mockResolvedValue(null);
  const attempts = await Promise.all(Array.from({length:7}, (_, i) => request(app).post('/api/auth/register').send({ email: 'new'+i+'@example.com', password })));
  expect(attempts.filter(r => r.status === 201)).toHaveLength(5);
  expect(attempts.filter(r => r.status === 429)).toHaveLength(2);
  expect(User.create).toHaveBeenCalledTimes(5);
});

test('authenticated review cap is shared by an account across different trusted network identities', async () => {
  process.env.VERCEL = '1';
  const attempts = await Promise.all(Array.from({length:24}, (_, i) => request(app).post('/api/reviews')
    .set('Authorization', 'Bearer '+signed).set('x-vercel-forwarded-for','192.0.2.'+(i+1)).send(code)));
  expect(attempts.filter(r => r.status === 201)).toHaveLength(20);
  expect(attempts.filter(r => r.status === 429)).toHaveLength(4);
  expect(generateReview).toHaveBeenCalledTimes(20);
  expect(Review.create).toHaveBeenCalledTimes(20);
});

test('quota storage failure or missing Vercel identity fails closed before auth and AI; zero optional daily budget denies review', async () => {
  Quota.updateOne.mockRejectedValueOnce(new Error('PRIVATE Mongo credentials'));
  const error = await request(app).post('/api/auth/login').send({ email, password }).expect(503);
  expect(JSON.stringify(error.body)).not.toContain('PRIVATE');
  expect(User.findOne).not.toHaveBeenCalled();
  process.env.VERCEL = '1';
  await request(app).post('/api/reviews').set('Authorization','Bearer '+signed).send(code).expect(503);
  delete process.env.VERCEL;
  process.env.ACCOUNT_REVIEW_DAILY_BUDGET = '0';
  await request(app).post('/api/reviews').set('Authorization','Bearer '+signed).send(code).expect(429);
  expect(generateReview).not.toHaveBeenCalled();
});

test('unexpected errors, malformed bodies and unknown request paths cannot echo sensitive text', async () => {
  User.findOne.mockImplementationOnce(() => { throw new Error('PRIVATE credentials mongodb://fake'); });
  const unexpected = await request(app).post('/api/auth/login').send({ email, password }).expect(500);
  expect(JSON.stringify(unexpected.body)).not.toContain('PRIVATE');
  expect(JSON.stringify(console.error.mock.calls)).not.toContain('PRIVATE');
  const malformed = await request(app).post('/api/auth/login').set('Content-Type','application/json').send('{"password":"PRIVATE').expect(400);
  expect(JSON.stringify(malformed.body)).not.toContain('PRIVATE');
  const absent = await request(app).get('/api/missing?token=PRIVATE').expect(404);
  expect(JSON.stringify(absent.body)).not.toContain('PRIVATE');
});

test('fixed windows and hashed IPv6 subnet identifiers behave predictably', () => {
  process.env.VERCEL = '1';
  const req = addr => ({ get: () => addr, user: { id: account }, body: { email } });
  const a = scopes(req('2001:db8:abcd:ef00::1'), 'login', 899999);
  const b = scopes(req('2001:db8:abcd:ef00::2'), 'login', 899999);
  const c = scopes(req('2001:db8:abcd:ef00::2'), 'login', 900000);
  expect(a.map(x => x.id)).toEqual(b.map(x => x.id));
  expect(a[0].id).not.toBe(c[0].id);
  expect(a[0].resetAt.getTime()).toBe(900000);
  expect(a[0].id).not.toContain('2001:db8');
});

test('private account endpoint accepts genuine account JWTs and never echoes database error details', async () => {
  User.findById.mockResolvedValueOnce({ _id: account, email });
  const good = await request(app).get('/api/auth/me').set('Authorization', 'Bearer '+signed).expect(200);
  expect(good.body.data).toEqual({ id: account, email });
  expect(good.headers['cache-control']).toBe('private, no-store');
  User.findById.mockRejectedValueOnce(new Error('PRIVATE MongoDB credentials'));
  const failed = await request(app).get('/api/auth/me').set('Authorization', 'Bearer '+signed).expect(500);
  expect(failed.headers['cache-control']).toBe('private, no-store');
  expect(JSON.stringify(failed.body)).not.toContain('PRIVATE');
});

test('different accounts on one network share the original twenty-operation review ceiling', async () => {
  for (let i=0; i<21; i++) {
    const token = generateToken((i+1).toString(16).padStart(24,'0'));
    await request(app).post('/api/reviews').set('Authorization','Bearer '+token).send(code).expect(i<20 ? 201 : 429);
  }
  expect(generateReview).toHaveBeenCalledTimes(20);
});
