import test from 'node:test';
import assert from 'node:assert/strict';
import { getReviewSources, filterReviewIssues } from '../src/utils/reviewSources.js';
const issues = [{source:'static',ruleId:'no-eval'},{source:'ai'},{title:'Legacy'}];
test('counts hybrid rule-based and AI findings without losing legacy records', () => {
  const counts = getReviewSources({ issues, staticAnalysis:{status:'completed'} });
  assert.equal(counts.staticCount,1);
  assert.equal(counts.aiCount,2);
  assert.equal(counts.hybrid,true);
  assert.deepEqual(filterReviewIssues(issues,'static'),[issues[0]]);
  assert.deepEqual(filterReviewIssues(issues,'ai'),issues.slice(1));
  assert.deepEqual(filterReviewIssues(issues,'all'),issues);
});
test('older and unsupported reviews do not claim hybrid analysis', () => {
  assert.equal(getReviewSources({}).hybrid,false);
  assert.equal(getReviewSources({issues,staticAnalysis:{status:'unsupported'}}).hybrid,false);
  assert.equal(getReviewSources({issues,staticAnalysis:{status:'partial'}}).hybrid,true);
});
