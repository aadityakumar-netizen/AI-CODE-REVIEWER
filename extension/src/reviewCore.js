'use strict';

const LANGUAGES = Object.freeze({
  javascript: 'javascript', javascriptreact: 'javascript',
  typescript: 'typescript', typescriptreact: 'typescript',
  python: 'python', cpp: 'c++', c: 'c++', java: 'java', go: 'go',
});
const MAX_CHARACTERS = 80000;
const MAX_LINES = 2500;

function languageFor(id) {
  return Object.hasOwn(LANGUAGES, id) ? LANGUAGES[id] : null;
}
function sourceProblem(sourceCode) {
  if (typeof sourceCode !== 'string' || !sourceCode.trim()) return 'Select non-empty source code to review.';
  if (sourceCode.length > MAX_CHARACTERS || sourceCode.split(/\r\n?|\n/, MAX_LINES + 1).length > MAX_LINES) {
    return 'Review a smaller selection (up to 80,000 characters and 2,500 lines).';
  }
  return null;
}
function issueLocation(issue, snapshot) {
  const lines = snapshot.sourceCode.split(/\r\n?|\n/);
  if (!Number.isInteger(issue?.line) || issue.line < 1 || issue.line > lines.length) return null;
  const line = snapshot.startLine + issue.line - 1;
  const relative = Number.isInteger(issue.column) && issue.column > 0 ? issue.column - 1 : 0;
  const offset = issue.line === 1 ? snapshot.startCharacter : 0;
  const character = offset + Math.min(relative, lines[issue.line - 1].length);
  return { line, character };
}
function provenance(issue) {
  return issue?.source === 'static' ? 'Static' : 'AI';
}
function text(value, limit = 1000) {
  // Model output is untrusted. Strip terminal/control chars and cap display.
  return typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, limit) : '';
}
function normalizeReview(data) {
  if (!data || typeof data.summary !== 'string' || !Number.isFinite(data.score) || data.score < 0 || data.score > 100 || !Array.isArray(data.issues)) {
    throw new Error('The review service returned an invalid report.');
  }
  const issues = data.issues.filter(issue => issue && typeof issue.title === 'string').slice(0, 100).map(issue => ({
    line: Number.isInteger(issue.line) ? issue.line : null,
    column: Number.isInteger(issue.column) ? issue.column : null,
    title: text(issue.title, 240),
    explanation: text(issue.explanation),
    suggestion: text(issue.suggestion),
    severity: ['critical','high','medium','low'].includes(issue.severity) ? issue.severity : 'medium',
    source: issue.source === 'static' ? 'static' : 'ai',
    ruleId: issue.source === 'static' ? text(issue.ruleId, 80) : '',
  }));
  return {
    score: data.score,
    summary: text(data.summary, 4000),
    issues,
    staticAnalysis: ['completed','partial','unsupported','skipped','unavailable'].includes(data.staticAnalysis?.status) ? data.staticAnalysis.status : 'unavailable',
    engine: text(data.staticAnalysis?.engine, 80) || 'Static analysis',
    ruleCount: Number.isInteger(data.staticAnalysis?.ruleCount) ? data.staticAnalysis.ruleCount : 0,
    improvedCode: typeof data.improvedCode === 'string' && data.improvedCode.length <= 200000 ? data.improvedCode : '',
  };
}
function reportLines(review, snapshot, stale = false) {
  const staticCount = review.issues.filter(issue => issue.source === 'static').length;
  const hybrid = ['completed','partial'].includes(review.staticAnalysis);
  const lines = [
    'AI CODE REVIEWER',
    'Score: ' + review.score + '/100',
    (hybrid ? 'Hybrid review · ' + review.engine + (review.staticAnalysis === 'partial' ? ' (partial scan)' : ' · ' + review.ruleCount + ' rules checked') + ' + AI' : 'AI review · Static analysis not available'),
    staticCount + ' static findings · ' + (review.issues.length - staticCount) + ' AI findings',
    stale ? 'The document changed while reviewing. Locations refer to the submitted snapshot; no diagnostics were added.' : 'Advisory findings. No source files were modified.',
    '', 'Summary', review.summary, '', 'Findings',
  ];
  if (!review.issues.length) lines.push('No findings reported. This does not guarantee correctness or security.');
  for (const issue of review.issues) {
    const location = issueLocation(issue, snapshot);
    lines.push('', '[' + issue.severity.toUpperCase() + ' · ' + provenance(issue) + (issue.ruleId ? ' · ' + issue.ruleId : '') + '] ' + issue.title,
      location ? 'Editor line ' + (location.line + 1) + ', column ' + (location.character + 1) : 'No verified source location',
      issue.explanation, 'Suggestion: ' + issue.suggestion);
  }
  lines.push('', review.improvedCode.trim() ? 'Run AI Code Reviewer: Open Suggested Code to inspect a read-only proposed revision.' : 'No suggested code was returned. You can view the saved review in website History.',
    'Review saved to your AI Code Reviewer account History.');
  return lines;
}
module.exports = { languageFor, sourceProblem, issueLocation, provenance, normalizeReview, reportLines, MAX_CHARACTERS, MAX_LINES };
