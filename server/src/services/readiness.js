const mongoose = require('mongoose');
const connectDB = require('../config/db');

// Coalesce simultaneous probes and cache both outcomes briefly. Bound the
// response time independently of MongoDB's existing connection retry behavior.
function createReadinessCheck({ connect, ping, ttlMs = 10000, timeoutMs = 4000, now = Date.now }) {
  let cached;
  let inFlight;
  return async function check() {
    if (cached && now() < cached.expiresAt) return cached.ready;
    if (inFlight) return inFlight;
    let timer;
    let expired = false;
    const work = async () => {
      await connect();
      if (expired) return false;
      await ping();
      return true;
    };
    inFlight = Promise.race([
      Promise.resolve().then(work).catch(() => false),
      new Promise(resolve => { timer = setTimeout(() => { expired = true; resolve(false); }, timeoutMs); }),
    ]).then(ready => {
      cached = { ready, expiresAt: now() + ttlMs };
      return ready;
    }).finally(() => {
      clearTimeout(timer);
      inFlight = null;
    });
    return inFlight;
  };
}

const checkReadiness = createReadinessCheck({
  connect: connectDB,
  ping: async () => {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) throw new Error('Database unavailable');
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 3000 });
  },
});

module.exports = { checkReadiness, createReadinessCheck };
