const PublicError = require('./publicError');

function notFound(req, res, next) {
  next(new PublicError('Route not found.', 404));
}

module.exports = notFound;
