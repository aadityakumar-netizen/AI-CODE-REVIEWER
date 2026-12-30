process.env.JWT_SECRET = 'security-test-secret-not-real';
const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
jest.mock('../src/models/User', () => ({ findOne: jest.fn(), create: jest.fn(), findById: jest.fn() }));
jest.mock('../src/models/GuestQuota', () => ({ updateOne: jest.fn() }));
const User = require('../src/models/User');
const Quota = require('../src/models/GuestQuota');
const app = require('../src/app');
const { generateToken } = require('../src/utils/token');
const { persistentLimiter, clientNetwork, WINDOW_MS } = require('../src/middleware/rateLimiters');
const { credentials } = require('../src/controllers/authController');
const id = '507f1f77bcf86cd799439011';
const token = () => 'Bearer ' + generateToken(id);
const secret = process.env.JWT_SECRET;
const valid = { email: '  TEST@example.com  ', password: 'a-long-password' };

afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); delete process.env.VERCEL; });

test('API errors and private account responses cannot be cached or echo secrets', async () => {
  User.findById.mockRejectedValue(new Error('mongodb://secret-user:password@secret.internal'));
  const failed = await request(app).get('/api/auth/me').set('Authorization', token()).expect(500);
  expect(failed.headers['cache-control']).toBe('private, no-store');
  expect(failed.body.message).not.toMatch(/mongodb|password|secret/);
  const malformed = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"password":"SECRET",').expect(400);
  expect(malformed.body.message).toBe('Invalid JSON request body.');
  expect(JSON.stringify(malformed.body)).not.toContain('SECRET');
  const missing = await request(app).get('/api/missing?token=SECRET').expect(404);
  expect(missing.body.message).toBe('Route not found.');
});

test('JWTs must use HS256, contain a valid account id and have a finite expiry', async () => {
  for (const t of [
    jwt.sign({ id }, secret, { algorithm: 'HS384', expiresIn: 60 }),
    jwt.sign({ id }, secret),
    jwt.sign({ id: { $ne: null } }, secret, { expiresIn: 60 }),
    jwt.sign({ id }, secret, { expiresIn: -1 }),
  ]) await request(app).get('/api/auth/me').set('Authorization', 'Bearer ' + t).expect(401);
  expect(User.findById).not.toHaveBeenCalled();
  User.findById.mockResolvedValue({ _id: id, email: 'test@example.com' });
  await request(app).get('/api/auth/me').set('Authorization', token()).expect(200);
  expect(User.findById).toHaveBeenCalledWith(id);
});

test('credential checks prevent object injection, bcrypt truncation and weak new passwords', () => {
  expect(credentials(valid, true)).toEqual({email:'test@example.com',password:valid.password});
  expect(credentials({email:{$ne:null}, password:'long-password'}, true)).toBeNull();
  expect(credentials({email:'test@example.com', password:{$ne:null}})).toBeNull();
  expect(credentials({email:'test@example.com', password:'short'}, true)).toBeNull();
  expect(credentials({email:'test@example.com', password:'🙃'.repeat(19)}, true)).toBeNull();
  expect(credentials({email:'test@example.com', password:'short'})).not.toBeNull();
});

test('missing accounts still perform bcrypt verification and login errors stay uniform', async () => {
  const compare = jest.spyOn(bcrypt, 'compare').mockResolvedValue(false);
  User.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
  const missing = await request(app).post('/api/auth/login').send(valid).expect(401);
  expect(compare).toHaveBeenCalled();
  const existing = {comparePassword:jest.fn().mockResolvedValue(false)};
  User.findOne.mockReturnValue({select:jest.fn().mockResolvedValue(existing)});
  const wrong = await request(app).post('/api/auth/login').send(valid).expect(401);
  expect(wrong.body).toEqual(missing.body);
  expect(existing.comparePassword).toHaveBeenCalledWith(valid.password);
});

