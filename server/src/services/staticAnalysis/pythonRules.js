// Curated syntax-tree rules for isolated Python snippets. These are not
// type inference, import resolution, execution, or a full Python compiler.
const rule = (type, severity, title, explanation, suggestion, matching) =>
  ({ type, severity, title, explanation, suggestion, matching });

module.exports = {
  'py-mutable-default': rule('bug', 'high', 'Mutable default argument',
    'This mutable collection is created when the function is defined and can be shared across calls.',
    'Use None as the default and create a fresh collection inside the function when needed.', /mutable default|default (?:argument|parameter)|shared.*(?:calls|state)/),
  'py-bare-except': rule('bug', 'medium', 'Bare except clause',
    'A bare except also catches system-exiting exceptions such as KeyboardInterrupt and SystemExit.',
    'Catch specific expected exceptions, or Exception when intentionally handling ordinary errors.', /bare except|broad except|catch(?:es|ing)? all|keyboardinterrupt|systemexit/),
  'py-dynamic-execution': rule('security', 'medium', 'Potential dynamic code execution',
    'If this name refers to the Python built-in eval or exec, it can execute arbitrary code when given untrusted text. The snippet alone may not establish the binding or trust boundary.',
    'Verify the callable and inputs; for data parsing prefer an appropriate data parser or explicit allowlisted operations.', /\b(?:eval|exec)\b|dynamic (?:code|execution)|code injection/),
  'py-duplicate-key': rule('bug', 'high', 'Repeated literal dictionary key',
    'A later identical literal key replaces the earlier dictionary entry.',
    'Remove the repeated key or use distinct keys if both values are needed.', /duplicate.*(?:dict|key)|(?:dict|key).*duplicate|overwrit|repeated.*key/),
  'py-literal-identity': rule('bug', 'medium', 'Identity comparison with a literal',
    'The is/is not operator compares object identity, not numeric or string value. Interning and caching can make literal comparisons misleading.',
    'Use == or != when comparing numeric or string values. Keep is for None or intentional identity checks.', /identity compar|literal.*(?:is|identit)|\bis not\b|interning/),
  'py-tuple-assert': rule('bug', 'high', 'Assertion tests a nonempty tuple',
    'A nonempty tuple is truthy even if its first element is false, so this assertion does not test the intended condition.',
    'Write assert condition, message without enclosing both parts in tuple parentheses.', /assert.*(?:tuple|truth|always)|tuple.*assert/),
  'py-unreachable': rule('bug', 'medium', 'Unreachable statement',
    'This statement follows an unconditional return, raise, break or continue in the same block.',
    'Remove the unreachable statements or move them before the terminating statement.', /unreachable|dead code|never (?:execut|reach)/),
};
