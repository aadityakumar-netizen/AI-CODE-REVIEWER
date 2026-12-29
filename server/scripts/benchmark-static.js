const cases = require('../tests/fixtures/static-analysis.json');
const { analyzeStatic } = require('../src/services/staticAnalysis');

let truePositive = 0, falsePositive = 0, falseNegative = 0, passed = 0;
for (const fixture of cases) {
  const result = analyzeStatic(fixture.language, fixture.sourceCode);
  const expected = new Set(fixture.expectedRules);
  const actual = new Set(result.issues.map(issue => issue.ruleId));
  for (const rule of actual) expected.has(rule) ? truePositive++ : falsePositive++;
  for (const rule of expected) if (!actual.has(rule)) falseNegative++;
  const match = result.status === 'completed' && expected.size === actual.size &&
    [...expected].every(rule => actual.has(rule));
  if (match) passed++;
  console.log(`${match ? 'PASS' : 'FAIL'} ${fixture.id}: expected [${[...expected]}], found [${[...actual]}]`);
}
const precision = truePositive / Math.max(1, truePositive + falsePositive);
const recall = truePositive / Math.max(1, truePositive + falseNegative);
console.log(JSON.stringify({ fixtures: cases.length, passed, truePositive, falsePositive, falseNegative, precision, recall }, null, 2));
if (passed !== cases.length) process.exitCode = 1;
