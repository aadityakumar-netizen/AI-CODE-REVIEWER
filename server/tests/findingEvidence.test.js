const { locateEvidence, prepareAIFindings } = require('../src/services/findingEvidence');
const { generateReview } = require('../src/services/aiReviewService');
const { mergeFindings, analyzeStatic, MAX_FINDINGS } = require('../src/services/staticAnalysis');
const { isUsable, applySuggestedEdits } = require('../src/services/codeEdits');
const generateSuggestedCode = require('../src/services/suggestedCode');
const Review = require('../src/models/Review');

const issue = (overrides = {}) => ({
  type:'bug',severity:'medium',line:2,evidence:'return x - 1;',
  title:'Wrong operator',explanation:'Subtracts instead of adding.',suggestion:'Use addition.',...overrides,
});
const code = 'function adjust(x) {\r\n  return x - 1;\r\n}';
const providerFor = (...responses) => ({complete:jest.fn().mockImplementation(async () => {
  if (!responses.length) throw new Error('Unexpected provider call');
  return JSON.stringify(responses.shift());
})});

test.each([
  {id:'correct line',line:2,evidence:'return x - 1;',expected:2},
  {id:'mistaken line',line:1,evidence:'return x - 1;',expected:2},
  {id:'out of range line',line:900,evidence:'return x - 1;',expected:2},
  {id:'missing line',line:null,evidence:'return x - 1;',expected:2},
  {id:'invented evidence',line:2,evidence:'return x / 0;',expected:null},
  {id:'multiline evidence',line:1,evidence:'function adjust(x) {\n  return x - 1;',expected:null},
  {id:'tiny punctuation',line:3,evidence:'}',expected:null},
  {id:'missing evidence',line:2,evidence:null,expected:null},
  {id:'overlong evidence',line:2,evidence:'a'.repeat(241),expected:null},
])('checks evidence: $id', ({line,evidence,expected}) => {
  expect(locateEvidence(code.split(/\r\n?|\n/),line,evidence)).toBe(expected);
});

test('ambiguous matches without a matching reported line are not guessed', () => {
  const lines = ['call(input);','call(input);','another();'];
  expect(locateEvidence(lines,3,'call(input)')).toBeNull();
  expect(locateEvidence(lines,2,'call(input)')).toBe(2);
});

test('exact duplicate AI findings count once; category or explanation differences remain', () => {
  const result = prepareAIFindings(code,[issue(), issue({severity:'high',line:1,title:' WRONG   OPERATOR '}),
    issue({type:'security'}),issue({explanation:'Different reasoning.'})]);
  expect(result).toHaveLength(3);
  expect(result[0]).toMatchObject({line:2,severity:'high',source:'ai',evidenceStatus:'matched'});
  expect(result.every(item=>!Object.hasOwn(item,'evidence'))).toBe(true);
});

test('raw AI evidence is never returned or persisted, unmatched locations have no marker', async () => {
  const provider = providerFor({summary:'Check the result.',issues:[
    issue({line:1}),issue({title:'Unlocated risk',evidence:'this was invented',line:1}),
  ],strengths:[],improvedCode:'function adjust(x) { return x + 1; }'});
  const result = await generateReview({language:'javascript',sourceCode:code,singleAttempt:true},provider);
  expect(result.issues).toEqual([
    expect.objectContaining({line:2,evidenceStatus:'matched'}),
    expect.objectContaining({line:null,evidenceStatus:'unverified'}),
  ]);
  for(const item of result.issues) expect(item).not.toHaveProperty('evidence');
  const saved = new Review({user:'507f1f77bcf86cd799439011',language:'javascript',sourceCode:code,...result});
  await expect(saved.validate()).resolves.toBeUndefined();
  expect(saved.toObject().issues[0]).toMatchObject({line:2,evidenceStatus:'matched'});
  expect(saved.toObject().issues[0]).not.toHaveProperty('evidence');
  expect(provider.complete).toHaveBeenCalledTimes(1);
});

