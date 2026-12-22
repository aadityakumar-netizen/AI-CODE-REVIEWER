const normalizeComplexity = require('../utils/normalizeComplexity');

// The model analyzed the whole change. Never attach its estimate to a
// partially applied patch, a different operation or a replacement from a retry.
function withComparison(suggestion, original, estimate) {
  if (!suggestion?.improvedCode || suggestion.skippedEdits || !original?.scope) return suggestion;
  const after = normalizeComplexity(estimate);
  if (!after || after.scope !== original.scope) return suggestion;
  const { scope, time, timeReason, space, spaceReason } = after;
  return { ...suggestion, suggestedComplexity: { scope, time, timeReason, space, spaceReason } };
}

// A cut-off comparison is optional. Recover only a complete JSON prefix
// with the actual suggestion intact, never a fragment of source or an edit.
function recoverSuggestion(raw) {
  if (typeof raw !== 'string') return null;
  const end = raw.search(/,\s*"suggestedComplexity"\s*:/);
  if (end < 0) return null;
  try {
    const prefix = raw.slice(0, end).trim().replace(/^```(?:json)?\s*/i, '');
    const value = JSON.parse(prefix + '}');
    if (typeof value.improvedCode === 'string' || Array.isArray(value.edits)) return value;
  } catch {
    // Normal review and code recovery still handle malformed suggestions.
  }
  return null;
}

// Providers may signal a length limit before the response reaches the parser.
// Allow the usual validation to run if just the final estimate was clipped.
function hasCompleteSuggestion(raw, mode) {
  if (typeof raw !== 'string') return false;
  if (mode === 'code') return /\n```\s*(?:```json\s*)?\{\s*"suggestedComplexity"\s*:/i.test(raw);
  return Boolean(recoverSuggestion(raw));
}

module.exports = { withComparison, recoverSuggestion, hasCompleteSuggestion };
