const PublicError = require('../middleware/publicError');
const { reserveOperation } = require('../middleware/rateLimiters');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const { generateReview } = require('../services/aiReviewService');
const generateSuggestedCode = require('../services/suggestedCode');
const { HISTORY_FIELDS, parseHistoryParams, historyFilter, historyPipeline } = require('../services/historyQuery');
const validateAIOutput = require('../utils/validateAIOutput');

async function createReview(req, res, next) {
  try {
    if (!req.user || !req.user.id) {
      return next(new PublicError('User authentication is required.', 401));
    }

    const { language, sourceCode } = req.body;

    const aiOutput = await generateReview({
      language,
      sourceCode,
    });

    validateAIOutput(aiOutput);

    const review = await Review.create({
      user: req.user.id,
      language,
      sourceCode,
      reviewMode: aiOutput.reviewMode,
      score: aiOutput.score,
      scoreBreakdown: aiOutput.scoreBreakdown,
      summary: aiOutput.summary,
      complexity: aiOutput.complexity,
      suggestedComplexity: aiOutput.suggestedComplexity,
      staticAnalysis: aiOutput.staticAnalysis,
      issues: aiOutput.issues || [],
      strengths: aiOutput.strengths || [],
      improvedCode: aiOutput.improvedCode || '',
      skippedEdits: aiOutput.skippedEdits,
    });

    res.status(201).json({
      success: true,
      data: review,
    });
  } catch (error) {
    next(error);
  }
}

async function suggestCode(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid review ID.' });
  }
  const owner = { _id: req.params.id, user: req.user.id };
  const started = new Date();
  const claim = { ...owner, suggestionStartedAt: started };
  let claimed = false;
  try {
    // Claim only missing suggestions. Recover abandoned jobs after the
    // provider timeout, including when a serverless instance was interrupted.
    const review = await Review.findOneAndUpdate({
      ...owner,
      improvedCode: { $in: [null, /^\s*$/] },
      $or: [
        { suggestionStartedAt: null },
        { suggestionStartedAt: { $lt: new Date(started.getTime() - 120000) } },
      ],
    }, { $set: { suggestionStartedAt: started } }, { timestamps: false });

    if (!review) {
      const existing = await Review.findOne(owner, 'improvedCode reviewMode skippedEdits suggestedComplexity');
      if (!existing) return res.status(404).json({ success: false, message: 'Review not found.' });
      if (existing.improvedCode?.trim()) {
        return res.json({ success: true, data: existing });
      }
      return res.status(409).json({
        success: false, message: 'Code generation is already in progress. Reopen this review in a moment.',
      });
    }

    claimed = true;
    if (!await reserveOperation(req, res, 'review', () =>
      Review.updateOne(claim, { $unset: { suggestionStartedAt: 1 } }, { timestamps: false }).catch(() => {}))) return;
    const suggestion = await generateSuggestedCode(review);
    const saved = await Review.updateOne(claim, {
      $set: suggestion, $unset: { suggestionStartedAt: 1 },
    });
    if (!saved.matchedCount) {
      return res.status(409).json({ success: false, message: 'This review is no longer available. Check History.' });
    }
    return res.json({ success: true, data: suggestion });
  } catch (error) {
    // Release just this request's claim. If the database is offline it expires.
    if (claimed) {
      await Review.updateOne(claim, { $unset: { suggestionStartedAt: 1 } }, { timestamps: false })
        .catch(() => {});
    }
    return next(error);
  }
}

async function getReviews(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  try {
    if (!req.user || !req.user.id) {
      return next(new PublicError('User authentication is required.', 401));
    }

    const reviews = await Review.find({
      user: req.user.id,
    })
      .select('language score scoreBreakdown summary issues createdAt')
      .sort({ createdAt: -1, _id: -1 }).lean();

    res.status(200).json({
      success: true,
      data: reviews,
    });
  } catch (error) {
    next(error);
  }
}

// The interactive clients use this bounded, account-scoped metadata endpoint.
async function getHistoryPage(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const params = parseHistoryParams(req.query);
  if (!params) return res.status(400).json({ success: false, message: 'Choose valid history filters and page size.' });
  try {
    const user = new mongoose.Types.ObjectId(req.user.id);
    const filter = historyFilter(user, params);
    const filtered = params.search || params.language !== 'all' || params.severity !== 'all';
    const totalPromise = Review.countDocuments({ user });
    const [rows, total, matching, included] = await Promise.all([
      Review.aggregate(historyPipeline(filter, params)).exec(),
      totalPromise,
      filtered ? Review.countDocuments(filter) : totalPromise,
      params.include ? Review.findOne({ _id: params.include, user }).select(HISTORY_FIELDS).lean() : null,
    ]);
    return res.json({ success: true, data: rows, total, matching,
      nextPage: params.page * params.limit < matching ? params.page + 1 : null, included });
  } catch {
    return res.status(503).json({ success: false, message: 'Review history is temporarily unavailable. Please retry.' });
  }
}

async function getReviewById(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new PublicError('Invalid review ID.', 400));
    }

    const review = await Review.findOne({
      _id: req.params.id,
      user: req.user.id,
    });

    if (!review) {
      return next(new PublicError('Review not found.', 404));
    }

    res.status(200).json({
      success: true,
      data: review,
    });
  } catch (error) {
    next(error);
  }
}

async function deleteReview(req, res, next) {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new PublicError('Invalid review ID.', 400));
    }

    const review = await Review.findOneAndDelete({
      _id: req.params.id,
      user: req.user.id,
    });

    if (!review) {
      return next(new PublicError('Review not found.', 404));
    }

    res.status(200).json({
      success: true,
      message: 'Review deleted.',
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createReview,
  suggestCode,
  getReviews,
  getHistoryPage,
  getReviewById,
  deleteReview,
};
