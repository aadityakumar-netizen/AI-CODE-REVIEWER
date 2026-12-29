const express = require('express');

const protect = require('../middleware/auth');
const validateReview = require('../middleware/validateReview');
const { getAnalytics } = require('../controllers/analyticsController');
const { reviewCreationLimiter } = require('../middleware/rateLimiters');

const {
  createReview,
  suggestCode,
  getReviews,
  getReviewById,
  deleteReview,
} = require('../controllers/reviewController');

const router = express.Router();

// All review routes require authentication
router.use(protect);

router.post(
  '/',
  validateReview,
  reviewCreationLimiter,
  createReview
);

router.get('/', getReviews);
router.get('/analytics', getAnalytics);

router.post('/:id/suggested-code', reviewCreationLimiter, suggestCode);

router.get('/:id', getReviewById);

router.delete('/:id', deleteReview);

module.exports = router;
