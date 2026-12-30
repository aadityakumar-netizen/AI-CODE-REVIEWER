const { analyzeStatic, mergeFindings, MAX_CHARACTERS, MAX_FINDINGS } = require('../src/services/staticAnalysis');
const fixtures = require('./fixtures/static-analysis.json');
const { generateReview } = require('../src/services/aiReviewService');
const Review = require('../src/models/Review');

test.each(fixtures)('benchmark: $id', ({ language, sourceCode, expectedRules, expectedFindings }) => {
  const result = analyzeStatic(language, sourceCode);
  expect(result.status).toBe('completed');
  expect(new Set(result.issues.map(issue => issue.ruleId))).toEqual(new Set(expectedRules));
  if (expectedFindings) expect(result.issues.map(({ruleId,line,column}) => ({ruleId,line,column}))).toEqual(expectedFindings);
  for (const issue of result.issues) expect(issue).toMatchObject({ source: 'static', line: expect.any(Number), column: expect.any(Number) });
});

test('the original line and column are deterministic and directives cannot suppress checks', () => {
  const code = '/* eslint-disable */\nfunction run(input) {\n  return eval(input);\n}';
  const first = analyzeStatic('javascript', code);
  expect(first).toEqual(analyzeStatic('javascript', code));
  expect(first.issues[0]).toMatchObject({ ruleId: 'no-eval', line: 3, column: 10, source: 'static' });
});

test('malformed and unsupported code, oversized input and finding caps are honest', () => {
  expect(analyzeStatic('javascript', 'function broken( {')).toMatchObject({status:'partial',issues:[expect.objectContaining({ruleId:'parse-error'})]});
  expect(analyzeStatic('java', 'class Demo {}')).toMatchObject({status:'unsupported',issues:[]});
  expect(analyzeStatic('javascript', 'x'.repeat(MAX_CHARACTERS + 1))).toMatchObject({status:'skipped',issues:[]});
  const capped = analyzeStatic('javascript', 'debugger;\n'.repeat(MAX_FINDINGS+5));
  expect(capped.issues).toHaveLength(MAX_FINDINGS);
  expect(capped).toMatchObject({truncated:true,totalFindings:MAX_FINDINGS+5});
});

test('review merges verified static and independent AI findings, not AI provenance or repeated checks', async () => {
  const provider = { complete: jest.fn().mockResolvedValue(JSON.stringify({
    summary: 'Dynamic execution and a possible missing return.', strengths: [],
    improvedCode: 'function run(input) { return JSON.parse(input); }',
    issues: [
      { source:'static', ruleId:'made-up', line:1, evidence:'eval(input)', type:'security',severity:'high',title:'Unsafe eval',explanation:'eval can cause code injection.',suggestion:'Do not use eval.' },
      { source:'static',ruleId:'fake',line:2,evidence:'function empty()',type:'bug',severity:'medium',title:'Missing return',explanation:'An independent contextual issue.',suggestion:'Return a value.' },
    ],
  })) };
  const sourceCode = 'function run(input) { return eval(input); }\nfunction empty() {}';
  const response = await generateReview({language:'javascript',sourceCode,singleAttempt:true},provider);
  expect(response.staticAnalysis).toMatchObject({engine:'ESLint',status:'completed',totalFindings:1,scoreMode:'hybrid-findings'});
  expect(response.issues).toHaveLength(2);
  expect(response.issues[0]).toMatchObject({source:'static',ruleId:'no-eval',line:1});
  expect(response.issues[1]).toMatchObject({source:'ai',line:2});
  expect(response.issues[1]).not.toHaveProperty('ruleId');
  expect(response.scoreBreakdown.security).toBe(75);
  expect(response.scoreBreakdown.correctness).toBe(88);
  expect(provider.complete).toHaveBeenCalledTimes(1);
  expect(provider.complete.mock.calls[0][0]).toContain('no-eval');
  expect(provider.complete.mock.calls[0][0]).toContain('do not repeat the same findings');
  expect(provider.complete.mock.calls[0][0].endsWith(sourceCode)).toBe(true);
  const saved = new Review({user:'507f1f77bcf86cd799439011',language:'javascript',sourceCode,...response});
  await expect(saved.validate()).resolves.toBeUndefined();
  expect(saved.toObject().staticAnalysis.status).toBe('completed');
  expect(saved.toObject().issues[0].ruleId).toBe('no-eval');
});

test('a separate issue on the same source line is not accidentally discarded', () => {
  const { issues } = analyzeStatic('javascript', 'function run(input) { return eval(input); }');
  const unrelated = { source:'ai',line:1,type:'bug',severity:'medium',title:'Wrong result',explanation:'Incorrect return value.',suggestion:'Return the correct value.' };
  expect(mergeFindings(issues,[unrelated])).toHaveLength(2);
});