test('registration uses normalized credentials and handles unique-index races safely', async () => {
  User.findOne.mockResolvedValue(null);
  User.create.mockRejectedValue(Object.assign(new Error('duplicate private value'), {code:11000}));
  await request(app).post('/api/auth/register').send(valid).expect(409);
  expect(User.create).toHaveBeenCalledWith({email:'test@example.com',password:valid.password});
});

test('network identity ignores spoofed forwarding headers outside Vercel and groups IPv6', () => {
  const req = {get:()=> '192.0.2.2', socket:{remoteAddress:'192.0.2.1'}};
  expect(clientNetwork(req)).toBe('192.0.2.1');
  process.env.VERCEL='1';
  expect(clientNetwork(req)).toBe('192.0.2.2');
  expect(clientNetwork({...req,get:()=> '2001:db8:1234:5600::1'})).toBe(clientNetwork({...req,get:()=> '2001:db8:1234:5600::2'}));
  expect(()=>clientNetwork({...req,get:()=> 'not-an-ip'})).toThrow();
});

test('two middleware instances share an atomic Mongo bucket; exhausted or unavailable storage fails closed', async () => {
  let count=0;
  Quota.updateOne.mockImplementation(async (filter, update, options = {}) => {
    if (count >= filter.count.$lt) {
      if (options.upsert) throw Object.assign(new Error('duplicate'), {code:11000});
      return { modifiedCount:0 };
    }
    count++;
    return {modifiedCount:1};
  });
  const now=()=>WINDOW_MS+1000;
  const options={namespace:'test',limit:2,identity:()=>id,message:'Slow down',now};
  const first=persistentLimiter(options), second=persistentLimiter(options);
  const response=()=>({set:jest.fn(),status:jest.fn().mockReturnThis(),json:jest.fn()});
  const next=jest.fn();
  await first({},response(),next);
  await second({},response(),next);
  const blocked=response();
  await first({},blocked,next);
  expect(next).toHaveBeenCalledTimes(2);
  expect(blocked.status).toHaveBeenCalledWith(429);
  expect(blocked.set).toHaveBeenCalledWith('Retry-After','899');
  expect(Quota.updateOne.mock.calls[0][0]._id).toMatch(/^rate:test:1:[0-9a-f]{64}$/);
  expect(Quota.updateOne.mock.calls[0][0]._id).not.toContain(id);
  Quota.updateOne.mockRejectedValue(new Error('private database failure'));
  const unavailable=response();
  await second({},unavailable,next);
  expect(unavailable.status).toHaveBeenCalledWith(503);
  expect(next).toHaveBeenCalledTimes(2);
});

test('repository imports reject unsafe URL forms and keep upstream failures generic', async () => {
  const fetch = jest.spyOn(global, 'fetch');
  for (const url of ['http://github.com/a/b','https://user:pass@github.com/a/b','https://github.com.evil.example/a/b']) {
    await request(app).get('/api/github/repository').set('Authorization',token()).query({url}).expect(400);
  }
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce({ ok:false, status:403, json:async()=>({message:'PRIVATE GitHub response'}) });
  const unavailable = await request(app).get('/api/github/repository').set('Authorization',token()).query({url:'https://github.com/a/b'}).expect(502);
  expect(unavailable.body.message).not.toContain('PRIVATE');
  expect(fetch.mock.calls[0][1]).toMatchObject({redirect:'error',signal:expect.anything()});
});

test('consecutive failed sign-in attempts are eventually throttled before querying users', async () => {
  User.findOne.mockReturnValue({select:jest.fn().mockResolvedValue(null)});
  jest.spyOn(bcrypt,'compare').mockResolvedValue(false);
  let received;
  for(let i=0;i<16;i++) {
    received=await request(app).post('/api/auth/login').send(valid);
    if(received.status===429) break;
  }
  expect(received.status).toBe(429);
  expect(Number(received.headers['retry-after'])).toBeGreaterThan(0);
  expect(User.findOne.mock.calls.length).toBeLessThanOrEqual(15);
});
