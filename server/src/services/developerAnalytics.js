const { ALL_RULES: RULES } = require('./staticAnalysis');

const REVIEW_LIMIT = 1000;
const LANGUAGES = ['javascript', 'typescript', 'python', 'c++', 'java', 'go'];
const MODES = ['hybrid-findings', 'ai-heuristics', 'legacy'];
const CATEGORIES = ['correctness','security','performance','maintainability','quality'];
const TYPES = ['bug','security','performance','style','other'];
const SEVERITIES = ['critical','high','medium','low','unknown'];
const SOURCES = ['static','ai','legacy'];
const DAY = 24 * 60 * 60 * 1000;
const MAX_PERIODS = 24;
const TYPE_LEARNING = {
  bug: { label: 'Correctness and edge cases', action: 'Write tests for boundary values, empty inputs and unexpected types. Trace the failing branch before fixing the code.' },
  security: { label: 'Secure input and authentication', action: 'Practice validating untrusted input, parameterizing database queries, and checking authorization at server-side boundaries.' },
  performance: { label: 'Complexity and efficiency', action: 'Measure the slow path, count repeated work and try a simpler data structure. Compare time and space complexity before and after.' },
  style: { label: 'Readable, maintainable code', action: 'Refactor one long or unclear function into small, descriptive units. Add focused tests to preserve behavior.' },
  other: { label: 'Review unfamiliar findings', action: 'Open the affected reviews, verify each reported issue, and add a targeted test or small fix where appropriate.' },
};

const round = n => Math.round(n * 10) / 10;
const validScore = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
const average = numbers => numbers.length ? round(numbers.reduce((sum,n)=>sum+n,0) / numbers.length) : null;
const modeOf = row => MODES.slice(0,2).includes(row.staticAnalysis?.scoreMode) ? row.staticAnalysis.scoreMode : 'legacy';
const languageOf = row => LANGUAGES.includes(row.language) ? row.language : 'other';
const dateOf = row => Number.isFinite(new Date(row.createdAt).getTime()) && row.createdAt != null ? new Date(row.createdAt) : null;

function parseFilters(query = {}, now = new Date()) {
  const range = query.range ?? 'all';
  const language = query.language ?? 'all';
  const mode = query.mode ?? 'all';
  if (!['7','30','90','all'].includes(range) || !['all', ...LANGUAGES].includes(language) || !['all', ...MODES].includes(mode)) {
    return null;
  }
  const until = new Date(now);
  const from = range === 'all' ? null : new Date(Date.UTC(until.getUTCFullYear(), until.getUTCMonth(), until.getUTCDate()) - (Number(range) - 1) * DAY);
  return { range, language, mode, from, until };
}

function buildQuery(userId, filters) {
  const filter = { user: userId, createdAt: { $lte: filters.until } };
  if (filters.from) filter.createdAt.$gte = filters.from;
  if (filters.language !== 'all') filter.language = filters.language;
  if (filters.mode === 'legacy') filter['staticAnalysis.scoreMode'] = { $nin: ['hybrid-findings','ai-heuristics'] };
  else if (filters.mode !== 'all') filter['staticAnalysis.scoreMode'] = filters.mode;
  return filter;
}

function periodStart(date, granularity) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (granularity === 'week') day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  if (granularity === 'month') day.setUTCDate(1);
  return day.toISOString().slice(0,10);
}

function scoreTrend(records, filters) {
  const dated = records.map(row => ({ date: dateOf(row), score: row.score })).filter(entry=>entry.date && validScore(entry.score));
  const span = dated.length ? (Math.max(...dated.map(x=>x.date.getTime())) - Math.min(...dated.map(x=>x.date.getTime()))) / DAY : 0;
  const granularity = filters.range === '7' ? 'day' : ['30','90'].includes(filters.range) ? 'week' : span <= 30 ? 'day' : span <= 120 ? 'week' : 'month';
  const buckets = new Map();
  for (const { date, score } of dated) {
    const key = periodStart(date,granularity);
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(score);
  }
  const all = [...buckets.entries()].sort(([a],[b])=>a.localeCompare(b));
  return { granularity, periodsOmitted: Math.max(0,all.length-MAX_PERIODS),
    points: all.slice(-MAX_PERIODS).map(([period,scores])=>({ period, averageScore: average(scores), reviewCount: scores.length })) };
}

function likeForLike(records) {
  const groups = new Map();
  // Records are newest first. Keep incomparable languages/scoring modes apart.
  for (const row of records) {
    const language = languageOf(row);
    const mode = modeOf(row);
    const key = language + ':' + mode;
    if (!groups.has(key)) groups.set(key,{language,mode,reviewCount:0,scores:[]});
    const group = groups.get(key);
    group.reviewCount++;
    if (validScore(row.score)) group.scores.push(row.score);
  }
  return [...groups.values()].map(({language,mode,reviewCount,scores})=>{
    // At least three observations in both non-overlapping windows.
    const sampleSize = scores.length >= 6 ? Math.min(5,Math.floor(scores.length / 2)) : 0;
    const current = sampleSize ? average(scores.slice(0,sampleSize)) : null;
    const previous = sampleSize ? average(scores.slice(sampleSize,sampleSize*2)) : null;
    return { language, mode, reviewCount, scoredReviews: scores.length, averageScore: average(scores),
      sampleSize, currentAverage:current, previousAverage:previous, delta:sampleSize ? round(current-previous) : null };
  }).sort((a,b)=>b.reviewCount-a.reviewCount || a.language.localeCompare(b.language) || a.mode.localeCompare(b.mode));
}

