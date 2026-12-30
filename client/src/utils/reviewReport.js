// A single report model serves Markdown, PDF, and the native print fallback.
// Only the fields needed for the report are copied. Auth, review IDs, account
// metadata and raw code are never included by default.
import { LANGUAGE_LABELS } from './languageMismatch.js';

const scores = [
  ['correctness', 'Correctness'], ['security', 'Security'], ['performance', 'Performance'],
  ['maintainability', 'Maintainability'], ['quality', 'Code quality'],
];
const severityOrder = ['critical', 'high', 'medium', 'low'];
const statusLabels = {
  completed: 'Completed', partial: 'Partial', unsupported: 'Unsupported',
  skipped: 'Skipped', unavailable: 'Unavailable',
};
const label = value => typeof value === 'string' && value.trim() ? value.trim() : '';
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const score = value => number(value) !== null && value <= 100 ? value : null;
const positiveInt = value => Number.isInteger(value) && value > 0;
const codeAvailable = value => typeof value === 'string' && Boolean(value.trim());
const field = (name, value) => ({ kind: 'field', name, value });
const text = value => ({ kind: 'text', text: value });
const code = value => ({ kind: 'code', text: value });
const asScore = value => value === null ? 'Not recorded' : `${value}/100`;
const capitalize = value => value ? value[0].toUpperCase() + value.slice(1) : 'Not recorded';

function dateString(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : null;
}

export function reportCodeAvailability(review, suggestion) {
  const suggested = suggestion || review;
  return {
    original: codeAvailable(review.sourceCode),
    suggested: codeAvailable(suggested.improvedCode),
  };
}

function makeFinding(issue, index) {
  const severity = severityOrder.includes(issue.severity) ? capitalize(issue.severity) : 'Unspecified severity';
  const location = positiveInt(issue.line) ? `Line ${issue.line}${positiveInt(issue.column) ? `, column ${issue.column}` : ''}` : 'Not recorded';
  return {
    kind: 'finding',
    title: label(issue.title) || 'Untitled finding',
    severity, type: capitalize(label(issue.type)), index,
    source: issue.source === 'static' ? 'Static analysis' : issue.source === 'ai' ? 'AI' : 'Not recorded',
    location, rule: label(issue.ruleId),
    evidence: issue.source === 'ai' && issue.evidenceStatus === 'matched' ? 'Source location matched; finding remains advisory' : issue.source === 'ai' && issue.evidenceStatus === 'unverified' ? 'Source location could not be verified' : '',
    explanation: label(issue.explanation) || 'Not recorded',
    recommendation: label(issue.suggestion) || 'Not recorded',
  };
}

function complexityFields(prefix, analysis) {
  return [
    field(`${prefix} scope`, label(analysis.scope)),
    field(`${prefix} worst-case time`, label(analysis.time) || 'Unknown'),
    ...(label(analysis.timeReason) ? [field('Time reasoning', label(analysis.timeReason))] : []),
    field(`${prefix} auxiliary space`, label(analysis.space) || 'Unknown'),
    ...(label(analysis.spaceReason) ? [field('Space reasoning', label(analysis.spaceReason))] : []),
    ...(label(analysis.optimization) ? [field('Optimization', label(analysis.optimization))] : []),
  ];
}

