const { createHash, randomBytes } = require('node:crypto');
const { reserveBucket } = require('./guestAllowance');
const GuestQuota = require('../models/GuestQuota');

const MAX_FILE_CHARS = 12000;
const MAX_FILE_LINES = 400;
const MAX_FILES_PER_RUN = 3;
const USER_DAILY_LIMIT = 10;
const EXTENSIONS = { js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', java: 'java', go: 'go', cpp: 'c++', cc: 'c++', c: 'c++', h: 'c++', hpp: 'c++' };
const IGNORED_PATH = /(^|\/)(node_modules|dist|build|coverage|vendor|\.git|\.github|\.venv)(\/|$)|\.min\.js$|(^|\/)\.[^/]+|(^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/i;

function normalizeRepository(value) {
  if (typeof value !== 'string' || value.length > 256) return null;
  const name = value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/i, '');
  return /^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d_.-]{1,100}$/i.test(name) && !/\/(?:\.|\.\.)$/.test(name) ? name.toLowerCase() : null;
}

function languageForPath(path) {
  if (typeof path !== 'string' || path.length > 512 || /[\u0000-\u001f\u007f\\]/.test(path) ||
      path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..') || IGNORED_PATH.test(path)) return null;
  const ext = path.split('.').pop().toLowerCase();
  return Object.hasOwn(EXTENSIONS, ext) && path.includes('.') ? EXTENSIONS[ext] : null;
}

function tokenHash(token) { return createHash('sha256').update(token).digest('hex'); }
function createToken() { return 'acr_pr_' + randomBytes(32).toString('base64url'); }
function isReviewToken(value) { return typeof value === 'string' && /^acr_pr_[A-Za-z0-9_-]{43}$/.test(value); }

function validateFile(body) {
  const repository = normalizeRepository(body?.repository);
  const language = languageForPath(body?.path);
  const sourceCode = body?.sourceCode;
  if (!repository || !language || typeof sourceCode !== 'string' || !sourceCode.trim() ||
      !Number.isSafeInteger(body?.pullNumber) || body.pullNumber < 1 || typeof body?.headSha !== 'string' || !/^[a-f0-9]{40}$/.test(body.headSha)) {
    return { status: 400, message: 'A repository, PR number, head SHA, supported file path and source code are required.' };
  }
  const lineCount = sourceCode.split(/\r\n?|\n/).length;
  if (sourceCode.length > MAX_FILE_CHARS || lineCount > MAX_FILE_LINES) {
    return { status: 413, message: 'The changed file exceeds the automatic review size limit.' };
  }
  const changedLines = body?.changedLines;
  if (!Array.isArray(changedLines) || !changedLines.length || changedLines.length > MAX_FILE_LINES ||
      changedLines.some(line => !Number.isSafeInteger(line) || line < 1 || line > lineCount)) {
    return { status: 400, message: 'Valid added or modified line numbers are required.' };
  }
  return { repository, language, sourceCode, changedLines: [...new Set(changedLines)].sort((a,b) => a-b) };
}

function budget() {
  const value = Number(process.env.PR_REVIEW_DAILY_BUDGET ?? '30');
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function quotaScope(accountId, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const resetAt = new Date(day + 'T00:00:00.000Z');
  resetAt.setUTCDate(resetAt.getUTCDate() + 1);
  return { user: day + ':pr:user:' + accountId, global: day + ':pr:global', resetAt, budget: budget() };
}

async function allowance(accountId) {
  const s = quotaScope(accountId);
  const [user, global] = await Promise.all([GuestQuota.findById(s.user).lean(), GuestQuota.findById(s.global).lean()]);
  return {
    limit: USER_DAILY_LIMIT, remaining: Math.max(0, Math.min(USER_DAILY_LIMIT - (user?.count || 0), s.budget - (global?.count || 0))),
    resetAt: s.resetAt.toISOString(), maxFilesPerRun: MAX_FILES_PER_RUN, maxFileCharacters: MAX_FILE_CHARS, maxFileLines: MAX_FILE_LINES,
  };
}

async function reserve(accountId) {
  const s = quotaScope(accountId);
  if (!s.budget || !await reserveBucket(s.user, USER_DAILY_LIMIT, s.resetAt)) return false;
  // Reservation is atomic across serverless instances. A failed AI attempt
  // still counts. Release the user reservation only if global is exhausted.
  if (await reserveBucket(s.global, s.budget, s.resetAt)) return true;
  await GuestQuota.updateOne({ _id: s.user, count: { $gt: 0 } }, { $inc: { count: -1 } });
  return false;
}

module.exports = { normalizeRepository, languageForPath, createToken, tokenHash, isReviewToken, validateFile, allowance, reserve, quotaScope };
