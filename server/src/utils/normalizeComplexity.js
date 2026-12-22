// Complexity is optional. A missing or malformed estimate must not discard
// the review, change its score, or trigger another provider call.
function shortText(value, limit = 500) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= limit && !/^(null|n\/a|none)$/i.test(text) ? text : null;
}

function bound(value) {
  const text = shortText(value, 80);
  if (!text || !/^O\([\p{L}\p{N} ()+*/^!.,_×·√−-]+\)$/u.test(text)) return null;
  if (!/[\p{L}\p{N}]/u.test(text.slice(2)) || /\(\s*\)|\b(unknown|undefined|null)\b/i.test(text)) return null;
  // Allow nested calls such as O(n log(log n)), but only one expression.
  let depth = 0;
  for (let i = 1; i < text.length; i++) {
    if (text[i] === '(') depth++;
    if (text[i] === ')') depth--;
    if (depth === 0 && i !== text.length - 1) return null;
  }
  return depth === 0 ? text : null;
}

function normalizeComplexity(value) {
  const scope = shortText(value?.scope);
  if (!scope) return undefined;

  const time = bound(value.time);
  const space = bound(value.space);
  const timeReason = (time || value.time === null) ? shortText(value.timeReason) : null;
  const spaceReason = (space || value.space === null) ? shortText(value.spaceReason) : null;
  if (!timeReason && !spaceReason) return undefined;

  return {
    scope,
    time: timeReason ? time : null,
    timeReason,
    space: spaceReason ? space : null,
    spaceReason,
    optimization: shortText(value.optimization),
  };
}

module.exports = normalizeComplexity;