export function createReviewReport(review, suggestion, options = {}, exportedAt = new Date()) {
  const result = suggestion || review;
  const available = reportCodeAvailability(review, suggestion);
  const includeOriginal = options.includeOriginal === true && available.original;
  const includeSuggested = options.includeSuggested === true && available.suggested;
  const language = Object.hasOwn(LANGUAGE_LABELS, review.language) ? LANGUAGE_LABELS[review.language] : 'Not recorded';
  const meta = review.staticAnalysis;
  const hybrid = meta?.status === 'completed' || meta?.status === 'partial';
  const issues = Array.isArray(review.issues) ? review.issues.filter(issue => issue && typeof issue === 'object') : [];
  const counts = Object.fromEntries(severityOrder.map(level => [level, issues.filter(issue => issue.severity === level).length]));
  const unspecified = issues.length - Object.values(counts).reduce((sum, value) => sum + value, 0);
  const statics = issues.filter(issue => issue.source === 'static').length;
  const ai = issues.filter(issue => issue.source === 'ai').length;
  const missingSource = issues.length - statics - ai;
  const overall = score(review.score);
  const reportDate = dateString(review.createdAt);
  const exportDate = dateString(exportedAt);
  const sections = [];
  const overview = [
    text(label(review.summary) || 'No summary was recorded.'),
    field('Review method', hybrid ? (meta.status === 'partial' ? 'Partial hybrid review' : 'Hybrid review (static analysis + AI)') : meta ? 'AI review (static analysis not completed)' : 'Analysis method not recorded'),
  ];
  if (label(meta?.engine)) overview.push(field('Static analyzer', label(meta.engine)));
  if (Object.hasOwn(statusLabels, meta?.status)) overview.push(field('Static analysis status', statusLabels[meta.status]));
  if (number(meta?.ruleCount) !== null && hybrid) overview.push(field(meta.status === 'partial' ? 'Rules configured' : 'Rules checked', String(meta.ruleCount)));
  if (meta?.scoreMode === 'hybrid-findings' || meta?.scoreMode === 'ai-heuristics') {
    overview.push(field('Scoring method', meta.scoreMode === 'hybrid-findings' ? 'Finding-based hybrid score' : 'AI heuristic score'));
  }
  overview.push(field('Finding sources', `${statics} static · ${ai} AI${missingSource ? ` · ${missingSource} source not recorded` : ''}`));
  if (meta?.truncated && number(meta.reportedFindings) !== null && number(meta.totalFindings) !== null) {
    overview.push(text(`The static analysis returned ${meta.reportedFindings} of ${meta.totalFindings} findings. This report covers the returned findings only.`));
  }
  if (label(meta?.reason)) overview.push(field('Analysis note', label(meta.reason)));
  const strengths = Array.isArray(review.strengths) ? review.strengths.map(label).filter(Boolean) : [];
  if (strengths.length) overview.push(...strengths.map(value => field('Strength', value)));
  sections.push({ title: 'Review summary', blocks: overview });
  sections.push({ title: 'Score breakdown', blocks: scores.map(([key, name]) => ({ kind: 'score', name, value: score(review.scoreBreakdown?.[key]) })) });
  const sorted = issues.map((issue, index) => ({ issue, index })).sort((a,b) => {
    const rank = entry => severityOrder.includes(entry.issue.severity) ? severityOrder.indexOf(entry.issue.severity) : severityOrder.length;
    return rank(a) - rank(b) || a.index - b.index;
  });
  const findingBlocks = [field('Severity breakdown', `${counts.critical} critical · ${counts.high} high · ${counts.medium} medium · ${counts.low} low${unspecified ? ` · ${unspecified} unspecified` : ''}`)];
  if (sorted.length) findingBlocks.push(...sorted.map(({ issue }, index) => makeFinding(issue,index + 1)));
  else findingBlocks.push(text('No findings were reported. This does not establish that the code is correct or secure.'));
  sections.push({ title: `Findings (${issues.length})`, blocks: findingBlocks });

  const changed = available.suggested && result.improvedCode !== review.sourceCode;
  const skipped = positiveInt(result.skippedEdits) ? result.skippedEdits : 0;
  const originalComplexity = review.complexity;
  const suggestedComplexity = result.suggestedComplexity;
  const complexity = [text('AI estimates; not measured execution or benchmark results.')];
  if (label(originalComplexity?.scope)) {
    complexity.push(...complexityFields('Original', originalComplexity));
    if (changed && !skipped && suggestedComplexity?.scope === originalComplexity.scope) complexity.push(...complexityFields('Suggested', suggestedComplexity));
    else if (changed) complexity.push(text(skipped ? 'Some edits were skipped. These estimates cover only the original code.' : 'No comparable estimate is available for the suggested code.'));
  } else complexity.push(text('No complexity estimates were recorded.'));
  sections.push({ title: 'Complexity estimates', blocks: complexity });
  const suggestionBlocks = [];
  if (available.suggested) {
    suggestionBlocks.push(text(changed ? 'The full AI suggestion is available. Review and test changes before use.' : 'The saved suggestion matches the original code.'));
    if (skipped) suggestionBlocks.push(text(`Partial suggestion: ${skipped} proposed ${skipped === 1 ? 'edit was' : 'edits were'} skipped because they could not be applied reliably.`));
    if (includeSuggested) suggestionBlocks.push(text('Full AI suggestion (not a manually selected draft).'), code(result.improvedCode));
    else suggestionBlocks.push(text('Full suggested code excluded by export settings.'));
  } else suggestionBlocks.push(text('No generated suggested code is available. Exporting does not generate a suggestion.'));
  sections.push({ title: 'Suggested corrections', blocks: suggestionBlocks });
  sections.push({ title: 'Original source code', blocks: [
    includeOriginal ? code(review.sourceCode) : text(available.original ? 'Original code excluded by export settings.' : 'Original code not available.'),
  ] });
  return {
    title: 'Code review report', language, reviewDate: reportDate, exportDate,
    reviewType: review.guest ? 'Guest review (temporary)' : 'Account review',
    overallScore: asScore(overall), findings: issues.length, highPriority: counts.critical + counts.high,
    sections, footerNote: 'Advisory review only. Results are not a guarantee of correctness, security or performance. Verify findings and test code before use.',
    includeOriginal, includeSuggested,
  };
}

