import test from 'node:test';
import assert from 'node:assert/strict';
import { compareReviews } from '../src/utils/reviewComparison.js';
const staticAnalysis = {scoreMode:'hybrid-findings', status:'completed', engine:'ESLint', ruleCount:23};
const finding = (title, line=1, source='static', ruleId='eqeqeq') => ({title,line,source,ruleId,type:'quality',severity:'low'});
const review = (issues=[], props={}) => ({language:'javascript', sourceCode:'let x = a == b;\nlet y = c == d;', score:90,staticAnalysis,issues,...props});
test('matches unique findings across shifted lines, counts new and absent reports', () => {
  const old=review([finding('Loose equality',1), finding('Old issue',2)]);
  const next=review([finding('  LOOSE   equality',2), finding('New issue',3)],{score:96,sourceCode:'// comment\nlet x = a == b;\nlet z = 1;'});
  const result=compareReviews(old,next);
  assert.equal(result.scoreDelta,6);
  assert.equal(result.remaining.length,1);
  assert.equal(result.cleared.length,1);
  assert.equal(result.added.length,1);
  assert.equal(result.unchangedCode,false);
});
test('matches duplicate findings only for unique source line anchors', () => {
  const old=review([finding('Loose equality',1),finding('Loose equality',2)]);
  const next=review([finding('Loose equality',2)],{sourceCode:'// comment\nlet y = c == d;'});
  const result=compareReviews(old,next);
  assert.equal(result.remaining[0].before.line,2);
  assert.equal(result.cleared[0].line,1);
});
test('ambiguous duplicates stay uncertain rather than falsely resolved', () => {
  const old=review([finding('Loose equality',1),finding('Loose equality',2)],{sourceCode:'a == b;\na == b;'});
  const next=review([finding('Loose equality',1)],{sourceCode:'a == b;'});
  const result=compareReviews(old,next);
  assert.equal(result.uncertain.length,3);
  assert.equal(result.cleared.length,0);
  assert.equal(result.remaining.length,0);
});
test('findings with different source/rule are not paired', () => {
  const result=compareReviews(review([finding('Same')]),review([finding('Same',1,'ai','')]));
  assert.equal(result.added.length,1);assert.equal(result.cleared.length,1);
});
test('scores are not comparable for legacy, partial, truncated or different modes/coverage', () => {
  for(const metadata of [undefined,{...staticAnalysis,scoreMode:'ai-heuristics'},{...staticAnalysis,status:'partial'},{...staticAnalysis,truncated:true},{...staticAnalysis,ruleCount:24},{...staticAnalysis,status:undefined}]) {
    assert.equal(compareReviews(review(),review([],{staticAnalysis:metadata})).scoreDelta,null);
  }
  assert.equal(compareReviews(review([],{score:0}),review([],{score:100})).scoreDelta,100);
  assert.equal(compareReviews(review([],{score:null}),review()).scoreDelta,null);
});
test('requires the same language and detects identical source', () => {
  assert.equal(compareReviews(review(),review([],{language:'python'})),null);
  assert.equal(compareReviews(review(),review()).unchangedCode,true);
  assert.equal(compareReviews(review(),review()).beforeCount,0);
});
