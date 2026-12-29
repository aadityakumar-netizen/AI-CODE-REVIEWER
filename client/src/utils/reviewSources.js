export function getReviewSources(review) {
  const issues = review.issues || [];
  const staticCount = issues.filter(issue => issue.source === 'static').length;
  const aiCount = issues.length - staticCount;
  const meta = review.staticAnalysis;
  const hybrid = meta?.status === 'completed' || meta?.status === 'partial';
  return { staticCount, aiCount, hybrid, meta };
}

export function filterReviewIssues(issues = [], filter = 'all') {
  if (filter === 'static') return issues.filter(issue => issue.source === 'static');
  if (filter === 'ai') return issues.filter(issue => issue.source !== 'static');
  return issues;
}