function safeMarkdown(value) {
  // Treat all report prose as untrusted text, never Markdown markup or HTML.
  return String(value).replace(/[\r\n]+/g,' ').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/[\\`*_{}[\]#|~!]/g, '\\$&');
}
function fencedCode(value) {
  let longest = 2;
  for (const run of value.matchAll(/`+/g)) longest = Math.max(longest, run[0].length);
  const fence = '`'.repeat(longest + 1);
  return `${fence}\n${value}${value.endsWith('\n') ? '' : '\n'}${fence}`;
}

export function findingDetails(block) {
  return [
    ['Severity', block.severity], ['Category', block.type], ['Source', block.source], ['Location', block.location],
    ...(block.rule ? [['Rule', block.rule]] : []),
    ...(block.evidence ? [['Evidence check', block.evidence]] : []),
    ['Explanation', block.explanation], ['Recommendation', block.recommendation],
  ];
}

export function reportMarkdown(report) {
  const output = [
    '# AI Code Reviewer — Code review report', '',
    `- **Language:** ${safeMarkdown(report.language)}`,
    `- **Review type:** ${safeMarkdown(report.reviewType)}`,
    `- **Review date:** ${safeMarkdown(report.reviewDate || 'Not recorded')}`,
    `- **Exported:** ${safeMarkdown(report.exportDate || 'Not recorded')}`,
    `- **Overall score:** ${report.overallScore}`,
    `- **Findings:** ${report.findings}`, `- **High priority:** ${report.highPriority}`,
  ];
  for (const section of report.sections) {
    output.push('', `## ${safeMarkdown(section.title)}`, '');
    for (const block of section.blocks) {
      if (block.kind === 'code') output.push(fencedCode(block.text), '');
      else if (block.kind === 'text') output.push(safeMarkdown(block.text), '');
      else if (block.kind === 'field') output.push(`- **${safeMarkdown(block.name)}:** ${safeMarkdown(block.value)}`);
      else if (block.kind === 'score') output.push(`- **${safeMarkdown(block.name)}:** ${asScore(block.value)}`);
      else if (block.kind === 'finding') {
        output.push('', `### ${block.index}. ${safeMarkdown(block.title)}`, '');
        for (const [name, value] of findingDetails(block)) output.push(`- **${name}:** ${safeMarkdown(value)}`);
        output.push('');
      }
    }
  }
  output.push('', '---', safeMarkdown(report.footerNote), '');
  return output.join('\n');
}

export function reportFilename(review, extension, exportedAt = new Date()) {
  const lang = review.language === 'c++' ? 'cpp' : Object.hasOwn(LANGUAGE_LABELS, review.language) ? review.language : 'code';
  const stamp = Number.isFinite(exportedAt.getTime()) ? exportedAt.toISOString().slice(0,19).replace(/[:T]/g,'-') : 'report';
  return `ai-code-review-${lang}-${stamp}.${extension === 'pdf' ? 'pdf' : 'md'}`;
}