test('a stronger or distinct contextual issue is not suppressed by a static finding', () => {
  const {issues:staticIssues}=analyzeStatic('javascript','function run(x){ return eval(x); }');
  const ai = [
    issue({line:1,type:'security',severity:'critical',title:'Untrusted data passed to eval'}),
    issue({line:1,type:'bug',severity:'medium',title:'eval return type differs'}),
    issue({line:1,type:'security',severity:'medium',title:'Missing access control',explanation:'An unrelated risk next to eval.'}),
    issue({line:1,type:'security',severity:'high',title:'Unsafe eval'}),
  ];
  const result=mergeFindings(staticIssues,ai);
  expect(result).toHaveLength(4);
  expect(result).toContain(ai[0]);expect(result).toContain(ai[1]);expect(result).toContain(ai[2]);expect(result).not.toContain(ai[3]);
});

test('the PR cap cannot hide a changed-line finding behind older findings', async () => {
  const sourceCode = 'debugger;\n'.repeat(MAX_FINDINGS+5)+'debugger;';
  const changedLines = [MAX_FINDINGS+6];
  const provider=providerFor({summary:'Reviewed',issues:[],strengths:[],edits:[]});
  const result=await generateReview({language:'javascript',sourceCode,singleAttempt:true,changedLines},provider);
  expect(result.issues).toEqual([expect.objectContaining({line:changedLines[0],ruleId:'no-debugger'})]);
  expect(result.staticAnalysis).toMatchObject({totalFindings:1,truncated:false});
  expect(provider.complete).toHaveBeenCalledTimes(1);
});

test('suggestions cannot introduce a new high-severity static rule or a new occurrence', () => {
  expect(isUsable('const answer = eval(input);','const answer = JSON.parse(input);','javascript')).toBe(false);
  expect(isUsable('eval(a);\neval(b);','eval(a);','javascript')).toBe(false);
  expect(isUsable('const answer = JSON.parse(input);','const answer = eval(input);','javascript')).toBe(true);
  expect(isUsable('function parse(x) {\n  return eval(x);\n}','function parse(x) { return eval(x); }','javascript')).toBe(true);
});

test('malformed Python and newly introduced mutable defaults are rejected; safe Python changes pass', () => {
  const original='def total(values):\n    return sum(values)';
  expect(isUsable('def total(values:\n    return sum(values)',original,'python')).toBe(false);
  expect(isUsable('def total(values=[]):\n    return sum(values)',original,'python')).toBe(false);
  expect(isUsable('def total(values):\n    return sum(values) if values else 0',original,'python')).toBe(true);
});

test('an unsafe independent edit is skipped without losing a valid edit', () => {
  const source='const x = JSON.parse(text);\nconst y = 1;';
  const result=applySuggestedEdits(source,[{before:'JSON.parse(text)',after:'eval(text)'},{before:'y = 1',after:'y = 2'}],'javascript');
  expect(result).toMatchObject({improvedCode:'const x = JSON.parse(text);\nconst y = 2;',skippedEdits:1});
});

test('unsafe returned full suggestion is not displayed; request budget stays unchanged', async () => {
  const provider=providerFor({summary:'Check the result.',issues:[issue({evidence:'return JSON.parse(input);'})],
    strengths:[],improvedCode:'function run(input) { return eval(input); }'});
  const sourceCode='function run(input) { return JSON.parse(input); }';
  const result=await generateReview({language:'javascript',sourceCode,singleAttempt:true},provider);
  expect(result.improvedCode).toBe('');
  expect(provider.complete).toHaveBeenCalledTimes(1);
});

test('unsafe on-demand Python correction fails and recovers with a safe edit within two calls', async () => {
  const rawBlock='\x60\x60\x60py\ndef f():\n    x = (\n\x60\x60\x60';
  const provider={complete:jest.fn().mockResolvedValueOnce(rawBlock).mockResolvedValueOnce(JSON.stringify({
    edits:[{before:'return 1',after:'return 2'}],
  }))};
  const result=await generateSuggestedCode({language:'python',sourceCode:'def f():\n    return 1',issues:[issue()]},provider);
  expect(result.improvedCode).toBe('def f():\n    return 2');
  expect(provider.complete).toHaveBeenCalledTimes(2);
});
