const express = require('express');
const validateReview = require('../middleware/validateReview');
const { generateReview } = require('../services/aiReviewService');
const validateAIOutput = require('../utils/validateAIOutput');
const { MAX_CHARACTERS, MAX_LINES, scope, readAllowance, reserveAttempt } = require('../services/guestAllowance');

const router = express.Router();

// Guest results are transient and must never be cached by a shared proxy.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function unavailable(res) {
  return res.status(503).json({ success: false, message: 'Guest reviews are temporarily unavailable. Please try again later or sign in.' });
}

router.get('/allowance', async (req, res) => {
  try {
    return res.json({ success: true, data: await readAllowance(scope(req)) });
  } catch {
    return unavailable(res);
  }
});

function validateGuestSize(req, res, next) {
  const code = req.body?.sourceCode;
  if (typeof code === 'string' &&
      (code.length > MAX_CHARACTERS || code.split(/\r\n?|\n/, MAX_LINES + 1).length > MAX_LINES)) {
    return res.status(413).json({
      success: false,
      message: 'Guest reviews support up to 6,000 characters and 180 lines. Sign in to review larger files.',
    });
  }
  next();
}

router.post('/', validateGuestSize, validateReview, async (req, res, next) => {
  let limits;
  try {
    const s = scope(req);
    const reserved = await reserveAttempt(s);
    if (!reserved) {
      limits = await readAllowance(s);
      res.set('Retry-After', String(Math.max(1, Math.ceil((s.resetAt - Date.now()) / 1000))));
      return res.status(limits.reason === 'disabled' ? 503 : 429).json({
        success: false,
        message: limits.reason === 'network'
          ? 'Your network has used its guest reviews for today. Sign in to continue.'
          : 'Guest reviews are unavailable or the daily site-wide allowance is exhausted. Sign in or try again tomorrow.',
        allowance: limits,
      });
    }
  } catch {
    // No AI call without an authoritative reservation.
    return unavailable(res);
  }

  try {
    const { language, sourceCode } = req.body;
    // One bounded model call per guest attempt; no automatic recovery or
    // extra suggested-code generation. The registered flow remains unchanged.
    const output = await generateReview({ language, sourceCode, singleAttempt: true });
    validateAIOutput(output);
    return res.status(200).json({
      success: true,
      data: { ...output, language, sourceCode, guest: true },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
