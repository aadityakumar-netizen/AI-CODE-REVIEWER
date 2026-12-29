const { parseFilters, buildQuery, summarize, REVIEW_LIMIT } = require('../src/services/developerAnalytics');

const now = new Date('2026-12-29T17:00:00Z');
const filters = parseFilters({},now);
const issue = (type,ruleId,source='static',severity='low') => ({type,ruleId,source,severity,title:'PRIVATE_TITLE',explanation:'PRIVATE_EXPLANATION'});
function row(id, score, issues=[], mode='hybrid-findings', language='javascript', date='2026-12-29T12:00:00Z') {
  return { _id:id,language,score,createdAt:new Date(date),scoreBreakdown:{correctness:score,security:100},
    ...(mode==='legacy'?{}:{staticAnalysis:{scoreMode:mode}}),issues,sourceCode:'PRIVATE_SOURCE',improvedCode:'PRIVATE_IMPROVED' };
}

test('normalizes date filters in UTC and rejects unsupported and object-valued inputs',()=>{
  const week=parseFilters({range:'7',language:'javascript',mode:'hybrid-findings'},now);
  expect(week.from.toISOString()).toBe('2026-12-23T00:00:00.000Z');
  expect(buildQuery('account',week)).toEqual({user:'account',createdAt:{$lte:now,$gte:week.from},language:'javascript','staticAnalysis.scoreMode':'hybrid-findings'});
  expect(buildQuery('account',parseFilters({mode:'legacy'},now))['staticAnalysis.scoreMode']).toEqual({$nin:['hybrid-findings','ai-heuristics']});
  for(const input of [{range:'999'},{language:'constructor'},{mode:'unknown'},{range:['7']},{language:{$ne:null}}]) expect(parseFilters(input,now)).toBeNull();
});

test('empty data does not invent zeros as scores, findings, recommendations or progress',()=>{
  const result=summarize([],filters);
  expect(result.summary).toEqual({reviewCount:0,scoredReviews:0,averageScore:null,bestScore:null,findingCount:0,findingsPerReview:null,highPriorityFindings:0});
  expect(result.quality.every(item=>item.average===null&&item.sampleSize===0)).toBe(true);
  expect(result.recommendations).toEqual([]);
  expect(result.progress).toEqual([]);
  expect(result.trend.points).toEqual([]);
});

test('counts distinct affected reviews, records provenance and omits raw source or AI text',()=>{
  const data=[
    row('1',90,[issue('style','eqeqeq'),issue('style','eqeqeq'),issue('security',undefined,'ai','high')]),
    row('2',80,[issue('style','eqeqeq'),issue('bug','no-unreachable')]),
    row('3',70,[{type:'security',severity:'critical',title:'PRIVATE_TITLE'}],'legacy','python'),
  ];
  const result=summarize(data,filters);
  expect(result.summary).toMatchObject({reviewCount:3,averageScore:80,bestScore:90,findingCount:6,findingsPerReview:2,highPriorityFindings:2});
  expect(result.typeCounts.find(x=>x.key==='style')).toMatchObject({findings:3,reviewsAffected:2,affectedPercent:67});
  expect(result.recurringRules).toEqual([expect.objectContaining({key:'eqeqeq',reviewsAffected:2,findings:3})]);
  expect(result.sources).toEqual({static:4,ai:1,legacy:1});
  expect(result.modes).toEqual({'hybrid-findings':2,'ai-heuristics':0,legacy:1});
  expect(result.recommendations).toEqual(expect.arrayContaining([expect.objectContaining({kind:'rule',key:'eqeqeq',recurring:true}),expect.objectContaining({kind:'category',key:'security',reviewsAffected:2})]));
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE_SOURCE|PRIVATE_IMPROVED|PRIVATE_TITLE|PRIVATE_EXPLANATION/);
});

test('one file with repeated same rule is not recurrence, and AI cannot invent static rules',()=>{
  const result=summarize([row('1',85,[issue('style','eqeqeq'),issue('style','eqeqeq'),issue('bug','no-eval','ai','high'),issue('bug','constructor')])],filters);
  expect(result.recurringRules).toHaveLength(0);
  expect(result.typeCounts.find(x=>x.key==='style').reviewsAffected).toBe(1);
  expect(result.recommendations.some(x=>x.kind==='rule')).toBe(false);
});

test('compares only same language and scoring method with at least three observations per window',()=>{
  const same=[95,94,93,75,74,73].map((score,i)=>row(String(i),score,[],'hybrid-findings','javascript',`2026-12-${29-i}T12:00:00Z`));
  const mixed=[row('legacy',100,[],'legacy','javascript'),row('python',100,[],'ai-heuristics','python'),row('ts',99,[],'hybrid-findings','typescript'),...same];
  const result=summarize(mixed,filters);
  const match=result.progress.find(x=>x.language==='javascript'&&x.mode==='hybrid-findings');
  expect(match).toMatchObject({reviewCount:6,sampleSize:3,currentAverage:94,previousAverage:74,delta:20});
  expect(result.progress.filter(x=>x!==match).every(x=>x.sampleSize===0&&x.delta===null)).toBe(true);
});

test('handles missing and malformed legacy scores independently from valid zero',()=>{
  const result=summarize([row('1',0),row('2',null),row('3','90'),row('4',NaN),row('5',110)],filters);
  expect(result.summary).toMatchObject({reviewCount:5,scoredReviews:1,averageScore:0,bestScore:0});
  expect(result.quality.find(x=>x.key==='correctness')).toMatchObject({average:0,sampleSize:1});
  expect(result.trend.points).toEqual([{period:'2026-12-29',averageScore:0,reviewCount:1}]);
});

test('uses chronological UTC periods without fabricating missing dates or zero-score buckets',()=>{
  const result=summarize([row('1',100,[],'hybrid-findings','javascript','2026-12-29T00:30:00Z'),row('2',80,[],'hybrid-findings','javascript','2026-12-29T00:00:00Z'),row('3',70,[],'legacy','python','2026-12-26T23:59:00Z')],parseFilters({range:'7'},now));
  expect(result.trend).toEqual({granularity:'day',periodsOmitted:0,points:[{period:'2026-12-26',averageScore:70,reviewCount:1},{period:'2026-12-29',averageScore:90,reviewCount:2}]});
});

test('caps processing at latest 1000 matching reviews and marks truncated coverage',()=>{
  const records=Array.from({length:REVIEW_LIMIT+1},(_,i)=>row(String(i),i===REVIEW_LIMIT?0:100));
  const result=summarize(records,filters);
  expect(result.coverage).toMatchObject({truncated:true,limit:1000});
  expect(result.summary).toMatchObject({reviewCount:1000,averageScore:100,bestScore:100});
  expect(result.recent).toHaveLength(5);
});

test('recognizes recurring Python rules without mixing AI-only and hybrid progress',()=>{
  const result=summarize([
    row('1',90,[issue('bug','py-mutable-default','static','high')],'hybrid-findings','python'),
    row('2',91,[issue('bug','py-mutable-default','static','high')],'hybrid-findings','python'),
    row('3',100,[],'ai-heuristics','python'),
  ],filters);
  expect(result.recurringRules).toEqual([expect.objectContaining({key:'py-mutable-default',reviewsAffected:2})]);
  expect(result.recommendations).toEqual([expect.objectContaining({key:'py-mutable-default',action:expect.stringContaining('None')})]);
  expect(result.progress).toEqual([expect.objectContaining({mode:'hybrid-findings',reviewCount:2}),expect.objectContaining({mode:'ai-heuristics',reviewCount:1})]);
});
