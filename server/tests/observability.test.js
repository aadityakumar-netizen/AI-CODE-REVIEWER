process.env.JWT_SECRET = 'observability-test-secret';
const express = require('express');
const request = require('supertest');
const env = require('../src/config/env');
jest.mock('../src/config/db', () => jest.fn());
const connect = require('../src/config/db');
const { createReadinessCheck } = require('../src/services/readiness');
const { requestMonitoring, recordApiError } = require('../src/services/observability');
const gemini = require('../src/services/aiProviders/geminiProvider');
const ollama = require('../src/services/aiProviders/ollamaProvider');
const app = require('../src/app');

const originalKey = env.geminiApiKey;
const originalFetch = global.fetch;
let events;
beforeEach(() => {
  process.env.OBSERVABILITY_LOGS = '1';
  env.geminiApiKey = 'PRIVATE-API-KEY';
  events = [];
  for (const level of ['log', 'warn', 'error']) {
    jest.spyOn(console, level).mockImplementation(message => {
      try { events.push(JSON.parse(message)); } catch { /* other diagnostics */ }
    });
  }
});
afterEach(() => {
  delete process.env.OBSERVABILITY_LOGS;
  env.geminiApiKey = originalKey;
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('unchanged health response and no successful liveness poll log', async () => {
  const res = await request(app).get('/api/health').expect(200);
  expect(res.body).toEqual({ success: true, message: 'Server is running.' });
  expect(res.headers['x-request-id']).toMatch(/^[a-f0-9-]{36}$/);
  expect(events).toHaveLength(0);
});

test('sanitized route, generated correlation ID, duration and failure status', async () => {
  const res = await request(app).get('/api/reviews/PRIVATE-IDENTIFIER?secret=PRIVATE-QUERY')
    .set('X-Request-Id', 'PRIVATE-CALLER-ID').expect(401);
  const entry = events.find(e => e.event === 'api_request');
  expect(entry).toMatchObject({ route: 'reviews.detail', method: 'GET', status: 401,
    outcome: 'completed', requestId: res.headers['x-request-id'] });
  expect(entry.durationMs).toBeGreaterThanOrEqual(0);
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('invalid JSON and unknown routes are logged without request bodies or URLs', async () => {
  const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json')
    .send('{"email":"PRIVATE-BODY"').expect(400);
  const missing = await request(app).get('/api/PRIVATE-URL?secret=PRIVATE-QUERY').expect(404);
  expect(bad.headers['x-request-id']).not.toEqual(missing.headers['x-request-id']);
  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ route: 'auth.login', status: 400 }),
    expect.objectContaining({ route: 'unknown', status: 404 }),
  ]));
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('readiness route is no-store, rate limited, and safe on database failure', async () => {
  connect.mockRejectedValueOnce(new Error('PRIVATE-DB-CREDENTIALS'));
  const res = await request(app).get('/api/ready').expect(503);
  expect(res.body).toEqual({ success: false, message: 'Service is temporarily unavailable.' });
  expect(res.headers['cache-control']).toBe('private, no-store');
  expect(res.headers['ratelimit-limit']).toBeDefined();
  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ event: 'api_error', kind: 'database_unavailable', status: 503, requestId: res.headers['x-request-id'] }),
    expect.objectContaining({ event: 'api_request', route: 'readiness', status: 503 }),
  ]));
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('concurrent readiness probes coalesce and check again after expiry', async () => {
  let now = 0;
  const connect = jest.fn().mockResolvedValue();
  const ping = jest.fn().mockResolvedValue();
  const check = createReadinessCheck({ connect, ping, now: () => now, ttlMs: 10, timeoutMs: 50 });
  expect(await Promise.all([check(), check(), check()])).toEqual([true, true, true]);
  expect(await check()).toBe(true);
  expect(ping).toHaveBeenCalledTimes(1);
  now = 11;
  ping.mockRejectedValueOnce(new Error('private database details'));
  expect(await check()).toBe(false);
  expect(await check()).toBe(false);
  expect(ping).toHaveBeenCalledTimes(2);
  now = 22;
  expect(await check()).toBe(true);
  expect(ping).toHaveBeenCalledTimes(3);
});

