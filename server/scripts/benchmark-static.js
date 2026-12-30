const cases = require('../tests/fixtures/static-analysis.json');
const { analyzeStatic } = require('../src/services/staticAnalysis');

let truePositive = 0, falsePositive = 0, falseNegative = 0, passed = 0;
let locationFixtures = 0, locationPassed = 0;
const locationKey = ({ruleId,line,column}) => `${ruleId}:${line}:${column}`;
for (const fixture of cases) {
  const result = analyzeStatic(fixture.language, fixture.sourceCode);
  const expected = new Set(fixture.expectedRules);
  const actual = new Set(result.issues.map(issue => issue.ruleId));
  for (const rule of actual) expected.has(rule) ? truePositive++ : falsePositive++;
  for (const rule of expected) if (!actual.has(rule)) falseNegative++;
  let locationsMatch = true;
  if ('expectedFindings' in fixture) {
    locationFixtures++;
    const expectedLocations = fixture.expectedFindings.map(locationKey).sort();
    const actualLocations = result.issues.map(locationKey).sort();
    locationsMatch = JSON.stringify(expectedLocations) === JSON.stringify(actualLocations);
    if (locationsMatch) locationPassed++;
  }
  const match = result.status === 'completed' && expected.size === actual.size &&
    [...expected].every(rule => actual.has(rule)) && locationsMatch;
  if (match) passed++;
  console.log(`${match ? 'PASS' : 'FAIL'} ${fixture.id}: expected [${[...expected]}], found [${[...actual]}]${locationsMatch ? '' : ' (exact location or count mismatch)'}`);
}
const precision = truePositive / Math.max(1, truePositive + falsePositive);
const recall = truePositive / Math.max(1, truePositive + falseNegative);
console.log(JSON.stringify({ fixtures: cases.length, passed, truePositive, falsePositive, falseNegative,
  precision, recall, locationFixtures, locationPassed,
  scope: 'Curated deterministic rules only; precision and recall measure rule presence per fixture, not AI accuracy or production code.' }, null, 2));
if (passed !== cases.length) process.exitCode = 1;
