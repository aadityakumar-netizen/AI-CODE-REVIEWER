const PrIntegration = require('../models/PrIntegration');
const policy = require('../services/prReviewPolicy');
const { generateReview } = require('../services/aiReviewService');
const { reviewInputError } = require('../../review-input');

function noStore(res) { res.set('Cache-Control', 'no-store'); }
function statusOf(record) {
  return record ? { repository: record.repository, createdAt: record.createdAt, lastUsedAt: record.lastUsedAt } : null;
}

async function getIntegration(req, res) {
  noStore(res);
  try {
    const [record, allowance] = await Promise.all([PrIntegration.findById(req.user.id).lean(), policy.allowance(req.user.id)]);
    return res.json({ success: true, data: { integration: statusOf(record), allowance } });
  } catch {
    return res.status(503).json({ success: false, message: 'Automatic review settings are temporarily unavailable.' });
  }
}

async function createIntegration(req, res) {
  noStore(res);
  const repository = policy.normalizeRepository(req.body?.repository);
  if (!repository || req.body?.consent !== true) {
    return res.status(400).json({ success: false, message: 'Enter a valid GitHub repository and confirm code processing.' });
  }
  const token = policy.createToken();
  try {
    // Re-creating the integration invalidates any existing secret immediately.
    const record = await PrIntegration.findOneAndUpdate({ _id: req.user.id }, {
      $set: { repository, tokenHash: policy.tokenHash(token), createdAt: new Date(), lastUsedAt: null },
    }, { upsert: true, new: true, runValidators: true });
    return res.status(201).json({ success: true, data: { integration: statusOf(record), token } });
  } catch {
    return res.status(503).json({ success: false, message: 'Could not create an automatic review token. Please retry.' });
  }
}

async function revokeIntegration(req, res) {
  noStore(res);
  try {
    await PrIntegration.deleteOne({ _id: req.user.id });
    return res.json({ success: true, data: { integration: null } });
  } catch {
    return res.status(503).json({ success: false, message: 'Could not revoke the token. Please retry.' });
  }
}

async function reviewPullFile(req, res) {
  noStore(res);
  const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!policy.isReviewToken(token)) return res.status(401).json({ success: false, message: 'A valid automatic review token is required.' });
  const input = policy.validateFile(req.body);
  if (input.status) return res.status(input.status).json({ success: false, message: input.message });
  try {
    const integration = await PrIntegration.findOne({ tokenHash: policy.tokenHash(token), repository: input.repository }).lean();
    if (!integration) return res.status(401).json({ success: false, message: 'Token is invalid, revoked, or scoped to another repository.' });
    const problem = reviewInputError(input.sourceCode, input.language);
    if (problem) return res.status(422).json({ success: false, message: 'The changed file could not be recognized as supported source code.' });
    if (!await policy.reserve(integration._id.toString())) {
      return res.status(429).json({ success: false, message: 'Automatic review allowance exhausted. Try after 00:00 UTC.' });
    }
    // One model attempt per file, no automatic retries or suggested-code call.
    // This route does not save source code or review results in app history.
    const result = await generateReview({ language: input.language, sourceCode: input.sourceCode,
      singleAttempt: true, changedLines: input.changedLines });
    const changed = new Set(input.changedLines);
    const issues = result.issues.filter(issue => changed.has(issue.line)).slice(0, 12);
    const meta = result.staticAnalysis;
    const cappedStatic = meta?.truncated ? Math.max(0, (meta.totalFindings || 0) - (meta.reportedFindings || 0)) : 0;
    await PrIntegration.updateOne({ _id: integration._id, tokenHash: policy.tokenHash(token) }, { $set: { lastUsedAt: new Date() } });
    return res.json({ success: true, data: {
      analysis: result.staticAnalysis?.status || 'unavailable',
      issues: issues.map(({ source, ruleId, line, title, severity, type, explanation, suggestion }) => ({
        source, ruleId, line, title, severity, type, explanation, suggestion,
      })),
      omittedFindings: result.issues.length - issues.length + cappedStatic,
    } });
  } catch {
    // Do not log submitted source, token hashes, or raw provider errors.
    return res.status(502).json({ success: false, message: 'Automatic review could not complete. An attempted AI call counts toward the allowance.' });
  }
}

module.exports = { getIntegration, createIntegration, revokeIntegration, reviewPullFile };
