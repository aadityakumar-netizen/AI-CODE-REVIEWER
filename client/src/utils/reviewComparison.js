// Compare reported findings, not verified bugs. Match only compatible sources
// and titles/rules, and avoid guessing when repeated findings are ambiguous.
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
const score = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
const mode = review => review?.staticAnalysis?.scoreMode;
const issues = review => Array.isArray(review?.issues) ? review.issues.filter(issue => issue && typeof issue === 'object') : [];
const key = issue => {
  const title = normalize(issue.title);
  return title ? JSON.stringify([normalize(issue.source), normalize(issue.ruleId), normalize(issue.type), title]) : null;
};
function group(list) {
  const map = new Map();
  list.forEach(issue => {
    const id = key(issue);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(issue);
  });
  return map;
}
function anchor(review, issue) {
  if (!Number.isInteger(issue.line) || issue.line < 1 || typeof review.sourceCode !== 'string') return '';
  return normalize(review.sourceCode.split(/\r\n?|\n/)[issue.line - 1]);
}
export function compareReviews(before, after) {
  if (!before?.language || before.language !== after?.language) return null;
  const a = before.staticAnalysis, b = after.staticAnalysis;
  const comparable = ['hybrid-findings', 'ai-heuristics'].includes(mode(before)) &&
    mode(before) === mode(after) && ['completed', 'unsupported', 'skipped', 'unavailable'].includes(a.status) && a.status === b.status && a.engine === b.engine &&
    a.ruleCount === b.ruleCount && !a.truncated && !b.truncated &&
    a.status !== 'partial' && b.status !== 'partial';
  const beforeScore = score(before.score), afterScore = score(after.score);
  const old = group(issues(before)), next = group(issues(after));
  const cleared = [], remaining = [], added = [], uncertain = [];
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const previous = [...(old.get(id) || [])], current = [...(next.get(id) || [])];
    if (!id) { uncertain.push(...previous.map(issue => ({ before: issue })), ...current.map(issue => ({ after: issue }))); continue; }
    if (previous.length === 1 && current.length === 1) {
      remaining.push({ before: previous[0], after: current[0] }); continue;
    }
    // Resolve duplicates only when the original line text identifies a unique
    // occurrence on each side, including when the line number has moved.
    for (const issue of [...previous]) {
      const code = anchor(before, issue);
      if (!code || previous.filter(item => anchor(before, item) === code).length !== 1) continue;
      const matches = current.filter(item => anchor(after, item) === code);
      if (matches.length !== 1) continue;
      remaining.push({ before: issue, after: matches[0] });
      previous.splice(previous.indexOf(issue), 1);
      current.splice(current.indexOf(matches[0]), 1);
    }
    if (previous.length && current.length) {
      uncertain.push(...previous.map(issue => ({ before: issue })), ...current.map(issue => ({ after: issue })));
    } else {
      cleared.push(...previous);
      added.push(...current);
    }
  }
  return {
    beforeScore, afterScore, comparable,
    scoreDelta: comparable && beforeScore !== null && afterScore !== null ? Math.round((afterScore - beforeScore) * 100) / 100 : null,
    beforeCount: issues(before).length, afterCount: issues(after).length,
    unchangedCode: typeof before.sourceCode === 'string' && before.sourceCode === after.sourceCode,
    cleared, remaining, added, uncertain,
  };
}
