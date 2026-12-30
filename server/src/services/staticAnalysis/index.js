const RULES = require('./rules');
const PYTHON_RULES = require('./pythonRules');
const ALL_RULES = { ...RULES, ...PYTHON_RULES };

const MAX_CHARACTERS = 80000;
const MAX_LINES = 2500;
const MAX_FINDINGS = 24;
const PRIORITY = { critical: 4, high: 3, medium: 2, low: 1 };
const ENGINES = { javascript: 'ESLint', typescript: 'ESLint', python: 'Python syntax rules' };
const ruleSettings = Object.fromEntries(Object.entries(RULES).map(([id, rule]) => [id, rule.options]));

function sortFindings(issues) {
  return [...issues].sort((a, b) => PRIORITY[b.severity] - PRIORITY[a.severity] ||
    (a.line ?? Infinity) - (b.line ?? Infinity) || (a.column ?? 0) - (b.column ?? 0));
}

function formatMessage(message, lineCount) {
  const line = Number.isInteger(message.line) && message.line > 0 && message.line <= lineCount ? message.line : null;
  const column = Number.isInteger(message.column) && message.column > 0 ? message.column : null;
  if (message.fatal) {
    // Parser errors can include literal source content. Avoid echoing it in
    // messages or logs, and distinguish incomplete snippets from proven bugs.
    return { source: 'static', ruleId: 'parse-error', type: 'bug', severity: 'medium', line, column,
      title: 'Snippet could not be fully parsed',
      explanation: 'The parser could not read this snippet as a complete file in the selected language. It may contain invalid syntax or be incomplete.',
      suggestion: 'Check the syntax and surrounding context near this location, or submit a complete file.' };
  }
  const rule = RULES[message.ruleId];
  if (!rule) return null;
  const { type, severity, title, explanation, suggestion } = rule;
  return { source: 'static', ruleId: message.ruleId, type, severity, line, column, title, explanation, suggestion };
}

function analyzeStatic(language, sourceCode, { changedLines } = {}) {
  const changed = Array.isArray(changedLines) && changedLines.length ? new Set(changedLines) : null;
  // PR review evaluates the full syntax tree, but prioritizes findings on
  // changed lines BEFORE capping the returned report.
  const inScope = list => changed ? list.filter(issue => changed.has(issue.line)) : list;
  const status = (state, reason, issues = [], totalFindings = 0) => ({
    engine: Object.hasOwn(ENGINES, language) ? ENGINES[language] : null,
    status: state,
    reason,
    ruleCount: language === 'python' ? Object.keys(PYTHON_RULES).length : Object.hasOwn(ENGINES, language) ? Object.keys(RULES).length : 0,
    totalFindings,
    reportedFindings: issues.length,
    truncated: totalFindings > issues.length,
    issues,
  });
  if (!Object.hasOwn(ENGINES, language)) return status('unsupported', 'Static rules are available for JavaScript, TypeScript and Python only.');
  if (typeof sourceCode !== 'string' || sourceCode.length > MAX_CHARACTERS ||
      sourceCode.split(/\r\n?|\n/, MAX_LINES + 1).length > MAX_LINES) {
    return status('skipped', 'Static analysis is limited to 80,000 characters and 2,500 lines; AI review is still available.');
  }
  try {
    if (language === 'python') {
      const { partial, findings } = require('./python')(sourceCode);
      const unique = Array.from(new Map(sortFindings(inScope(findings)).map(issue => [`${issue.ruleId}:${issue.line}:${issue.column}`, issue])).values());
      return status(partial ? 'partial' : 'completed', partial
        ? 'The Python parser could not analyze all rules. This may be an incomplete snippet.' : null,
      unique.slice(0, MAX_FINDINGS), unique.length);
    }
    // Linter never executes the submission or resolves its imports. It receives
    // a fixed configuration and synthetic filename; comment directives cannot
    // disable our rules. TS parsing explicitly does not load a tsconfig.
    const { Linter } = require('eslint');
    const typescript = language === 'typescript';
    const parser = typescript ? require('@typescript-eslint/parser') : undefined;
    const linter = new Linter();
    function verify(filename, sourceType = 'module') {
      return linter.verify(sourceCode, [{
        files: ['**/*.js', '**/*.ts', '**/*.tsx'],
        languageOptions: {
          ecmaVersion: 'latest',
          sourceType,
          // Browser/Node timer globals are needed for ESLint's scope-aware string evaluation rule.
          globals: Object.fromEntries(['setTimeout', 'setInterval', 'execScript', 'window', 'global', 'self'].map(name => [name, 'readonly'])),
          ...(parser ? { parser } : {}),
          parserOptions: {
            ecmaFeatures: { jsx: true, globalReturn: sourceType === 'script' },
            ...(parser ? { project: false, projectService: false } : {}),
          },
        },
        linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
        rules: ruleSettings,
      }], { filename, allowInlineConfig: false });
    }

    // JS modules or ordinary JS files are both common. TypeScript generics
    // and JSX angle brackets can be ambiguous, so try TSX only if TS fails.
    const candidates = typescript ? [['submission.ts', 'module'], ['submission.tsx', 'module']] :
      [['submission.js', 'module'], ['submission.js', 'script']];
    let messages;
    for (const [filename, sourceType] of candidates) {
      messages = verify(filename, sourceType);
      if (!messages.some(message => message.fatal)) break;
    }
    const fatal = messages.some(message => message.fatal);
    const lineCount = sourceCode.split(/\r\n?|\n/).length;
    const findings = sortFindings(inScope(messages.map(message => formatMessage(message, lineCount)).filter(Boolean)));
    const unique = Array.from(new Map(findings.map(issue => [`${issue.ruleId}:${issue.line}:${issue.column}`, issue])).values());
    return status(fatal ? 'partial' : 'completed', fatal
      ? 'The parser could not analyze all rules. This may be an incomplete snippet.' : null, unique.slice(0, MAX_FINDINGS), unique.length);
  } catch {
    // Library/configuration failure must not block existing AI reviews.
    return status('unavailable', 'Static analysis could not run. The AI review is still available.');
  }
}

function mergeFindings(staticIssues, aiIssues) {
  const independent = aiIssues.filter(ai => !staticIssues.some(finding => {
    if (ai.line !== finding.line || ai.line === null) return false;
    // Never suppress a more severe or differently categorized contextual
    // finding. Require the title itself to identify the same rule; mentioning
    // a keyword in a separate issue's explanation isn't enough.
    if (ai.type !== finding.type || PRIORITY[ai.severity] > PRIORITY[finding.severity]) return false;
    const text = String(ai.title || '').toLowerCase();
    return finding.ruleId === 'parse-error'
      ? /syntax error|invalid syntax|parse error|could not be parsed/.test(text)
      : ALL_RULES[finding.ruleId]?.matching.test(text);
  }));
  return sortFindings([...staticIssues, ...independent]);
}

module.exports = { ALL_RULES, analyzeStatic, mergeFindings, MAX_CHARACTERS, MAX_LINES, MAX_FINDINGS };
