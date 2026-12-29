import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startHealthMonitor } from '../src/services/healthMonitor.js';

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

test('polls immediately, reports failures and reconnects automatically', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const statuses = [];
  let calls = 0;
  const stop = startHealthMonitor(async () => {
    if (++calls === 2) throw Error('offline');
  }, s => statuses.push(s), { intervalMs: 30, timeoutMs: 10 });
  try {
    await flush();
    assert.deepEqual(statuses, ['connected']);
    t.mock.timers.tick(30);
    await flush();
    assert.deepEqual(statuses, ['connected', 'disconnected']);
    t.mock.timers.tick(30);
    await flush();
    assert.deepEqual(statuses, ['connected', 'disconnected', 'reconnecting', 'connected']);
    assert.equal(calls, 3);
  } finally { stop(); }
});

test('aborts a slow request and does not overlap polls', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const statuses = [];
  let calls = 0;
  const stop = startHealthMonitor(({ signal }) => {
    calls++;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, s => statuses.push(s), { intervalMs: 30, timeoutMs: 50 });
  try {
    t.mock.timers.tick(30);
    assert.equal(calls, 1);
    assert.deepEqual(statuses, []);
    t.mock.timers.tick(20);
    await flush();
    assert.deepEqual(statuses, ['disconnected']);
    t.mock.timers.tick(30);
    assert.equal(calls, 2);
    assert.deepEqual(statuses, ['disconnected', 'reconnecting']);
  } finally { stop(); }
  await flush();
  assert.deepEqual(statuses, ['disconnected', 'reconnecting']);
});

test('cleanup aborts an in-flight check and prevents further status updates or polls', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal;
  let calls = 0;
  const statuses = [];
  const stop = startHealthMonitor(options => {
    calls++;
    signal = options.signal;
    return new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  }, s => statuses.push(s), { intervalMs: 30, timeoutMs: 10 });
  stop();
  await flush();
  t.mock.timers.tick(100);
  assert.equal(signal.aborted, true);
  assert.equal(calls, 1);
  assert.deepEqual(statuses, []);
});
