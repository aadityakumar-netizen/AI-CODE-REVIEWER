export const LANGUAGE_LABELS = {
  javascript: 'JavaScript',
  python: 'Python',
  java: 'Java',
  'c++': 'C++',
  go: 'Go',
  typescript: 'TypeScript',
};

// Prefer distinctive syntax over shared expressions like "return x + y".
const signatures = {
  'c++': [
    /^# *include *[<"]/m,
    /\bstd\s*::|\busing\s+namespace\s+std\b/,
    /\b(?:cout|cerr)\s*<<|\bcin\s*>>|\bint\s+main\s*\(/,
    /\btemplate\s*<|^(?:public|private|protected) *:$/m,
  ],
  java: [
    /\bSystem\.(?:out|err)\.print(?:ln|f)?\s*\(/,
    /\bpublic\s+(?:(?:abstract|final)\s+)?class\s+\w+/,
    /\bstatic\s+void\s+main\s*\(/,
    /^import (?:static )?(?:java|javax)\./m,
  ],
  python: [
    /^(?:async )?def \w+ *\(/m,
    /^(?:from [\w.]+ import |import [\w.]+(?: as \w+)?$)/m,
    /^(?:class|if|for|while|elif|with) [^\n:{}]+:$/m,
    /^print *\( *[^\s)]/m,
  ],
  go: [
    /^package \w+$/m,
    /\bfunc (?:\([^)]*\) )?\w+ *\(/,
    /\bfmt\.Print(?:ln|f)?\s*\(/,
    /^\w+ *:=/m,
  ],
  typescript: [
    /^(?:export interface \w+|(?:export )?type \w+ *=)/m,
    /^interface \w+ *\{\s*\w+\?? *:/m,
    /\b(?:const|let|var) [$\w]+ *: *[$\w]/,
    /(?:\bfunction(?: [$\w]+)?|=) *\( *[$\w]+\?? *: *[$\w]/,
  ],
};

const javascript = /\bfunction(?: [$\w]+)? *\(|\bconsole\.(?:log|warn|error|info) *\(|=>/;

// Match comments and literals in one pass so a comment marker inside a
// string can't hide real code. Keep quotes for #include "file.h" and print("text").
const commentsAndStrings = new RegExp([
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/,
  /#(?![ \t]*include\b)[^\n]*/,
  /"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)/,
  /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/,
  /`(?:\\[\s\S]|[^`\\])*`?/,
].map((pattern) => pattern.source).join('|'), 'g');

export function suggestLanguage(sourceCode, selected) {
  // Bound work on each keystroke and normalize indentation and spacing.
  const code = sourceCode.slice(0, 20000)
    .replace(commentsAndStrings, (token) => /^[/#]/.test(token) ? ' ' : '""')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/^ | $/gm, '');

  const matches = Object.keys(signatures).filter((language) =>
    signatures[language].some((pattern) => pattern.test(code))
  );
  if (matches.length > 1) return null;

  if (matches.length === 1) {
    const [detected] = matches;
    if (detected !== 'typescript' && javascript.test(code)) return null;
    return detected === selected ? null : detected;
  }

  // Plain JavaScript is valid TypeScript. A lone "var" or "const"
  // declaration can also belong to Java or Go.
  if (selected === 'javascript' || selected === 'typescript') return null;
  if (javascript.test(code) || /\blet [$\w]+ *=/.test(code)) return 'javascript';
  if (selected !== 'go' && selected !== 'java' && /\b(?:const|var) [$\w]+ *=/.test(code)) {
    return 'javascript';
  }
  return null;
}
