// Source files are decoded locally. Nothing is uploaded to the review
// service until the user explicitly submits the draft.
const EXTENSIONS = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', pyw: 'python',
  java: 'java', go: 'go',
  cc: 'c++', cpp: 'c++', cxx: 'c++', h: 'c++', hpp: 'c++', hxx: 'c++',
};

export const SOURCE_ACCEPT = Object.keys(EXTENSIONS).map(ext => '.' + ext).join(',');
export const MAX_SOURCE_FILE_BYTES = 256 * 1024;

const SAMPLES = {
  javascript: `function isAdmin(role) {
  return role == "admin";
}

function total(prices) {
  let result = 0;
  for (let i = 0; i <= prices.length; i++) {
    result += prices[i];
  }
  return result;
}`,
  typescript: `function isAdmin(role: string): boolean {
  return role == "admin";
}

function getFirst(names: string[]): string {
  return names[0];
}`,
  python: `def add_item(item, items=[]):
    items.append(item)
    return items

def average(values):
    return sum(values) / len(values)`,
  java: `public class Example {
    public static boolean isAdmin(String role) {
        return role == "admin";
    }

    public static int average(int total, int count) {
        return total / count;
    }
}`,
  go: `package main

import "strconv"

func parseCount(input string) int {
    count, _ := strconv.Atoi(input)
    return count
}`,
  'c++': `#include <vector>

int total(const std::vector<int>& values) {
    int result = 0;
    for (int i = 0; i <= values.size(); i++) {
        result += values[i];
    }
    return result;
}`,
};

export function sampleFor(language) {
  return SAMPLES[language] ?? null;
}

export function languageForFile(name) {
  const ext = name.match(/\.([^.]+)$/)?.[1]?.toLowerCase();
  return ext && Object.hasOwn(EXTENSIONS, ext) ? EXTENSIONS[ext] : null;
}

export async function readSourceFile(file) {
  const language = languageForFile(file.name);
  if (!language) throw new Error('Choose a supported source file: JavaScript, TypeScript, Python, Java, Go or C++.');
  if (file.size > MAX_SOURCE_FILE_BYTES) throw new Error('Files must be 256 KB or smaller. Paste a smaller section instead.');
  if (!file.size) throw new Error('This file is empty.');
  let sourceCode;
  try {
    sourceCode = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error('Could not read this file as UTF-8 text.');
  }
  // eslint-disable-next-line no-control-regex -- binary control bytes are intentional.
  if (/[\x00-\x08\x0e-\x1f]/.test(sourceCode)) {
    throw new Error('This file appears to be binary. Choose a plain text source file.');
  }
  if (!sourceCode.trim()) throw new Error('This file contains no code.');
  return { language, sourceCode, fileName: file.name };
}

export function isReviewShortcut(event) {
  return event.key === 'Enter' && Boolean(event.ctrlKey || event.metaKey) &&
    !event.altKey && !event.shiftKey && !event.isComposing && !event.nativeEvent?.isComposing;
}
