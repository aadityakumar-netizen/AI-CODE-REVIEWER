import assert from 'node:assert/strict';
import test from 'node:test';

import { suggestLanguage } from '../src/utils/languageMismatch.js';

const snippets = {
  'c++': [
    'const char* first_initial(std::string s) { return s.c_str(); }',
    'std::cout << average_score(u);',
    '#include <iostream>\nusing namespace std;\nint main() { cout << "Hi"; }',
    '  #include "helper.h"',
  ],
  javascript: [
    'const add = (a, b) => a + b;',
    'function greet() { console.log("Hello"); }',
  ],
  typescript: [
    'interface User { name: string }',
    'const value: number = 2; console.log(value);',
    'function greet(name: string): void { console.log(name); }',
  ],
  python: [
    'def add(x, y):\n    return x + y',
    'print("Hello")',
    'from pathlib import Path',
    '  for i in range(3):\r\n    print(i)',
  ],
  go: [
    'package main\nimport "fmt"\nfunc main() { fmt.Println("Hi") }',
    'func square(x int) int { return x * x }',
  ],
  java: [
    'public class Main { public static void main(String[] args) {} }',
    'System.out.println("Hello");',
  ],
};

for (const [language, examples] of Object.entries(snippets)) {
  test(`suggests ${language} only when the selection is incompatible`, () => {
    for (const code of examples) {
      for (const selected of Object.keys(snippets)) {
        const compatible = language === selected ||
          (language === 'javascript' && selected === 'typescript');
        assert.equal(suggestLanguage(code, selected), compatible ? null : language,
          `${selected} selected for ${code}`);
      }
    }
  });
}

test('stays quiet for empty, ambiguous or conflicting input', () => {
  for (const code of ['', '   ', 'return x + y;', 'x = 1', 'int x = 1;', 'def f():\n    std::cout << x;']) {
    assert.equal(suggestLanguage(code, 'javascript'), null);
  }
  assert.equal(suggestLanguage('console.log(1);\nstd::cout << 2;', 'python'), null);
  assert.equal(suggestLanguage('const size = 10', 'go'), null);
  assert.equal(suggestLanguage('var size = 10;', 'java'), null);
  assert.equal(suggestLanguage('interface Task { void run(); }', 'java'), null);
});

test('ignores examples inside comments, strings and templates', () => {
  const code = [
    '// std::cout << 1;',
    '/* System.out.println("test"); */',
    'const url = "https://example.com";',
    'const example = "std::string";',
    'const template = `func main() {}\n#include <iostream>`;',
  ].join('\n');
  assert.equal(suggestLanguage(code, 'javascript'), null);
  assert.equal(suggestLanguage(code, 'python'), 'javascript');
  assert.equal(suggestLanguage('# std::cout << x\n"""func main() {}"""\nprint(1)', 'java'), 'python');
});

test('does not treat object properties or control flow in JavaScript as type annotations or Python', () => {
  const code = 'if (ready) { const item = { value: 1 }; console.log(item); }';
  assert.equal(suggestLanguage(code, 'javascript'), null);
  assert.equal(suggestLanguage(code, 'python'), 'javascript');
});
