import assert from 'node:assert/strict';
import test from 'node:test';
import { createReviewReport, reportCodeAvailability, reportFilename, reportMarkdown } from '../src/utils/reviewReport.js';

const date = new Date('2026-12-30T12:00:00Z');
export const review = {
  _id: 'private-id', user:'private-user', email:'private@example.test',
  language:'javascript', createdAt:'2026-12-29T00:12:00Z',
  sourceCode:'const ORIGINAL_SECRET = "<script>redacted</script>";\n// ```\n',
  improvedCode:'const AI_SECRET = "different-token";\n',
  score:78, scoreBreakdown:{correctness:80,security:60,performance:90,maintainability:76,quality:84},
  summary:'Review summary <img src=x onerror=alert(1)>',
  strengths:['Clear naming'],
  staticAnalysis:{engine:'ESLint',status:'partial',ruleCount:23,reportedFindings:1,totalFindings:4,truncated:true,scoreMode:'hybrid-findings'},
  issues:[
    {severity:'low',type:'style',source:'ai',title:'Naming issue',explanation:'Improve readability',suggestion:'Rename it',line:2},
    {severity:'critical',type:'security',source:'static',ruleId:'no-eval',title:'Unsafe execution',explanation:'Untrusted input',suggestion:'Use a safe parser',line:1,column:7},
    {severity:'high',type:'bug',title:'Legacy finding',explanation:'Legacy data',suggestion:'Fix logic'},
  ],
  complexity:{scope:'Function',time:'O(n)',space:'O(1)',timeReason:'Single loop',spaceReason:'Constant memory'},
  suggestedComplexity:{scope:'Function',time:'O(n)',space:'O(1)',timeReason:'No new loops'},
};

test('default report contains real quality and finding data but excludes raw code and account data', () => {
  const r = createReviewReport(review,null,{},date);
  const md = reportMarkdown(r);
  const serialized = JSON.stringify(r);
  for (const secret of ['ORIGINAL_SECRET','AI_SECRET','private-id','private-user','private@example.test']) {
    assert.ok(!md.includes(secret));
    assert.ok(!serialized.includes(secret));
  }
  assert.equal(r.overallScore,'78/100'); assert.equal(r.highPriority,2);
  assert.ok(md.includes('78/100'));
  assert.ok(md.includes('1 critical · 1 high · 0 medium · 1 low'));
  assert.ok(md.includes('1 static · 1 AI · 1 source not recorded'));
  assert.ok(md.includes('Partial hybrid review'));
  assert.ok(md.includes('1 of 4 findings'));
  assert.ok(md.includes('Review date:** 2026-12-29 00:12:00 UTC'));
  assert.ok(md.includes('Exported:** 2026-12-30 12:00:00 UTC'));
  assert.ok(md.includes('Recommendation:** Use a safe parser'));
  assert.ok(md.includes('Column') === false || md.includes('column 7'));
  assert.ok(md.indexOf('Unsafe execution') < md.indexOf('Legacy finding'));
  assert.ok(md.indexOf('Legacy finding') < md.indexOf('Naming issue'));
  assert.ok(!md.includes('<img'));
  assert.ok(md.includes('&lt;img'));
  assert.ok(md.includes('Suggested worst-case time'));
});

test('attachments are independently opt-in and Markdown fences do not break on source backticks', () => {
  const opt = reportMarkdown(createReviewReport(review,null,{includeOriginal:true},date));
  assert.ok(opt.includes(review.sourceCode));
  assert.ok(!opt.includes('AI_SECRET'));
  assert.ok(opt.includes('````\n' + review.sourceCode + '````'));
  const newSuggestion = {improvedCode:'const freshSuggestion = 123;', reviewMode:'edits', skippedEdits:1};
  const md = reportMarkdown(createReviewReport(review,newSuggestion,{includeSuggested:true},date));
  assert.ok(md.includes('const freshSuggestion = 123;'));
  assert.ok(!md.includes('AI_SECRET'));
  assert.ok(!md.includes('ORIGINAL_SECRET'));
  assert.ok(md.includes('1 proposed edit was skipped'));
  assert.ok(!md.includes('Suggested worst-case time'));
});

test('legacy and guest results stay truthful when data is missing', () => {
  const guest = {guest:true,language:'python',summary:'Sample',issues:[],sourceCode:'pass',score:null};
  const r = createReviewReport(guest,null,{includeOriginal:false,includeSuggested:true},date);
  const md = reportMarkdown(r);
  assert.equal(r.reviewDate,null);assert.equal(r.overallScore,'Not recorded');
  assert.equal(r.includeSuggested,false);assert.equal(r.findings,0);
  assert.ok(md.includes('Guest review'));
  assert.ok(md.includes('Analysis method not recorded'));
  assert.ok(md.includes('No complexity estimates were recorded'));
  assert.ok(md.includes('No generated suggested code is available'));
  assert.ok(md.includes('No findings were reported'));
  assert.deepEqual(reportCodeAvailability(guest,null),{original:true,suggested:false});
});

test('complexity is not compared between different scopes', () => {
  const r = createReviewReport({...review,suggestedComplexity:{scope:'Different scope',time:'O(1)'}},null,{},date);
  assert.ok(reportMarkdown(r).includes('No comparable estimate'));
  assert.ok(!reportMarkdown(r).includes('Suggested worst-case time'));
});

test('filenames are safe, contain no account identifiers, and preserve supported language', () => {
  assert.equal(reportFilename({language:'c++'},'pdf',date),'ai-code-review-cpp-2026-12-30-12-00-00.pdf');
  assert.equal(reportFilename({language:'../../private'},'md',date),'ai-code-review-code-2026-12-30-12-00-00.md');
});

test('exports matched and unverified AI source location checks without quoting evidence', () => {
  const reports = { ...review, issues: [
    { ...review.issues[0], evidenceStatus:'matched', evidence:'raw secret fragment' },
    { ...review.issues[0], title:'Unlocated finding', evidenceStatus:'unverified', line:null },
  ] };
  const md = reportMarkdown(createReviewReport(reports,null,{},date));
  assert.ok(md.includes('Source location matched; finding remains advisory'));
  assert.ok(md.includes('Source location could not be verified'));
  assert.ok(!md.includes('raw secret fragment'));
});
