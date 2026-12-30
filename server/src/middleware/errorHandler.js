const PublicError = require('./publicError');
const ReviewError = require('../services/reviewError');

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let statusCode = 500;
  let message = 'Something went wrong on the server. Please try again later.';

  if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'The request exceeds 1 MiB. Split the file into smaller sections and try again.';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON request body.';
  } else if (err.type === 'encoding.unsupported' || err.type === 'charset.unsupported') {
    statusCode = 415;
    message = 'Unsupported request encoding.';
  } else if (err.name === 'CastError' || err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Invalid request data.';
  } else if (err instanceof PublicError || err instanceof ReviewError) {
    if (Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode <= 599) {
      statusCode = err.statusCode;
      message = err.message;
    }
  }

  // Do not log request bodies, credentials, database errors or provider replies.
  // Fixed status-only diagnostics are sufficient for aggregate error monitoring.
  if (statusCode >= 500) console.error('API request failed:', statusCode);
  res.status(statusCode).json({ success: false, message });
}

module.exports = errorHandler;