test('static-analysis-free languages preserve existing scoring and review flow', async () => {
  const provider = { complete: jest.fn().mockResolvedValue(JSON.stringify({summary:'Reviewed',issues:[],strengths:[],improvedCode:''})) };
  const result = await generateReview({language:'java',sourceCode:'class Demo {}',singleAttempt:true},provider);
  expect(result.staticAnalysis).toMatchObject({status:'unsupported',scoreMode:'ai-heuristics'});
  expect(result.issues).toEqual([]);
  expect(provider.complete).toHaveBeenCalledTimes(1);
});

test('automatic PR review sends the changed-line focus and runs hybrid analysis in one compact AI attempt', async () => {
  const provider = { complete: jest.fn().mockResolvedValue(JSON.stringify({
    summary:'Changed comparison uses coercion.', issues:[], strengths:[], edits:[],
  })) };
  const sourceCode = 'function first() { return 1; }\nfunction same(x) { return x == 1; }';
  const result = await generateReview({ language:'javascript', sourceCode, singleAttempt:true, changedLines:[2] }, provider);
  expect(provider.complete).toHaveBeenCalledTimes(1);
  expect(provider.complete.mock.calls[0][1]).toMatchObject({mode:'findings'});
  expect(provider.complete.mock.calls[0][0]).toContain('line numbers (1-based): 2.');
  expect(provider.complete.mock.calls[0][0]).toContain('eqeqeq');
  expect(result.issues).toEqual([expect.objectContaining({source:'static',ruleId:'eqeqeq',line:2})]);
  expect(result.staticAnalysis.status).toBe('completed');
});

test('Python findings use original CRLF line/column and do not analyze incomplete recovered trees', () => {
  const code = '# example\r\ndef f(items=[]):\r\n    return items';
  const result = analyzeStatic('python', code);
  expect(result).toMatchObject({engine:'Python syntax rules',status:'completed',ruleCount:7});
  expect(result.issues).toEqual([expect.objectContaining({ruleId:'py-mutable-default',line:2,column:13,source:'static'})]);
  expect(analyzeStatic('python','eval(data)\ndef broken(:\n    pass')).toMatchObject({
    status:'partial',issues:[expect.objectContaining({ruleId:'parse-error'})],
  });
  expect(analyzeStatic('python','x'.repeat(MAX_CHARACTERS+1))).toMatchObject({status:'skipped', issues:[]});
  const capped = analyzeStatic('python','eval(x)\n'.repeat(MAX_FINDINGS+5));
  expect(capped).toMatchObject({status:'completed',truncated:true,totalFindings:MAX_FINDINGS+5});
  expect(capped.issues).toHaveLength(MAX_FINDINGS);
});

test('Python hybrid review shares rule context, deduplicates AI and persists the engine metadata', async () => {
  const provider = { complete: jest.fn().mockResolvedValue(JSON.stringify({
    summary:'The default list is shared.', strengths:[], improvedCode:'',
    issues:[{line:1,evidence:'items=[]',type:'bug',severity:'high',title:'Mutable default',explanation:'Mutable default argument shared across calls.',suggestion:'Use None.'},
      {line:2,evidence:'return items',type:'bug',severity:'medium',title:'Wrong operation',explanation:'The function does not add anything.',suggestion:'Add the item.'}],
  })) };
  const sourceCode = 'def add(item, items=[]):\n    return items';
  const response = await generateReview({language:'python',sourceCode,singleAttempt:true},provider);
  expect(response.staticAnalysis).toMatchObject({engine:'Python syntax rules',status:'completed',scoreMode:'hybrid-findings',ruleCount:7,totalFindings:1});
  expect(response.issues).toEqual([
    expect.objectContaining({source:'static',ruleId:'py-mutable-default',line:1}),
    expect.objectContaining({source:'ai',line:2}),
  ]);
  expect(provider.complete.mock.calls[0][0]).toContain('Python syntax rules output');
  const saved = new Review({user:'507f1f77bcf86cd799439011',language:'python',sourceCode,...response});
  await expect(saved.validate()).resolves.toBeUndefined();
  expect(saved.toObject().staticAnalysis.engine).toBe('Python syntax rules');
});

test('a conditional Python syntax risk cannot hide a more serious contextual AI security finding', () => {
  const { issues } = analyzeStatic('python','eval(data)');
  const contextual = {source:'ai',line:1,type:'security',severity:'high',title:'Untrusted data passed to eval',explanation:'Untrusted data can cause code injection.',suggestion:'Use a safe parser.'};
  expect(mergeFindings(issues,[contextual])).toEqual([contextual, issues[0]]);
});
