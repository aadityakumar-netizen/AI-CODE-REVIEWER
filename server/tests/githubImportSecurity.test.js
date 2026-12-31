process.env.JWT_SECRET = 'github-import-test-secret';
const request = require('supertest');
const app = require('../src/app');
const quota = require('../src/services/securityQuota');
const { generateToken } = require('../src/utils/token');
const { boundedText, parseRepoUrl } = require('../src/controllers/githubController');
const token = generateToken('507f1f77bcf86cd799439011');
const get = url => request(app).get('/api/github/repository').query({ url }).set('Authorization','Bearer '+token);
const response = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  jest.spyOn(quota, 'reserve').mockResolvedValue({ allowed: true });
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('unexpected network request'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('only repository roots are accepted; malformed or foreign host inputs never fetch', async () => {
  for (const input of ['http://github.com/a/b','https://github.com.evil.test/a/b','https://github.com@evil.test/a/b',
    'https://github.com/a/b/../../other', 'https://github.com/a/b?token=x', 'https://github.com/a/%2e%2e',
    'https://github.com/a/b#x','https://github.com/a/b/tree/main', 'https://github.com:1234/a/b']) {
    expect(parseRepoUrl(input)).toBeNull();
    await get(input).expect(400);
  }
  expect(global.fetch).not.toHaveBeenCalled();
  expect(quota.reserve).not.toHaveBeenCalled();
  expect(parseRepoUrl('https://github.com/Owner/Repo.git')).toEqual(['owner','repo']);
  expect(parseRepoUrl('Owner/Repo')).toEqual(['owner','repo']);
});

test('bounded import encodes paths, excludes traversal, hidden and oversized files and disallows redirects', async () => {
  global.fetch.mockResolvedValueOnce(response({ default_branch:'feature/main', full_name:'Owner/Repo', private:false, description:'Demo' }))
    .mockResolvedValueOnce(response({ tree:[
      { type:'blob',path:'src/hello #world.js',size:30 },
      { type:'blob',path:'../bad.js',size:1 },{type:'blob',path:'.env.js',size:1},
      { type:'blob',path:'large.js',size:70001 },{type:'blob',path:'dist/build.js',size:1}
    ] })).mockResolvedValueOnce(new Response('const value = 1;'));
  const res = await get('https://github.com/Owner/Repo').expect(200);
  expect(res.body.data.files).toEqual([{path:'src/hello #world.js',content:'const value = 1;'}]);
  expect(global.fetch).toHaveBeenCalledTimes(3);
  expect(global.fetch.mock.calls[1][0]).toContain('feature%2Fmain?recursive=1');
  expect(global.fetch.mock.calls[2][0]).toBe('https://raw.githubusercontent.com/owner/repo/feature%2Fmain/src/hello%20%23world.js');
  expect(global.fetch.mock.calls.every(([, opts]) => opts.redirect === 'error' && opts.signal instanceof AbortSignal)).toBe(true);
});

test('untrusted upstream error data is never returned and rate protection denies before fetch', async () => {
  global.fetch.mockResolvedValueOnce(new Response('{"message":"PRIVATE upstream error"}',{status:403}));
  const res = await get('owner/repo').expect(429);
  expect(JSON.stringify(res.body)).not.toContain('PRIVATE');
  quota.reserve.mockResolvedValueOnce({ allowed:false,resetAt:new Date(Date.now()+2000) });
  await get('owner/repo').expect(429);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('body reader stops above the permitted byte limit even without Content-Length', async () => {
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(20));controller.enqueue(new Uint8Array(20));controller.close();
  } });
  await expect(boundedText(new Response(stream),30)).rejects.toMatchObject({statusCode:502});
});
