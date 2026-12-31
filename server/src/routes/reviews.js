const express = require('express');

const protect = require('../middleware/auth');
const validateReview = require('../middleware/validateReview');
const { getAnalytics } = require('../controllers/analyticsController');
const { limitOperation } = require('../middleware/rateLimiters');

const {
  createReview,
  suggestCode,
  getReviews,
  getHistoryPage,
  getReviewById,
  deleteReview,
} = require('../controllers/reviewController');

const router = express.Router();

// All review routes require authentication
router.use(protect);

router.post(
  '/',
  validateReview,
  limitOperation('review'),
  createReview
);

router.get('/', getReviews);
router.get('/analytics', getAnalytics);
router.get('/history', getHistoryPage);

router.post('/:id/suggested-code', suggestCode);

router.get('/:id', getReviewById);

router.delete('/:id', deleteReview);

module.exports = router;
