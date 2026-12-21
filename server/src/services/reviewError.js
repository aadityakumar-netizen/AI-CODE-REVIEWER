// Provider messages and raw model replies may contain submitted code.
// Only expose fixed, actionable messages to the UI.
class ReviewError extends Error {
  constructor(message, statusCode = 502, retryable = false) {
    super(message);
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

module.exports = ReviewError;
