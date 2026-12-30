const { isIP } = require('node:net');
const { ipKeyGenerator } = require('express-rate-limit');

// Only the hosting boundary's protected header is trusted on Vercel.
// A direct deployment never trusts arbitrary caller-supplied forwarding headers.
function clientNetwork(req) {
  const ip = process.env.VERCEL === '1'
    ? req.get('x-vercel-forwarded-for')?.trim()
    : req.socket?.remoteAddress;
  if (!ip || !isIP(ip)) return null;
  return ipKeyGenerator(ip);
}

module.exports = clientNetwork;
