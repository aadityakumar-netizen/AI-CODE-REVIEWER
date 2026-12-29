const Review = require('../models/Review');
const { REVIEW_LIMIT, parseFilters, buildQuery, summarize } = require('../services/developerAnalytics');

async function getAnalytics(req,res) {
  res.set('Cache-Control','private, no-store');
  const filters = parseFilters(req.query);
  if (!filters) return res.status(400).json({success:false,message:'Choose a valid analytics date range, language and review mode.'});
  try {
    // Account ID comes exclusively from verified JWT middleware. No source code,
    // model output text or recommendations from free-form user content are read.
    const rows = await Review.find(buildQuery(req.user.id,filters))
      .select('language score scoreBreakdown createdAt staticAnalysis.scoreMode issues.type issues.severity issues.source issues.ruleId')
      .sort({createdAt:-1,_id:-1})
      .limit(REVIEW_LIMIT+1)
      .lean();
    return res.json({success:true,data:summarize(rows,filters)});
  } catch {
    return res.status(503).json({success:false,message:'Developer analytics are temporarily unavailable. Please retry.'});
  }
}

module.exports = { getAnalytics };
