const rateLimit = require('express-rate-limit');
const clientNetwork = require('../services/clientNetwork');
const quota = require('../services/securityQuota');

// Cheap per-instance burst protection; sensitive operations also reserve
// durable MongoDB buckets shared by every serverless instance.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: req => clientNetwork(req) || 'unknown-network',
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' },
});

async function reserveOperation(req, res, operation, onDenied = async () => {}) {
  let result;
  try {
    result = await quota.reserve(req, operation);
  } catch {
    await onDenied();
    res.status(503).json({ success: false, message: 'Request protection is temporarily unavailable. Please try again later.' });
    return false;
  }
  if (!result.allowed) {
    await onDenied();
    res.set('Retry-After', String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))));
    const messages = {
      review: 'Too many review requests. Please try again later.',
      repository: 'Too many repository imports. Please try again later.',
    };
    res.status(429).json({ success: false, message: messages[operation] || 'Too many account requests. Please try again later.' });
    return false;
  }
  return true;
}

const limitOperation = operation => async (req, res, next) => {
  if (await reserveOperation(req, res, operation)) next();
};
module.exports = { generalLimiter, limitOperation, reserveOperation };
