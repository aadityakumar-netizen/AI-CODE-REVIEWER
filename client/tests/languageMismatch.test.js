import assert from 'node:assert/strict';
import test from 'node:test';

import { reviewInputError, suggestLanguage } from '../src/utils/languageMismatch.js';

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
        const problem = reviewInputError(code, selected);
        assert.equal(compatible ? problem : problem?.suggestion, compatible ? null : language,
          `Invalid review decision for ${selected} with ${code}: ${problem?.message}`);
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

test('rejects plain text and code mentioned only inside comments or strings for every selection', () => {
  for (const selected of Object.keys(snippets)) {
    for (const text of [
      'give fresh cpp code', 'Hello World', 'Give Code', 'hello', 'C++', 'hello there!',
      'Please write a function add(x, y) in Python.', 'how are you?', 'Give me C++ code;',
      'plain text\nmore words', '12345', '??????', 'https://example.org',
      '// console.log("hello");', '/* int main() {} */', '# print(1)', '"const a = 5;"',
      '"""def add(): return x + y"""', 'नमस्ते दुनिया',
    ]) {
      assert.match(reviewInputError(text, selected)?.message || '', /No code detected/, text);
    }
  }
});

test('rejects unsupported languages and a mix of different languages without a switch override', () => {
  for (const text of [
    '<?php echo "hello"; ?>', 'fn main() { println!("Hello"); }', 'using System;\nclass Example {}',
    'fun main() { println("hi") }', 'puts "hello"', 'SELECT count(*) FROM orders;',
    '<html><script>console.log(1)</script></html>', '#!/bin/bash\nname=Aditya',
    'func greet(name: String) { print(name) }', 'def f():\n    std::cout << x;',
  ]) {
    const issue = reviewInputError(text, 'javascript');
    assert.match(issue?.message || '', /not supported|more than one language/, text);
    assert.equal(issue.suggestion, undefined);
  }
});

test('accepts short, partial, shared and buggy source without compiling it', () => {
  for (const [language, examples] of Object.entries({
    javascript: ['console.log("give fresh cpp code")', 'const x =', 'foo()', 'x = 1', 'i++', 'return x + y;', 'function f() {'],
    typescript: ['const f = () => 1;', 'let n: number = "oops";', 'type User = { id: string }'],
    python: ['x=1', 'print("hello")', 'pass', 'def f(n): return n // 2', 'sum(xs)', 'import sys'],
    java: ['int x = 1;', 'import java.util.*;', 'public static int sum(int x) { return x; }'],
    'c++': ['int* p = nullptr;', 'int x = 1;', 'int main() {', 'std::vector<int> values;', 'class Solution { public: int x; };'],
    go: ['x := 2', 'package main\nfunc main() {\nprint(1)\n}', 'fmt.Println("hello")'],
  })) {
    for (const text of examples) assert.equal(reviewInputError(text, language), null, text);
  }
  const longComment = '/*' + 'give fresh cpp code '.repeat(2500) + '*/\n';
  assert.equal(reviewInputError(longComment + 'console.log(42);', 'javascript'), null);
  assert.equal(reviewInputError(longComment + 'std::cout << x;', 'javascript').suggestion, 'c++');
});

test('a colon in C++ and Java loops is not a Python block', () => {
  const cpp = '#include <thread>\nfor (auto& worker : workers) {\n    worker.join();\n}';
  assert.equal(reviewInputError(cpp, 'c++'), null);
  assert.equal(reviewInputError(cpp, 'javascript').suggestion, 'c++');
  const java = 'for (String item : items) {\n    System.out.println(item);\n}';
  assert.equal(reviewInputError(java, 'java'), null);
  assert.equal(reviewInputError('for x in values: print(x)', 'javascript').suggestion, 'python');
});
