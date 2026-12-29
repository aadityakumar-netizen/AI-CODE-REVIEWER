const { parser } = require('@lezer/python');
const RULES = require('./pythonRules');

const MUTABLE = new Set(['ArrayExpression', 'DictionaryExpression', 'SetExpression',
  'ArrayComprehensionExpression', 'DictionaryComprehensionExpression', 'SetComprehensionExpression']);
const TERMINATORS = new Set(['ReturnStatement', 'RaiseStatement', 'BreakStatement', 'ContinueStatement']);

function children(node) {
  const result = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'Comment') result.push(child);
  }
  return result;
}
function unwrap(node) {
  while (node?.name === 'ParenthesizedExpression') {
    node = children(node)[1];
  }
  return node;
}

function analyzePython(sourceCode) {
  // Normalize standalone CR newlines without moving UTF-16 source offsets.
  const code = sourceCode.replace(/\r(?!\n)/g, '\n');
  const tree = parser.parse(code);
  const starts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
  function position(offset) {
    let lo = 0, hi = starts.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid;
    }
    return { line: lo + 1, column: offset - starts[lo] + 1 };
  }
  const findings = [];
  function add(id, node) {
    const { type, severity, title, explanation, suggestion } = RULES[id];
    findings.push({ source: 'static', ruleId: id, type, severity, ...position(node.from),
      title, explanation, suggestion });
  }
  const value = node => code.slice(node.from, node.to);
  const isLiteral = node => {
    node = unwrap(node);
    return node?.name === 'Number' || node?.name === 'String' ||
      (node?.name === 'UnaryExpression' && children(node).length === 2 &&
        ['+', '-'].includes(value(children(node)[0])) && children(node)[1].name === 'Number');
  };
  // Do not interpret recovered syntax as reliable findings. First check the
  // entire tree for parser errors; never execute source or load its imports.
  const cursor = tree.cursor();
  do {
    if (cursor.type.isError) {
      return { partial: true, findings: [{ source: 'static', ruleId: 'parse-error',
        type: 'bug', severity: 'medium', ...position(cursor.from),
        title: 'Snippet could not be fully parsed',
        explanation: 'The Python syntax parser could not read the entire snippet. The code may be invalid, incomplete or outside the parser grammar.',
        suggestion: 'Check the syntax and surrounding context near this location, or submit a complete file.' }] };
    }
  } while (cursor.next());

  const scan = tree.cursor();
  do {
    const node = scan.node;
    switch (node.name) {
      case 'ParamList': {
        const parts = children(node);
        for (let i = 0; i < parts.length - 1; i++) {
          const next = unwrap(parts[i + 1]);
          if (parts[i].name === 'AssignOp' && value(parts[i]) === '=' && MUTABLE.has(next?.name)) {
            add('py-mutable-default', next);
          }
        }
        break;
      }
      case 'TryStatement': {
        const parts = children(node);
        for (let i = 0; i < parts.length - 1; i++) {
          if (parts[i].name === 'except' && parts[i + 1].name === 'Body') add('py-bare-except', parts[i]);
        }
        break;
      }
      case 'CallExpression': {
        const callee = unwrap(node.firstChild);
        if (callee?.name === 'VariableName' && ['eval', 'exec'].includes(value(callee))) add('py-dynamic-execution', callee);
        break;
      }
      case 'DictionaryExpression': {
        const keys = new Set(), parts = children(node);
        for (let i = 1; i < parts.length - 1; i++) {
          if (parts[i].name !== ':') continue;
          const key = unwrap(parts[i - 1]);
          // Only identical literal spellings; no execution or approximate
          // normalization of escaped strings, numeric bases or expressions.
          if (!isLiteral(key)) continue;
          const spelling = value(key);
          if (keys.has(spelling)) add('py-duplicate-key', key);
          keys.add(spelling);
        }
        break;
      }
      case 'BinaryExpression': {
        const parts = children(node);
        const index = parts.findIndex(part => part.name === 'is');
        if (index < 1) break;
        const lhs = parts[index - 1];
        const rhs = parts[index + (parts[index + 1]?.name === 'not' ? 2 : 1)];
        if (isLiteral(lhs) || isLiteral(rhs)) add('py-literal-identity', parts[index]);
        break;
      }
      case 'AssertStatement': {
        const parts = children(node);
        if (parts.length !== 2) break;
        const tuple = unwrap(parts[1]);
        if (tuple?.name === 'TupleExpression') {
          const elements = children(tuple).filter(part => !['(', ')', ','].includes(part.name));
          // A starred tuple may be empty at runtime; only flag definite
          // nonempty tuples, not a condition or a normal assert message.
          if (elements.length && !elements.some(part => part.name === '*')) add('py-tuple-assert', tuple);
        }
        break;
      }
      case 'Body':
      case 'Script':
      case 'StatementGroup': {
        let terminated = false;
        for (const part of children(node)) {
          if ([':', ';'].includes(part.name)) continue;
          if (terminated) {
            add('py-unreachable', part);
            break; // One finding for the remaining dead block.
          }
          terminated = TERMINATORS.has(part.name) ||
            (part.name === 'StatementGroup' && children(part).some(child => TERMINATORS.has(child.name)));
        }
        break;
      }
    }
  } while (scan.next());
  return { partial: false, findings };
}

module.exports = analyzePython;
