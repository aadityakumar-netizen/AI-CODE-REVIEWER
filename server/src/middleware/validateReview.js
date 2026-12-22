const { reviewInputError } = require('../../review-input');

function validateReview(req, res, next) {
  const { language, sourceCode } = req.body || {};

  const errors = [];

  if (typeof language !== 'string' || !language.trim()) {
    errors.push('language is required and must be a string.');
  }

  if (typeof sourceCode !== 'string' || !sourceCode.trim()) {
    errors.push('sourceCode is required and must be a string.');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: errors.join(' ') });
  }

  req.body.language = language.trim().toLowerCase();
  const problem = reviewInputError(sourceCode, req.body.language);
  if (problem) return res.status(422).json({ success: false, ...problem });
  next();
}

module.exports = validateReview;
