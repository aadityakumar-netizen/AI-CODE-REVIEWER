const getAIProvider = require('./aiProviders');
const { buildSuggestionPrompt } = require('./promptBuilder');
const { initialReviewMode, applySuggestedEdits } = require('./reviewFormat');
const ReviewError = require('./reviewError');

async function generateSuggestedCode(review, provider = getAIProvider()) {
  const { sourceCode } = review;
  const reviewMode = initialReviewMode(sourceCode);
  const mode = reviewMode === 'full' ? 'code' : 'editsOnly';
  const raw = await provider.complete(buildSuggestionPrompt(review, mode), {
    mode, timeoutMs: 90000,
  });

  let improvedCode;
  if (mode === 'code') {
    // A single closed block keeps C++ quotes out of JSON and rejects cut-off replies.
    const block = raw.trim().match(/^```[^\r\n`]*\r?\n([\s\S]*?)\r?\n```$/);
    if (block && !/^[ \t]*```/m.test(block[1])) improvedCode = block[1];
  } else {
    let edits;
    try {
      edits = JSON.parse(raw)?.edits;
    } catch {
      // Never apply an incomplete set of edits or expose the provider response.
    }
    improvedCode = applySuggestedEdits(sourceCode, edits);
  }
  if (!improvedCode?.trim() || improvedCode.trim() === sourceCode.trim()) {
    throw new ReviewError('The AI did not return a usable change. Your review is saved. You can try again.', 422);
  }
  return { improvedCode, reviewMode };
}

module.exports = generateSuggestedCode;
