const { createHmac } = require('node:crypto');
const env = require('../config/env');
const clientNetwork = require('./clientNetwork');
const { reserveBucket } = require('./guestAllowance');

const QUARTER_HOUR = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function bucket(kind, identity, limit, duration, now = Date.now()) {
  if (!env.jwtSecret || !identity) throw new Error('Rate-limit identity unavailable.');
  const start = Math.floor(now / duration) * duration;
  const digest = createHmac('sha256', env.jwtSecret).update(JSON.stringify([kind, identity])).digest('hex');
  return { id: 'security:' + kind + ':' + start + ':' + digest, limit, resetAt: new Date(start + duration) };
}

function scopes(req, operation, now = Date.now()) {
  const network = clientNetwork(req);
  if (!network) throw new Error('Rate-limit identity unavailable.');
  if (operation === 'login') return [
    bucket('login-network', network, 15, QUARTER_HOUR, now),
    bucket('login-pair', [network, req.body.email], 10, QUARTER_HOUR, now),
  ];
  if (operation === 'repository' && req.user?.id) return [
    bucket('repository-account', req.user.id, 15, QUARTER_HOUR, now),
    bucket('repository-network', network, 30, QUARTER_HOUR, now),
  ];
  if (operation === 'register') return [bucket('register-network', network, 5, QUARTER_HOUR, now)];
  if (operation === 'review' && req.user?.id) {
    const limits = [
      bucket('review-account', req.user.id, 20, QUARTER_HOUR, now),
      bucket('review-network', network, 20, QUARTER_HOUR, now),
    ];
    // Optional deployment-wide circuit breaker. Counts operations, not
    // individual model calls (one operation may make one bounded retry).
    if (process.env.ACCOUNT_REVIEW_DAILY_BUDGET !== undefined) {
      const value = process.env.ACCOUNT_REVIEW_DAILY_BUDGET.trim();
      const cap = /^\d+$/.test(value) ? Number(value) : NaN;
      if (!Number.isSafeInteger(cap) || cap < 0) throw new Error('Invalid account review budget.');
      limits.push(bucket('review-global', 'all-accounts', cap, DAY, now));
    }
    return limits;
  }
  throw new Error('Rate-limit operation unavailable.');
}

async function reserve(req, operation) {
  // The existing TTL-backed MongoDB quota collection provides atomic
  // cross-instance reservation; no raw IPs, emails or source code are stored.
  for (const limit of scopes(req, operation)) {
    if (!await reserveBucket(limit.id, limit.limit, limit.resetAt)) {
      return { allowed: false, resetAt: limit.resetAt };
    }
  }
  return { allowed: true };
}

module.exports = { bucket, scopes, reserve };
