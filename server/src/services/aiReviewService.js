const getAIProvider = require('./aiProviders');
const buildReviewPrompt = require('./promptBuilder');
const { initialReviewMode } = require('./reviewFormat');
const { applySuggestedEdits, isUsable } = require('./codeEdits');
const generateSuggestedCode = require('./suggestedCode');
const ReviewError = require('./reviewError');
const extractJson = require('../utils/extractJson');
const validateAIOutput = require('../utils/validateAIOutput');
const normalizeComplexity = require('../utils/normalizeComplexity');
const { withComparison, recoverSuggestion } = require('./suggestionComparison');
const buildImprovedCode = require('../utils/buildImprovedCode');
const { analyzeStatic, mergeFindings } = require('./staticAnalysis');
const { prepareAIFindings } = require('./findingEvidence');
const {
  calculateScoreBreakdown,
  calculateFinalScore,
} = require('../utils/calculateScore');

function buildFallbackSummary(issues) {
  if (!issues.length) {
    return 'No significant issues were identified in the submitted code.';
  }

  const highestSeverity = ['critical', 'high', 'medium', 'low'].find((severity) =>
    issues.some((issue) => issue.severity === severity)
  );

  return `${issues.length} issue${issues.length === 1 ? '' : 's'} identified; the most serious finding is ${highestSeverity}-severity.`;
}

// Optional fields can be cut off or contain unescaped source text. Keep
// complete findings, including complexity when only the code field broke.
function readFindingsPrefix(raw) {
  if (typeof raw !== 'string') return null;
  for (const field of [/,\s*"(?:improvedCode|edits)"\s*:/, /,\s*"complexity"\s*:/]) {
    const end = raw.search(field);
    if (end < 0) continue;
    try {
      const result = JSON.parse(raw.slice(0, end) + '}');
      if (typeof result.summary === 'string' && result.summary.trim() &&
          Array.isArray(result.issues) && Array.isArray(result.strengths)) return result;
    } catch {
      // Never count an incomplete issue as a completed review.
    }
  }
  return null;
}

function parseReview(rawResponse, sourceCode, language, mode, analysis, findingsOnly = false) {
  let output;
  try {
    output = extractJson(rawResponse);
  } catch {
    output = recoverSuggestion(rawResponse);
    if (!output) {
      output = readFindingsPrefix(rawResponse);
      mode = 'findings';
      if (!output) {
        throw new ReviewError('Could not extract valid JSON from the AI response. Please retry.', 502, true);
      }
    }
  }

  // A malformed response must not silently turn into a perfect review.
  if (!Array.isArray(output?.issues) || output.issues.some(issue => !issue ||
      !['bug','security','performance','style'].includes(issue.type) ||
      !['low','medium','high','critical'].includes(issue.severity) ||
      !['title', 'explanation', 'suggestion'].every(key =>
        typeof issue[key] === 'string' && issue[key].trim()))) {
    throw new ReviewError('The AI returned incomplete findings. Please retry.', 502, true);
  }

  // Match model-quoted evidence to source; never trust provider locations,
  // provenance, rule IDs or arbitrary fields. Unlocalized findings remain
  // advisory, without a misleading editor marker or PR inline location.
  const aiIssues = prepareAIFindings(sourceCode, output.issues);
  const scoreBreakdown = calculateScoreBreakdown({ sourceCode, issues: aiIssues, findingsOnly: true });
  const review = {
    summary: typeof output.summary === 'string' && output.summary.trim()
      ? output.summary : buildFallbackSummary(aiIssues),
    issues: aiIssues,
    complexity: normalizeComplexity(output.complexity),
    strengths: Array.isArray(output.strengths)
      ? output.strengths.filter(value => typeof value === 'string') : [],
    improvedCode: '',
    reviewMode: mode,
    scoreBreakdown,
    score: calculateFinalScore(scoreBreakdown),
  };

  try {
    validateAIOutput(review);
  } catch {
    throw new ReviewError('The AI returned invalid findings. Please retry.', 502, true);
  }

  const { issues: staticIssues, ...staticMeta } = analysis;
  const hybrid = ['completed', 'partial'].includes(staticMeta.status);
  const issues = hybrid ? mergeFindings(staticIssues, aiIssues) : aiIssues;
  review.issues = issues;
  review.staticAnalysis = { ...staticMeta, scoreMode: hybrid ? 'hybrid-findings' : 'ai-heuristics' };
  review.scoreBreakdown = calculateScoreBreakdown({ sourceCode, issues, findingsOnly: hybrid });
  review.score = calculateFinalScore(review.scoreBreakdown);
  if (typeof output.summary !== 'string' || !output.summary.trim()) review.summary = buildFallbackSummary(issues);
  else if (hybrid && staticIssues.length && !aiIssues.length) review.summary = buildFallbackSummary(issues);

  // The automatic PR route only posts findings, not proposed code.
  if (findingsOnly) return review;
  if (mode === 'full') {
    const code = output.improvedCode || buildImprovedCode({ sourceCode, issues });
    if (isUsable(code, sourceCode, language, analysis)) review.improvedCode = code;
    // A local fallback was never analyzed by the provider.
    if (!output.improvedCode) return review;
  } else {
    const edits = applySuggestedEdits(sourceCode, output.edits, language, false, analysis);
    if (edits) Object.assign(review, edits);
  }
  return withComparison(review, review.complexity, output.suggestedComplexity);
}

async function generateReview({ language, sourceCode, singleAttempt = false, changedLines }, provider = getAIProvider()) {
  const analysis = analyzeStatic(language, sourceCode, { changedLines });
  async function requestReview(mode, timeoutMs) {
    const prompt = buildReviewPrompt({ language, sourceCode, mode, staticAnalysis: analysis, changedLines });
    const raw = await provider.complete(prompt, { mode, timeoutMs });
    return parseReview(raw, sourceCode, language, mode, analysis, Boolean(changedLines));
  }

  let review;
  try {
    review = await requestReview(changedLines ? 'findings' : initialReviewMode(sourceCode), 90000);
  } catch (error) {
    if (singleAttempt || !error.retryable) throw error;
    // Request a compact report with one targeted fix. This is already
    // the second call, so don't start another generation afterwards.
    return requestReview('findings', 60000);
  }
  if (!singleAttempt && !review.improvedCode && review.issues.length) {
    try {
      const suggestion = await generateSuggestedCode(
        { language, sourceCode, issues: review.issues, complexity: review.complexity }, provider, { afterReview: true, originalAnalysis: analysis }
      );
      Object.assign(review, suggestion);
    } catch (error) {
      // Keep the validated report if the optional code request fails.
      if (!(error instanceof ReviewError)) throw error;
    }
  }
  return review;
}

module.exports = { generateReview };