function increment(map, key, severity, seen) {
  if (!map.has(key)) map.set(key,{key,findings:0,reviewsAffected:0,highPriority:0});
  const bucket = map.get(key);
  bucket.findings++;
  if (severity === 'critical' || severity === 'high') bucket.highPriority++;
  if (!seen.has(key)) { bucket.reviewsAffected++; seen.add(key); }
}
function rank(a,b) {
  return b.reviewsAffected-a.reviewsAffected || b.highPriority-a.highPriority || b.findings-a.findings || a.key.localeCompare(b.key);
}
function recommendationForType(count) {
  return { kind:'category', key:count.key, title:TYPE_LEARNING[count.key].label, action:TYPE_LEARNING[count.key].action,
    reviewsAffected:count.reviewsAffected, findings:count.findings, recurring:count.reviewsAffected>=2 };
}
function learningRecommendations(types,rules) {
  // Specific rule-based recommendations first; avoid presenting duplicate
  // rule+category advice as two independent learning priorities.
  const out = [];
  const covered = new Set();
  const prioritized = rules.filter(rule=>rule.reviewsAffected>=2 || rule.highPriority>0);
  for (const rule of prioritized) {
    if (covered.has(rule.type)) continue;
    out.push({ kind:'rule', key:rule.key, title:rule.label, action:rule.action,
      reviewsAffected:rule.reviewsAffected, findings:rule.findings, recurring:rule.reviewsAffected>=2 });
    covered.add(rule.type);
    if (out.length>=3) return out;
  }
  for (const type of types) {
    if (!covered.has(type.key)) out.push(recommendationForType(type));
    if (out.length>=3) break;
  }
  return out;
}

function summarize(rows, filters) {
  const truncated = rows.length > REVIEW_LIMIT;
  const records = rows.slice(0,REVIEW_LIMIT);
  const scores = records.map(row=>row.score).filter(validScore);
  const modeCounts = Object.fromEntries(MODES.map(mode=>[mode,0]));
  const severityCounts = Object.fromEntries(SEVERITIES.map(severity=>[severity,0]));
  const sourceCounts = Object.fromEntries(SOURCES.map(source=>[source,0]));
  const typeMap = new Map(), ruleMap = new Map(), languageMap = new Map();
  let findingCount = 0;
  for (const row of records) {
    modeCounts[modeOf(row)]++;
    const language = languageOf(row);
    languageMap.set(language,(languageMap.get(language)||0)+1);
    const seenTypes = new Set(), seenRules = new Set();
    for (const issue of Array.isArray(row.issues) ? row.issues : []) {
      if (!issue || typeof issue !== 'object') continue;
      findingCount++;
      const type = TYPES.includes(issue.type) ? issue.type : 'other';
      const severity = SEVERITIES.includes(issue.severity) ? issue.severity : 'unknown';
      const source = issue.source === 'static' ? 'static' : issue.source === 'ai' ? 'ai' : 'legacy';
      severityCounts[severity]++;
      sourceCounts[source]++;
      increment(typeMap,type,severity,seenTypes);
      // Do not derive a recurrence pattern from free-form model titles.
      if (source === 'static' && typeof issue.ruleId === 'string' && Object.hasOwn(RULES,issue.ruleId)) {
        increment(ruleMap,issue.ruleId,severity,seenRules);
      }
    }
  }
  const typeCounts = [...typeMap.values()].sort(rank).map(item=>({...item,affectedPercent:records.length?Math.round(item.reviewsAffected/records.length*100):0}));
  const ruleCounts = [...ruleMap.values()].sort(rank).map(item=>({...item, label:RULES[item.key].title, type:RULES[item.key].type, action:RULES[item.key].suggestion}));
  return {
    coverage: { range:filters.range, language:filters.language, mode:filters.mode, from:filters.from?.toISOString() ?? null, until:filters.until.toISOString(), limit:REVIEW_LIMIT, truncated },
    summary: {
      reviewCount:records.length, scoredReviews:scores.length, averageScore:average(scores), bestScore:scores.length?Math.max(...scores):null,
      findingCount, findingsPerReview:records.length?round(findingCount/records.length):null, highPriorityFindings:severityCounts.high+severityCounts.critical,
    },
    quality: CATEGORIES.map(key=>{
      const values=records.map(row=>row.scoreBreakdown?.[key]).filter(validScore);
      return { key, average:average(values), sampleSize:values.length };
    }),
    languages:[...languageMap.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([language,count])=>({language,count})),
    modes:modeCounts, severity:severityCounts, sources:sourceCounts,
    typeCounts, recurringRules:ruleCounts.filter(rule=>rule.reviewsAffected>=2).slice(0,6).map(({action,...rule})=>rule),
    trend:scoreTrend(records,filters),
    progress:likeForLike(records),
    recommendations:learningRecommendations(typeCounts,ruleCounts),
    recent: records.slice(0,5).map(row=>({ id:String(row._id), language:languageOf(row), mode:modeOf(row), score:validScore(row.score)?row.score:null, createdAt:dateOf(row)?.toISOString() ?? null })),
  };
}

module.exports = { REVIEW_LIMIT, parseFilters, buildQuery, summarize };
