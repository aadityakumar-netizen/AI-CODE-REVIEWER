// Log only fixed labels and numeric measurements. Never serialize requests,
// provider payloads, errors, credentials, or user-controlled identifiers.
const { randomUUID } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const { performance } = require('node:perf_hooks');

const context = new AsyncLocalStorage();
const routes = new Map([
  ['GET /api/health', 'health'],
  ['GET /api/ready', 'readiness'],
  ['GET /api/guest-reviews/allowance', 'guest.allowance'],
  ['POST /api/guest-reviews', 'guest.review'],
  ['POST /api/reviews', 'reviews.create'],
  ['GET /api/reviews', 'reviews.list'],
  ['GET /api/reviews/analytics', 'reviews.analytics'],
  ['GET /api/reviews/history', 'reviews.history'],
  ['POST /api/auth/register', 'auth.register'],
  ['POST /api/auth/login', 'auth.login'],
  ['GET /api/auth/me', 'auth.me'],
  ['POST /api/github/pull-review', 'github.pull_review'],
  ['GET /api/github/repository', 'github.repository'],
  ['GET /api/github/automation', 'github.automation_status'],
  ['POST /api/github/automation', 'github.automation_create'],
  ['DELETE /api/github/automation', 'github.automation_revoke'],
]);
const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const modes = new Set(['full', 'findings', 'code', 'editsOnly', 'lineEdits']);
const providers = new Set(['gemini', 'ollama']);
const errorKinds = new Set(['database_unavailable', 'review_failure', 'public_error', 'unexpected']);

function routeLabel(method, path) {
  const normalized = path.toLowerCase().replace(/\/$/, '');
  const effectiveMethod = method === 'HEAD' ? 'GET' : method;
  const known = routes.get(effectiveMethod + ' ' + normalized);
  if (known) return known;
  if (effectiveMethod === 'POST' && /^\/api\/reviews\/[^/]+\/suggested-code$/.test(normalized)) return 'reviews.suggest';
  if (/^\/api\/reviews\/[^/]+$/.test(normalized)) {
    if (effectiveMethod === 'GET') return 'reviews.detail';
    if (effectiveMethod === 'DELETE') return 'reviews.delete';
  }
  return 'unknown';
}

function elapsed(start) {
  return Math.max(0, Math.round(performance.now() - start));
}

function emit(level, event, fields, trace = context.getStore()) {
  if (process.env.NODE_ENV === 'test' && process.env.OBSERVABILITY_LOGS !== '1') return;
  // Observability must never change the outcome of a request or a review.
  try {
    console[level](JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      requestId: trace?.requestId ?? null,
      ...fields,
    }));
  } catch { /* logging unavailable */ }
}

function requestMonitoring(req, res, next) {
  const requestId = randomUUID();
  const method = methods.has(req.method) ? req.method : 'OTHER';
  const route = routeLabel(method, req.path);
  const trace = { requestId };
  const start = performance.now();
  res.set('X-Request-Id', requestId);
  let recorded = false;
  function record(aborted) {
    if (recorded) return;
    recorded = true;
    const status = aborted ? null : res.statusCode;
    // Existing frequent liveness polls do not need success logs.
    if (route === 'health' && !aborted && status < 400) return;
    emit(aborted || status >= 500 ? 'error' : status >= 400 ? 'warn' : 'log', 'api_request', {
      route, method, status, outcome: aborted ? 'aborted' : 'completed', durationMs: elapsed(start),
    }, trace);
  }
  res.once('finish', () => record(false));
  res.once('close', () => record(!res.writableFinished));
  context.run(trace, next);
}

function recordApiError(kind, status) {
  if (!Number.isInteger(status) || status < 500 || status > 599) return;
  emit('error', 'api_error', { kind: errorKinds.has(kind) ? kind : 'unexpected', status });
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function geminiUsage(data) {
  const usage = data?.usageMetadata;
  return {
    inputTokens: count(usage?.promptTokenCount),
    outputTokens: count(usage?.candidatesTokenCount),
    reasoningTokens: count(usage?.thoughtsTokenCount),
    totalTokens: count(usage?.totalTokenCount),
  };
}

function ollamaUsage(data) {
  return {
    inputTokens: count(data?.prompt_eval_count),
    outputTokens: count(data?.eval_count),
    reasoningTokens: null,
    totalTokens: null,
  };
}

async function observeProvider(provider, mode, perform) {
  const start = performance.now();
  const measurement = { attempted: false, httpStatus: null, usage: null };
  let outcome = 'success';
  try {
    return await perform(measurement);
  } catch (error) {
    const status = error?.statusCode;
    if (status === 504) outcome = 'timeout';
    else if (status === 429 || measurement.httpStatus === 429) outcome = 'rate_limited';
    else if (status === 503) outcome = 'unavailable';
    else if (status >= 400 && status < 500) outcome = 'rejected';
    else outcome = 'error';
    throw error;
  } finally {
    const httpStatus = measurement.httpStatus;
    const usage = measurement.usage;
    emit(outcome === 'success' ? 'log' : 'warn', 'ai_provider', {
      provider: providers.has(provider) ? provider : 'unknown',
      mode: modes.has(mode) ? mode : 'unknown',
      outcome,
      networkAttempted: measurement.attempted === true,
      httpStatus: Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : null,
      durationMs: elapsed(start),
      inputTokens: count(usage?.inputTokens),
      outputTokens: count(usage?.outputTokens),
      reasoningTokens: count(usage?.reasoningTokens),
      totalTokens: count(usage?.totalTokens),
    });
  }
}

module.exports = { requestMonitoring, recordApiError, observeProvider, geminiUsage, ollamaUsage };
