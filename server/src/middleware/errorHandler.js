const PublicError = require('./publicError');
const ReviewError = require('../services/reviewError');
const { recordApiError } = require('../services/observability');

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
  // Fixed categories and status codes correlate with the request log.
  if (statusCode >= 500) {
    const kind = err instanceof ReviewError ? 'review_failure' :
      err instanceof PublicError ? 'public_error' : 'unexpected';
    recordApiError(kind, statusCode);
  }
  res.status(statusCode).json({ success: false, message });
}

module.exports = errorHandler;
