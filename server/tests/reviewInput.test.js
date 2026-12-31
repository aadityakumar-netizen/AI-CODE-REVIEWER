process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-review-input-secret';
const request = require('supertest');
const app = require('../src/app');
const { generateToken } = require('../src/utils/token');
const Review = require('../src/models/Review');
const quota = require('../src/services/securityQuota');
const provider = require('../src/services/aiProviders')();

const user = '507f1f77bcf86cd799439011';
const post = (language, sourceCode) => request(app).post('/api/reviews')
  .set('Authorization', 'Bearer ' + generateToken(user))
  .send({ language, sourceCode, confirmed: true });

beforeEach(() => {
  jest.spyOn(quota, 'reserve').mockResolvedValue({ allowed: true });
  jest.spyOn(provider, 'complete').mockResolvedValue('{"summary":"Reviewed","issues":[],"strengths":[]}');
  jest.spyOn(Review, 'create').mockImplementation(async value => value);
});
afterEach(() => jest.restoreAllMocks());

test.each([
  ['javascript', 'give fresh cpp code', 422],
  ['javascript', 'Hello World!', 422],
  ['javascript', '// function add(a,b) {}', 422],
  ['python', 'write a function to add two numbers', 422],
  ['javascript', 'fn main() { println!("hello"); }', 422],
  ['ruby', 'x = 1', 422],
  ['constructor', 'x = 1', 422],
  ['__proto__', 'x = 1', 422],
  ['   ', 'x = 1', 400],
  ['go', ' \n\t ', 400],
  ['go', { value: 1 }, 400],
])('blocks invalid input before generation, scoring or saving (%#)', async (language, input, status) => {
  const res = await post(language, input).expect(status);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toBeTruthy();
  expect(res.body.data).toBeUndefined();
  expect(quota.reserve).not.toHaveBeenCalled();
  expect(provider.complete).not.toHaveBeenCalled();
  expect(Review.create).not.toHaveBeenCalled();
});

test('the API blocks a mismatch even if a caller sends a confirmation flag', async () => {
  const res = await post('javascript', '#include <iostream>\nint main() {}').expect(422);
  expect(res.body.suggestion).toBe('c++');
  expect(quota.reserve).not.toHaveBeenCalled();
  expect(provider.complete).not.toHaveBeenCalled();
  expect(Review.create).not.toHaveBeenCalled();
});

test('submitting a corrected snippet preserves its exact source and only consumes one review', async () => {
  await post('javascript', 'give fresh cpp code').expect(422);
  const sourceCode = '  console.log("give fresh cpp code");\n';
  const res = await post(' JavaScript ', sourceCode).expect(201);
  expect(res.body.data).toMatchObject({ language: 'javascript', sourceCode });
  expect(quota.reserve).toHaveBeenCalledTimes(1);
  expect(provider.complete).toHaveBeenCalledTimes(1);
  expect(Review.create).toHaveBeenCalledTimes(1);
});
