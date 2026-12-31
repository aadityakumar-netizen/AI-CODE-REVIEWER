const { credentials } = require('../controllers/authController');

// Use the same validator for rate-limit identity and database lookup.
function validateCredentials(registering) {
  return (req, res, next) => {
    const input = credentials(req.body, registering);
    if (!input) return res.status(400).json({
      success: false,
      message: registering
        ? 'Enter a valid email and a password of at least 15 characters (up to 72 UTF-8 bytes).'
        : 'Enter a valid email and password.',
    });
    req.body = input;
    next();
  };
}
module.exports = validateCredentials;
