const { createHmac } = require('node:crypto');
const { isIP } = require('node:net');
const { ipKeyGenerator } = require('express-rate-limit');
const GuestQuota = require('../models/GuestQuota');
const env = require('../config/env');

const NETWORK_LIMIT = 3;
const MAX_CHARACTERS = 6000;
const MAX_LINES = 180;

function dailyBudget() {
  const value = Number(process.env.GUEST_DAILY_BUDGET ?? '30');
  // Fail closed on an invalid configuration. Zero disables guest reviews.
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function networkIdentifier(req) {
  // Vercel overwrites this header at its boundary; never trust a forwarded
  // address supplied by a caller on a conventional Node deployment.
  const ip = process.env.VERCEL === '1'
    ? req.get('x-vercel-forwarded-for')?.trim()
    : req.socket.remoteAddress;
  if (!ip || !isIP(ip) || !env.jwtSecret) {
    throw new Error('Guest quota identity is unavailable.');
  }
  return createHmac('sha256', env.jwtSecret).update(ipKeyGenerator(ip)).digest('hex');
}

function scope(req, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const resetAt = new Date(day + 'T00:00:00.000Z');
  resetAt.setUTCDate(resetAt.getUTCDate() + 1);
  return {
    networkId: day + ':network:' + networkIdentifier(req),
    globalId: day + ':global',
    resetAt,
    budget: dailyBudget(),
  };
}

function allowance(scope, networkCount, globalCount) {
  const remaining = Math.max(0, NETWORK_LIMIT - networkCount);
  return {
    limit: NETWORK_LIMIT,
    remaining: Math.min(remaining, Math.max(0, scope.budget - globalCount)),
    resetAt: scope.resetAt.toISOString(),
    maxCharacters: MAX_CHARACTERS,
    maxLines: MAX_LINES,
    available: scope.budget > globalCount && remaining > 0,
    reason: scope.budget === 0 ? 'disabled' : remaining === 0 ? 'network' :
      scope.budget <= globalCount ? 'budget' : null,
  };
}

async function readAllowance(s) {
  const [network, global] = await Promise.all([
    GuestQuota.findById(s.networkId).lean(),
    GuestQuota.findById(s.globalId).lean(),
  ]);
  return allowance(s, network?.count ?? 0, global?.count ?? 0);
}

// Reserve one attempt with an atomic conditional increment. A concurrent
// insert or exhausted bucket can trigger a duplicate _id; retry update-only.
async function reserveBucket(id, limit, expiresAt) {
  if (limit <= 0) return false;
  const filter = { _id: id, count: { $lt: limit } };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
  try {
    const result = await GuestQuota.updateOne(filter, update, { upsert: true });
    return Boolean(result.modifiedCount || result.upsertedCount);
  } catch (error) {
    if (error.code !== 11000) throw error;
    const result = await GuestQuota.updateOne(filter, update);
    return Boolean(result.modifiedCount);
  }
}

async function reserveAttempt(s) {
  const initial = await readAllowance(s);
  if (!initial.available) return false;

  // Reserve the network first so a single exhausted IP cannot drain the
  // global budget. If the global bucket fills concurrently, undo our charge.
  if (!await reserveBucket(s.networkId, NETWORK_LIMIT, s.resetAt)) return false;
  try {
    if (await reserveBucket(s.globalId, s.budget, s.resetAt)) return true;
  } catch (error) {
    // Fail closed if MongoDB cannot confirm a reservation.
    throw error;
  }
  await GuestQuota.updateOne({ _id: s.networkId, count: { $gt: 0 } }, { $inc: { count: -1 } });
  return false;
}

module.exports = { NETWORK_LIMIT, MAX_CHARACTERS, MAX_LINES, scope, readAllowance, reserveAttempt, reserveBucket };
