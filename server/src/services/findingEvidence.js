// Confirm that an AI-provided source fragment really occurs in the original
// snippet. This verifies location only, never the meaning of the finding.
// Do not persist the fragment (it may itself contain confidential code).
const MAX_EVIDENCE = 240;
const PRIORITY = { critical:4, high:3, medium:2, low:1 };

function sourceLines(sourceCode) {
  return sourceCode.split(/\r\n?|\n/);
}

function locateEvidence(lines, line, evidence) {
  if (typeof evidence !== 'string' || evidence.length > MAX_EVIDENCE ||
      /[\r\n]/.test(evidence)) return null;
  const fragment = evidence.trim();
  // Closing braces and other tiny punctuation fragments are not useful anchors.
  if (fragment.length < 4 || !/[\p{L}\p{N}_$]/u.test(fragment)) return null;
  if (Number.isInteger(line) && line >= 1 && line <= lines.length &&
      lines[line - 1].includes(fragment)) return line;
  // A model may miscount lines. Correct only an unambiguous match.
  let match = null;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(fragment)) continue;
    if (match !== null) return null;
    match = i + 1;
  }
  return match;
}

function normalize(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g,' ') : '';
}

function prepareAIFindings(sourceCode, issues) {
  const lines = sourceLines(sourceCode);
  const unique = new Map();
  for (const {type,severity,line,title,explanation,suggestion,evidence} of issues) {
    const location = locateEvidence(lines, line, evidence);
    const issue = {source:'ai',type,severity,line:location,title,explanation,suggestion,
      evidenceStatus: location === null ? 'unverified' : 'matched'};
    // Only exact normalized duplicates are removed. Distinct explanations,
    // locations or categories may describe separate problems.
    const key = JSON.stringify([issue.type, location, normalize(title), normalize(explanation), normalize(suggestion), typeof evidence === 'string' ? evidence.trim() : '']);
    const previous = unique.get(key);
    if (!previous || PRIORITY[severity] > PRIORITY[previous.severity]) unique.set(key, issue);
  }
  return [...unique.values()];
}

module.exports = { locateEvidence, prepareAIFindings };
