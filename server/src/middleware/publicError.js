// Only explicitly classified application errors may expose messages to clients.
class PublicError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

module.exports = PublicError;
