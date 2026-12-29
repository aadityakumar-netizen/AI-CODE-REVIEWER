'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/reviewCore');

test('maps supported VS Code language IDs without guessing unsupported files', () => {
  for (const [id, expected] of [['javascript','javascript'],['javascriptreact','javascript'],['typescriptreact','typescript'],['cpp','c++'],['c','c++'],['python','python'],['go','go'],['java','java']]) assert.equal(core.languageFor(id),expected);
  for (const id of ['plaintext','json','constructor','shellscript']) assert.equal(core.languageFor(id),null);
});
test('rejects empty and oversized source before upload', () => {
  assert.ok(core.sourceProblem('  '));
  assert.ok(core.sourceProblem('a'.repeat(core.MAX_CHARACTERS + 1)));
  assert.ok(core.sourceProblem('x\n'.repeat(core.MAX_LINES)));
  assert.equal(core.sourceProblem('function add(a,b) {return a-b;}'),null);
});
test('translates selected-code lines and columns, including first partial line and CRLF', () => {
  const snapshot = { startLine:8, startCharacter:5, sourceCode:'x == 1;\r\nreturn x;' };
  assert.deepEqual(core.issueLocation({line:1,column:3},snapshot),{line:8,character:7});
  assert.deepEqual(core.issueLocation({line:2,column:1},snapshot),{line:9,character:0});
  assert.deepEqual(core.issueLocation({line:2,column:999},snapshot),{line:9,character:9});
  assert.equal(core.issueLocation({line:3},snapshot),null);
  assert.equal(core.issueLocation({line:null},snapshot),null);
});
test('normalizes reports and does not trust invalid score or AI rule IDs', () => {
  assert.throws(()=>core.normalizeReview({score:101,summary:'bad',issues:[]}),/invalid report/);
  const result = core.normalizeReview({score:95,summary:'Reviewed',issues:[
    {source:'static',title:'Loose equality',line:1,column:5,ruleId:'eqeqeq',severity:'low',explanation:'Type coercion',suggestion:'Use strict equality'},
    {source:'ai',title:'Wrong calculation\u0000',ruleId:'fake',severity:'medium',line:null},
    null,
  ],staticAnalysis:{status:'completed',engine:'ESLint',ruleCount:23},improvedCode:'corrected'});
  assert.equal(result.issues.length,2);
  assert.equal(result.issues[1].title,'Wrong calculation');
  assert.equal(result.issues[1].ruleId,'');
  const lines = core.reportLines(result,{startLine:3,startCharacter:2,sourceCode:'abc == 1'}).join('\n');
  assert.match(lines,/Hybrid review · ESLint · 23 rules checked/);
  assert.match(lines,/Static · eqeqeq/);
  assert.match(lines,/Editor line 4, column 7/);
  assert.match(lines,/No verified source location/);
  assert.match(lines,/Open Suggested Code/);
});

test('uses Python engine metadata rather than labelling every static result ESLint', () => {
  const review = core.normalizeReview({
    score:92, summary:'Mutable default', staticAnalysis:{engine:'Python syntax rules',status:'completed',ruleCount:7},
    issues:[{source:'static',ruleId:'py-mutable-default',title:'Mutable default',line:1,column:9,severity:'high'}],
  });
  const report = core.reportLines(review,{startLine:0,startCharacter:0,sourceCode:'def f(x=[]): pass'}).join('\n');
  assert.match(report,/Hybrid review · Python syntax rules · 7 rules checked/);
  assert.match(report,/Static · py-mutable-default/);
  assert.doesNotMatch(report,/ESLint/);
});
