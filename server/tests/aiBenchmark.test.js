const { evaluateCase } = require('../scripts/benchmark-ai');
const cases = require('./fixtures/ai-evaluation.json');
const { analyzeStatic } = require('../src/services/staticAnalysis');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('the opt-in AI benchmark has one bug and clean example for each supported language', () => {
  expect(cases).toHaveLength(12);
  expect(new Set(cases.map(item=>item.language)).size).toBe(6);
  for (const item of cases) {
    expect(item.sourceCode).toBeTruthy();
    expect(item.expected.length).toBe(item.id.endsWith('-bug')?1:0);
    // Targets are contextual, not covered by the deterministic fixture rules.
    expect(analyzeStatic(item.language,item.sourceCode).issues).toEqual([]);
  }
});
test('benchmark distinguishes matched topics from verified locations and extra findings', () => {
  const fixture=cases[0];
  const issue={source:'ai',type:'bug',title:'Off-by-one loop',explanation:'Array access out of bounds.'};
  expect(evaluateCase(fixture,{issues:[{...issue,line:null,evidenceStatus:'unverified'}]}))
    .toMatchObject({expected:1,topicMatches:1,locatedMatches:0,additionalFindings:0});
  expect(evaluateCase(fixture,{issues:[{...issue,source:'static',line:3},{...issue,line:3,evidenceStatus:'matched'}, {...issue,line:4,evidenceStatus:'matched'}]}))
    .toMatchObject({expected:1,topicMatches:1,locatedMatches:1,additionalFindings:1});
  expect(evaluateCase(cases[1],{issues:[issue]})).toMatchObject({expected:0,topicMatches:0,additionalFindings:1});
});
test('benchmark requires explicit live opt-in and makes no provider requests by default',()=>{
  const output=execFileSync(process.execPath,[path.join(__dirname,'../scripts/benchmark-ai.js')],{encoding:'utf8'});
  expect(output).toContain('No AI requests made');
});
