const { verifyToken } = require('../utils/token');
const PublicError = require('./publicError');

function protect(req, res, next) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ') || !header.substring(7).trim()) {
    return next(new PublicError('Not authorized. No token provided.', 401));
  }
  try {
    const token = header.substring(7).trim();
    if (token.length > 4096) throw new Error('Invalid token');
    const decoded = verifyToken(token);
    if (typeof decoded?.id !== 'string' || !/^[a-f0-9]{24}$/i.test(decoded.id) ||
        !Number.isFinite(decoded.exp)) {
      throw new Error('Invalid token claims');
    }
    req.user = { id: decoded.id.toLowerCase() };
    return next();
  } catch {
    return next(new PublicError('Not authorized. Token is invalid or expired.', 401));
  }
}

module.exports = protect;
