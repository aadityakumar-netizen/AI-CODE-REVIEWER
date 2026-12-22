const getAIProvider = require('./aiProviders');
const { buildSuggestionPrompt } = require('./promptBuilder');
const { initialReviewMode } = require('./reviewFormat');
const { applySuggestedEdits, isUsable } = require('./codeEdits');
const ReviewError = require('./reviewError');

// A code-only reply has more room than the original issue report plus code.
// Above this limit avoid repeating the whole file, even on the last attempt.
function recoveryMode(sourceCode) {
  return sourceCode.length <= 12000 ? 'code' : 'lineEdits';
}

function readCodeBlock(raw) {
  const block = raw.trim().match(/^```[^\r\n`]*\r?\n([\s\S]*?)\r?\n```$/);
  return block?.[1];
}

async function requestSuggestion(review, provider, mode, timeoutMs) {
  const { sourceCode, language } = review;
  const raw = await provider.complete(buildSuggestionPrompt(review, mode), { mode, timeoutMs });
  if (typeof raw !== 'string') return null;
  if (mode === 'code') {
    const improvedCode = readCodeBlock(raw);
    return isUsable(improvedCode, sourceCode, language) ? { improvedCode, reviewMode: 'full' } : null;
  }

  let edits;
  try {
    edits = JSON.parse(raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'))?.edits;
  } catch {
    return null;
  }
  return applySuggestedEdits(sourceCode, edits, language, mode === 'lineEdits');
}

// The initial review already consumed one request. Only a button click
// starts with a fresh two-request budget, bounded by the database lease.
async function generateSuggestedCode(review, provider = getAIProvider(), { afterReview = false } = {}) {
  const first = initialReviewMode(review.sourceCode) === 'full' ? 'code' : 'editsOnly';
  const modes = afterReview
    ? [recoveryMode(review.sourceCode)]
    : [first, first === 'code' ? 'editsOnly' : recoveryMode(review.sourceCode)];

  for (const [index, mode] of modes.entries()) {
    try {
      const result = await requestSuggestion(review, provider, mode, index === 0 ? 60000 : 45000);
      if (result) return result;
    } catch (error) {
      if (!error.retryable || index === modes.length - 1) throw error;
    }
  }
  throw new ReviewError('No proposed change passed the checks. Your review is saved. Try reviewing a smaller section.', 422);
}

module.exports = generateSuggestedCode;
