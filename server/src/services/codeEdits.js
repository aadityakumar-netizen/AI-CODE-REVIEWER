const { parse } = require('@babel/parser');
const { analyzeStatic } = require('./staticAnalysis');

// Parse only. Submitted and generated code must never run on the server.
function parses(code, language) {
  if (language === 'python') {
    const { parser } = require('@lezer/python');
    const cursor = parser.parse(code.replace(/\r(?!\n)/g, '\n')).cursor();
    do { if (cursor.type.isError) return false; } while (cursor.next());
    return true;
  }
  if (language !== 'javascript' && language !== 'typescript') return true;
  const plugins = language === 'typescript' ? ['typescript'] : [];
  for (const jsx of [false, true]) {
    try {
      parse(code, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        allowAwaitOutsideFunction: true,
        plugins: jsx ? [...plugins, 'jsx'] : plugins,
      });
      return true;
    } catch {
      // TS and TSX have different syntax for angle brackets.
    }
  }
  return false;
}

const HIGH = new Set(['high', 'critical']);

function countsOfHighFindings(analysis) {
  const counts = new Map();
  for (const issue of analysis.issues) if (HIGH.has(issue.severity)) {
    counts.set(issue.ruleId, (counts.get(issue.ruleId) || 0) + 1);
  }
  return counts;
}

// Reuse the original scan where possible. Compare only complete, uncapped
// scans. This catches increases in high-severity rule occurrences, not every
// possible semantic regression, and never executes either snippet.
function createSuggestionValidator(source, language, originalAnalysis) {
  let baseline = originalAnalysis;
  let originalHighCounts;
  return function usable(code) {
    if (!(typeof code === 'string' && Boolean(code.trim()) &&
        code.trim().replace(/\r\n/g, '\n') !== source.trim().replace(/\r\n/g, '\n') &&
        !/^[ \t]*```/m.test(code) &&
        !/^[ \t]*(?:\/\/|#|\/\*)\s*(?:\.{3}|…|(?:rest|remaining|other) (?:of )?(?:the )?code unchanged)/im.test(code) &&
        parses(code, language))) return false;
    if (!['javascript','typescript','python'].includes(language)) return true;

    baseline ||= analyzeStatic(language, source);
    if (baseline.status !== 'completed' || baseline.truncated) return true;
    const candidate = analyzeStatic(language, code);
    // If the original scan was complete, don't present a candidate that
    // cannot be checked under the same bounded policy.
    if (candidate.status !== 'completed' || candidate.truncated) return false;
    const original = originalHighCounts ||= countsOfHighFindings(baseline);
    for (const [rule, count] of countsOfHighFindings(candidate)) {
      if (count > (original.get(rule) || 0)) return false;
    }
    return true;
  };
}

function isUsable(code, source, language, originalAnalysis) {
  return createSuggestionValidator(source, language, originalAnalysis)(code);
}

// Only relax formatting on a complete, simple line. Never strip whitespace
// inside literals, comments or between adjacent operators.
function lineKey(line) {
  const trimmed = line.trim();
  if (!/^[\w$\s.,;:()[\]{}=]+$/.test(trimmed)) return trimmed;
  return trimmed.replace(/[ \t]+/g, ' ')
    .replace(/([\w$)\]]) (?=[=,;:(){}\[\]])/g, '$1')
    .replace(/([=,;:(){}\[\]]) (?=[\w$({\[])/g, '$1');
}

function locate(source, lines, offsets, before, after, language) {
  if (!before.trim() || before.length + after.length > 2400) return;
  const start = source.indexOf(before);
  if (start >= 0) {
    if (start !== source.lastIndexOf(before)) return;
    return { start, end: start + before.length, after };
  }

  if (language === 'python' || before.includes('\n') || after.includes('\n')) return;
  const key = lineKey(before);
  let match;
  for (let i = 0; i < lines.length; i++) {
    if (lineKey(lines[i]) !== key) continue;
    if (match) return;
    const indent = lines[i].match(/^[ \t]*/)[0];
    match = { start: offsets[i], end: offsets[i] + lines[i].length, after: indent + after.trimStart() };
  }
  return match;
}

// In a numbered retry the model only echoes the outer lines, avoiding a
// second verbatim copy of the entire block. Verify both against the source.
function locateRange(lines, offsets, edit, after) {
  const { startLine: first, endLine: last, firstLine, lastLine } = edit;
  if (!Number.isInteger(first) || !Number.isInteger(last) ||
      first < 1 || first > last || last > lines.length || last - first >= 40 ||
      typeof firstLine !== 'string' || typeof lastLine !== 'string' ||
      !firstLine.trim() || !lastLine.trim() ||
      lines[first - 1].trim() !== firstLine.trim() ||
      lines[last - 1].trim() !== lastLine.trim()) return;
  return { start: offsets[first - 1], end: offsets[last - 1] + lines[last - 1].length, after };
}

function applySuggestedEdits(source, edits, language, numbered = false, originalAnalysis, validator) {
  if (!Array.isArray(edits) || !edits.length) return null;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  const offsets = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') offsets.push(i + 1);
  }

  const matches = [];
  for (const edit of edits.slice(0, 5)) {
    if (typeof edit?.after !== 'string' || edit.after.length > 4000) continue;
    const after = edit.after.replace(/\r?\n/g, eol);
    const before = typeof edit.before === 'string' ? edit.before.replace(/\r?\n/g, eol) : '';
    const change = numbered
      ? locateRange(lines, offsets, edit, after)
      : locate(source, lines, offsets, before, after, language);
    if (change && source.slice(change.start, change.end) !== change.after) matches.push(change);
  }

  // Discard both sides of a conflict. Independent edits remain valid.
  const independent = matches.filter(a => !matches.some(b =>
    a !== b && a.start < b.end && b.start < a.end
  )).sort((a, b) => b.start - a.start);
  if (!independent.length) return null;

  const usable = validator || createSuggestionValidator(source, language, originalAnalysis);
  const apply = (code, edit) => code.slice(0, edit.start) + edit.after + code.slice(edit.end);
  let improvedCode = independent.reduce(apply, source);
  let applied = independent.length;
  if (!usable(improvedCode)) {
    if (applied === 1) return null;
    // Isolate a syntax-breaking change without losing other valid fixes.
    improvedCode = source;
    applied = 0;
    for (const change of independent) {
      const next = apply(improvedCode, change);
      if (usable(next)) {
        improvedCode = next;
        applied++;
      }
    }
  }
  if (!applied) return null;
  const result = { improvedCode, reviewMode: 'edits' };
  if (applied < edits.length) result.skippedEdits = edits.length - applied;
  return result;
}

module.exports = { applySuggestedEdits, isUsable, createSuggestionValidator };
