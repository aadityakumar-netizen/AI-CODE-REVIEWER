const getAIProvider = require('./aiProviders');
const { buildSuggestionPrompt } = require('./promptBuilder');
const { initialReviewMode } = require('./reviewFormat');
const { applySuggestedEdits, createSuggestionValidator } = require('./codeEdits');
const { withComparison, recoverSuggestion } = require('./suggestionComparison');
const ReviewError = require('./reviewError');
const { reviewInputError } = require('../../review-input');

// A code-only reply has more room than the original issue report plus code.
// Above this limit avoid repeating the whole file, even on the last attempt.
function recoveryMode(sourceCode) {
  return sourceCode.length <= 12000 ? 'code' : 'lineEdits';
}

function readCodeBlock(raw, compare) {
  const block = raw.trim().match(/^```[^\r\n`]*\r?\n([\s\S]*?)\r?\n```(?:\s*\r?\n([\s\S]*))?$/);
  if (!block) return null;
  const result = { improvedCode: block[1] };
  if (block[2]) {
    const tail = block[2].trim().replace(/^```json\s*/i, '').replace(/\s*```$/, '');
    if (!compare || !/^\{\s*"suggestedComplexity"\s*:/.test(tail)) return null;
    try {
      result.suggestedComplexity = JSON.parse(tail).suggestedComplexity;
    } catch {
      // A missing or malformed estimate does not invalidate the fenced code.
    }
  }
  return result;
}

async function requestSuggestion(review, provider, mode, timeoutMs, usable) {
  const { sourceCode, language, complexity } = review;
  const compare = Boolean(complexity?.scope);
  const raw = await provider.complete(buildSuggestionPrompt(review, mode), { mode, timeoutMs, compare });
  if (typeof raw !== 'string') return null;
  if (mode === 'code') {
    const block = readCodeBlock(raw, compare);
    if (!usable(block?.improvedCode)) return null;
    return withComparison({ improvedCode: block.improvedCode, reviewMode: 'full' }, complexity, block.suggestedComplexity);
  }

  let output;
  try {
    output = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
  } catch {
    output = recoverSuggestion(raw);
  }
  const suggestion = applySuggestedEdits(sourceCode, output?.edits, language, mode === 'lineEdits', undefined, usable);
  return withComparison(suggestion, complexity, output?.suggestedComplexity);
}

// The initial review already consumed one request. Only a button click
// starts with a fresh two-request budget, bounded by the database lease.
async function generateSuggestedCode(review, provider = getAIProvider(), { afterReview = false, originalAnalysis } = {}) {
  // Older entries may predate input validation. Never send prose from History.
  if (!afterReview) {
    const problem = reviewInputError(review.sourceCode || '', review.language);
    if (problem) throw new ReviewError(problem.message, 422);
  }
  const first = initialReviewMode(review.sourceCode) === 'full' ? 'code' : 'editsOnly';
  const modes = afterReview
    ? [recoveryMode(review.sourceCode)]
    : [first, first === 'code' ? 'editsOnly' : recoveryMode(review.sourceCode)];

  const usable = createSuggestionValidator(review.sourceCode, review.language, originalAnalysis);
  for (const [index, mode] of modes.entries()) {
    try {
      const result = await requestSuggestion(review, provider, mode, index === 0 ? 60000 : 45000, usable);
      if (result) return result;
    } catch (error) {
      if (!error.retryable || index === modes.length - 1) throw error;
    }
  }
  throw new ReviewError('No proposed change passed the checks. Your review is saved. Try reviewing a smaller section.', 422);
}

module.exports = generateSuggestedCode;