test('readiness has a response deadline even when connection hangs', async () => {
  const check = createReadinessCheck({
    connect: () => new Promise(() => {}), ping: jest.fn(), timeoutMs: 10,
  });
  expect(await check()).toBe(false);
});

test('an expired connection probe does not issue a late ping', async () => {
  let finish;
  const ping = jest.fn();
  const check = createReadinessCheck({
    connect: () => new Promise(resolve => { finish = resolve; }), ping, timeoutMs: 10,
  });
  expect(await check()).toBe(false);
  finish();
  await Promise.resolve();
  expect(ping).not.toHaveBeenCalled();
});

test('Gemini records actual token usage without prompt, key, or response and correlates to API', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({
      candidates: [{ content: { parts: [{ text: 'PRIVATE-REPLY' }] } }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, thoughtsTokenCount: 3, totalTokenCount: 21 },
    }),
  });
  const mini = express();
  mini.use(requestMonitoring);
  mini.get('/api/ready', async (req, res) => {
    expect(await gemini.complete('PRIVATE-PROMPT', { mode: 'code' })).toBe('PRIVATE-REPLY');
    res.json({ success: true });
  });
  const res = await request(mini).get('/api/ready').expect(200);
  expect(events).toEqual(expect.arrayContaining([expect.objectContaining({
    event: 'ai_provider', provider: 'gemini', mode: 'code', outcome: 'success',
    networkAttempted: true, httpStatus: 200, inputTokens: 12, outputTokens: 6,
    reasoningTokens: 3, totalTokens: 21, requestId: res.headers['x-request-id'],
  })]));
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('provider failures and subsequent attempts are separately counted; unknown usage remains null', async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: { message: 'PRIVATE-REPLY' } }) })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) });
  await expect(gemini.complete('PRIVATE-PROMPT', { mode: 'findings' })).rejects.toMatchObject({ statusCode: 429 });
  expect(await gemini.complete('PRIVATE-PROMPT', { mode: 'findings' })).toBe('ok');
  const attempts = events.filter(e => e.event === 'ai_provider');
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toMatchObject({ outcome: 'rate_limited', httpStatus: 429, networkAttempted: true });
  expect(attempts[1]).toMatchObject({ outcome: 'success', inputTokens: null, outputTokens: null, totalTokens: null });
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('missing config records no network attempt and timeout is classified', async () => {
  env.geminiApiKey = undefined;
  await expect(gemini.complete('private')).rejects.toMatchObject({ statusCode: 503 });
  env.geminiApiKey = 'PRIVATE-KEY';
  global.fetch = jest.fn((url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('PRIVATE-TIMEOUT')), { once: true });
  }));
  await expect(gemini.complete('private', { timeoutMs: 10 })).rejects.toMatchObject({ statusCode: 504 });
  expect(events).toEqual(expect.arrayContaining([
    expect.objectContaining({ outcome: 'unavailable', networkAttempted: false }),
    expect.objectContaining({ outcome: 'timeout', networkAttempted: true, httpStatus: null }),
  ]));
});

test('Ollama logs reported counts and not arbitrary metadata or response', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ response: 'PRIVATE-REPLY', prompt_eval_count: 4, eval_count: 8 }),
  });
  expect(await ollama.complete('PRIVATE-PROMPT', { mode: 'code' })).toBe('PRIVATE-REPLY');
  expect(events[0]).toMatchObject({ event: 'ai_provider', provider: 'ollama',
    outcome: 'success', inputTokens: 4, outputTokens: 8, totalTokens: null });
  expect(JSON.stringify(events)).not.toContain('PRIVATE');
});

test('unexpected error labels are sanitized and logger failures do not interfere', async () => {
  recordApiError('PRIVATE-CATEGORY', 500);
  expect(events[0]).toMatchObject({ kind: 'unexpected', status: 500 });
  console.warn.mockImplementation(() => { throw new Error('logging unavailable'); });
  await request(app).get('/api/health').expect(200);
  await request(app).get('/api/PRIVATE-URL').expect(404);
});
