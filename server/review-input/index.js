const LANGUAGE_LABELS = {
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
    /\bstd *::|\busing namespace std\b/,
    /\b(?:cout|cerr) *<<|\bcin *>>|\bint main *\(/,
    /\btemplate\s*<|(?:^|[{;]) *(?:public|private|protected) *:/m,
  ],
  java: [
    /\bSystem\.(?:out|err)\.print(?:ln|f)?\s*\(/,
    /\bpublic (?:(?:abstract|final) )?class \w+/,
    /\bstatic\s+void\s+main\s*\(/,
    /^(?:public|protected|private) (?:static )?(?:final )?(?:void|int|String|boolean|double|float|long) \w+ *[(=;]/m,
    /^import (?:static )?(?:java|javax)\./m,
  ],
  python: [
    /^(?:pass|elif .+:|except .+:)$/m,
    /^(?:async )?def \w+ *\(/m,
    /^(?:from [\w.]+ import |import (?!(?:java|javax)\.)[\w.]+(?: as \w+)?$)/m,
    // A colon also appears in C++ range-for and Java enhanced-for loops.
    /^(?:async )?for [^\n:{}]+ in [^\n{}]+:(?: |$)/m,
    /^class \w+(?:\([^\n]*\))?:(?: |$)/m,
    /^(?:if|while|elif|with) [^\n:{}?]+:(?: |$)/m,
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

function syntax(sourceCode) {
  // Keep comment contents out of the evidence, even with a long license header.
  return sourceCode
    .replace(commentsAndStrings, (token) => /^[/#]/.test(token) ? ' ' : '""')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/^ | $/gm, '').trim();
}

function detect(code, selected) {
  const matches = Object.keys(signatures).filter((language) =>
    signatures[language].some((pattern) => pattern.test(code))
  );
  if (matches.length > 1) return 'mixed';

  if (matches.length === 1) {
    const [detected] = matches;
    if (detected !== 'typescript' && javascript.test(code)) return 'mixed';
    return detected;
  }

  // Go also has a print built-in. Prefer an explicit package or function.
  if (/^print *\( *[^\s)]/m.test(code)) return 'python';
  // A lone var or const declaration can also belong to Java or Go.
  if (javascript.test(code) || /\blet [$\w]+ *=/.test(code)) return 'javascript';
  if (selected !== 'go' && selected !== 'java' && /\b(?:const|var) [$\w]+ *=/.test(code)) {
    return 'javascript';
  }
  return null;
}

function mismatch(detected, selected) {
  if (detected === selected || detected === 'mixed') return null;
  // Plain JavaScript is also valid TypeScript.
  if (detected === 'javascript' && selected === 'typescript') return null;
  return detected;
}

function suggestLanguage(sourceCode, selected) {
  return mismatch(detect(syntax(sourceCode), selected), selected);
}

// Some unsupported languages share keywords with the reviewable ones.
const unsupported = [
  /^(?:<\?(?:php|=)|<(?:!doctype html|html|head|body|div|p|script|style|h[1-6])\b)/i,
  /^(?:pub )?(?:async )?fn \w+|^use \w+::|\bprintln! *\(/m,
  /^(?:using System[.;]|(?:System\.)?Console\.Write(?:Line)? *\()/m,
  /^(?:import (?:Foundation|SwiftUI|UIKit)$|func \w+ *\([^\n)]*(?::|\) *->))/m,
  /^puts /m,
  /^(?:(?:private|public|suspend) )?fun \w+ *\(|^(?:val|var) \w+ *= (?:listOf|arrayOf)\(/m,
  /^(?:require ""|echo |sudo |npm (?:run|install) |pip install |git (?:clone|push) )/,
  /^(?:select |insert into |update \w+ set |delete from |create (?:table|database) |drop table |alter table )/i,
];

// Look for structure at a statement boundary. Do not require a full parse:
// an unfinished assignment or a function with a missing bracket needs review.
const constructs = [
  // Directives, imports and declarations.
  /^# *include *[<"]/m,
  /^(?:import (?:static |["{*]|[\w.]+(?:\*| (?:from|as) |[;,]|$))|from [\w.]+ import )/m,
  /^(?:export (?:default |[{*])|using namespace \w+|package [\w.]+ *;?$)/m,
  /^(?:export )?(?:declare )?(?:const|let|var) (?:[$\w]+ *[:=;,]|[{\[])/m,
  /^(?:export )?(?:default )?(?:async )?function *\*? *(?:[$\w]+ *)?\(/m,
  /^(?:export )?(?:default )?(?:(?:public|private|final|abstract|static) )*(?:class|interface|enum|struct|namespace) [$\w]+ *(?:[<{:(]|extends |implements )/m,
  /^(?:async )?(?:def|func) (?:\([^)]+\) )?\w+ *\(|^(?:export )?type \w+ (?:=|struct|interface)/m,
  /^(?:std *::|\w+ *:: *\w+ *\(|(?:cout|cerr) *<<|cin *>>|template *<|(?:vector|map|set|pair|unordered_map|queue|stack|list) *<)/m,
  /^(?:(?:public|private|protected|static|final|virtual|inline|const|unsigned|signed) )*(?:void|int|char|float|double|bool|boolean|long|short|byte|string|String|auto|size_t)(?:\[\])?(?: | ?[*&]+ ?)[$\w]+ *(?:[;=({[:),]|$)/m,
  /^(?:(?:public|private|protected|static|final|const) )*[A-Z]\w*(?:<[^;\n{}]+>)?(?:\[\])? [$\w]+ *(?:[=({])/m,

  // Control flow and return statements.
  /^(?:async )?(?:if|else if|for|while|switch|catch|with) *\(|^(?:else|try|finally|do) *\{/m,
  /^(?:if|for|while|elif|with) [^\n]+:|^(?:else|try|except|finally):/m,
  /^(?:return|yield|throw|raise) (?:[$\w.]+|""|[()[\]{}!+-]) *(?:$|[;()[\]{}.,?:+*/<>=!%&|-])/m,
  /^(?:break|continue|return|pass) *;?$/m,

  // Calls, assignments, updates, arrows and short expressions.
  /^(?:(?:await|new|go|defer|delete) )?[$\w]+(?:\??\.[$\w]+|\[[^\]\n]*\])* *(?:\(|:=|(?:[-+*/%&|^]|[<>!]=?)?=)/m,
  /^(?:\([^)\n]*\)|[$\w]+) *=>|^(?:\+\+|--)[$\w]+|^[$\w]+(?:\+\+|--) *(?:;|$)/m,
  /^[$\w]+(?:\.[$\w]+)* *(?:[-+*/%]|&&|\|\||[<>]) *(?:[$\w.]+|""|\([^)\n]*\)) *;?$/m,
];

const supported = Object.values(LANGUAGE_LABELS).join(', ');

// Return one actionable problem for both the editor and the HTTP endpoint.
// Ambiguous code such as x = 1 stays in the user's selected language.
function reviewInputError(sourceCode, selected) {
  if (!Object.hasOwn(LANGUAGE_LABELS, selected)) {
    return { message: 'Choose a supported language from ' + supported + '.' };
  }
  const code = syntax(sourceCode);
  if (/^#![^\n]*\b(?:bash|zsh|sh|ruby|perl|php)\b/.test(sourceCode.trimStart()) ||
      unsupported.some(pattern => pattern.test(code))) {
    return { message: 'This language is not supported. Paste code in ' + supported + '.' };
  }
  if (/^c\+\+$/i.test(code) || !constructs.some(pattern => pattern.test(code))) {
    return { message: 'No code detected. Paste ' + LANGUAGE_LABELS[selected] + ' code to start a review.' };
  }
  const detected = detect(code, selected);
  if (detected === 'mixed') {
    return { message: 'This looks like more than one language. Paste one snippet at a time.' };
  }
  const suggestion = mismatch(detected, selected);
  if (suggestion) {
    return {
      suggestion,
      message: 'This looks like ' + LANGUAGE_LABELS[suggestion] + ', but ' + LANGUAGE_LABELS[selected] + ' is selected.',
    };
  }
  return null;
}

module.exports = { LANGUAGE_LABELS, suggestLanguage, reviewInputError };
