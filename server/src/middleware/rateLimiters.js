const { createHmac } = require('node:crypto');
const { isIP } = require('node:net');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const env = require('../config/env');
const { reserveBucket } = require('../services/guestAllowance');
const PublicError = require('./publicError');

const WINDOW_MS = 15 * 60 * 1000;

// Vercel sets this header at its boundary. Never trust caller-supplied
// forwarding headers when serving directly outside Vercel.
function clientNetwork(req) {
  const ip = process.env.VERCEL === '1'
    ? req.get('x-vercel-forwarded-for')?.trim()
    : req.socket.remoteAddress;
  if (!isIP(ip || '')) throw new PublicError('Request identity is temporarily unavailable. Please retry.', 503);
  return ipKeyGenerator(ip);
}
const generalLimiter = rateLimit({
  windowMs: WINDOW_MS, limit: 300, standardHeaders: true, legacyHeaders: false,
  keyGenerator: clientNetwork,
  message: { success: false, message: 'Too many requests. Please try again later.' },
});

// The existing network limit is preserved as a cheap per-instance safeguard.
const reviewNetworkLimiter = rateLimit({
  windowMs: WINDOW_MS, limit: 20, standardHeaders: true, legacyHeaders: false,
  keyGenerator: clientNetwork,
  message: { success: false, message: 'Too many review requests. Please slow down.' },
});

function persistentLimiter({ namespace, limit, identity, message, reserve = reserveBucket, now = Date.now }) {
  return async (req, res, next) => {
    try {
      const value = identity(req);
      if (!value || !env.jwtSecret) throw new Error('Missing rate limit identity');
      const timestamp = now();
      const window = Math.floor(timestamp / WINDOW_MS);
      const resetAt = new Date((window + 1) * WINDOW_MS);
      const digest = createHmac('sha256', env.jwtSecret).update(value).digest('hex');
      const allowed = await reserve(`rate:${namespace}:${window}:${digest}`, limit, resetAt);
      if (!allowed) {
        res.set('Retry-After', String(Math.max(1, Math.ceil((resetAt - timestamp) / 1000))));
        return res.status(429).json({ success: false, message });
      }
      return next();
    } catch {
      // No expensive request proceeds without a confirmed reservation.
      return res.status(503).json({ success: false, message: 'Request protection is temporarily unavailable. Please retry later.' });
    }
  };
}

// Test suites use the same middleware policy with a local counter, rather than
// contacting MongoDB. Unit tests separately exercise atomic reservation behavior.
function localReservation() {
  const buckets = new Map();
  return async (key, limit, expiry) => {
    for (const [id, bucket] of buckets) if (+bucket.expiry <= Date.now()) buckets.delete(id);
    const count = buckets.get(key)?.count || 0;
    if (count >= limit) return false;
    buckets.set(key, { count: count + 1, expiry });
    return true;
  };
}
const reserve = process.env.NODE_ENV === 'test' ? localReservation() : reserveBucket;
const make = options => persistentLimiter({ ...options, reserve });
const loginLimiter = make({ namespace: 'login', limit: 15, identity: clientNetwork,
  message: 'Too many sign-in attempts. Please try again in a few minutes.' });
const registerLimiter = make({ namespace: 'register', limit: 5, identity: clientNetwork,
  message: 'Too many registration attempts. Please try again later.' });
const reviewAccountLimiter = make({ namespace: 'review', limit: 20, identity: req => req.user?.id,
  message: 'Too many review requests. Please slow down.' });
const reviewCreationLimiter = [reviewNetworkLimiter, reviewAccountLimiter];
const repositoryLimiter = make({ namespace: 'repository', limit: 15, identity: req => req.user?.id,
  message: 'Too many repository requests. Please try again later.' });

module.exports = { generalLimiter, reviewCreationLimiter, loginLimiter, registerLimiter,
  repositoryLimiter, persistentLimiter, clientNetwork, WINDOW_MS };
