import { languageLabel } from './analyticsFormatting.js';

export const HISTORY_DEFAULTS = { query: '', language: 'all', severity: 'all', sort: 'newest' };
export const HISTORY_PAGE_SIZE = 12;

export function findingCounts(review) {
  const issues = Array.isArray(review?.issues) ? review.issues : [];
  return {
    total: issues.length,
    high: issues.filter(issue => issue?.severity === 'high' || issue?.severity === 'critical').length,
  };
}

function matchesSearch(review, terms) {
  if (!terms.length) return true;
  const issues = Array.isArray(review.issues) ? review.issues : [];
  const text = [
    languageLabel(review.language), review.language, review.summary,
    ...issues.flatMap(issue => [issue?.title, issue?.severity, issue?.type, issue?.ruleId]),
  ].filter(value => typeof value === 'string').join(' ').toLowerCase();
  return terms.every(term => text.includes(term));
}

function matchesSeverity(review, severity) {
  if (severity === 'all') return true;
  const { total, high } = findingCounts(review);
  if (severity === 'priority') return high > 0;
  if (severity === 'clean') return total === 0;
  if (severity === 'findings') return total > 0;
  return false;
}

function compareDates(a, b, oldest) {
  const da = Date.parse(a.createdAt), db = Date.parse(b.createdAt);
  if (!Number.isFinite(da)) return Number.isFinite(db) ? 1 : 0;
  if (!Number.isFinite(db)) return -1;
  return oldest ? da - db : db - da;
}

export function filterHistory(reviews, filters = HISTORY_DEFAULTS) {
  const terms = (filters.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return reviews.filter(review =>
    (filters.language === 'all' || review.language === filters.language) &&
    matchesSeverity(review, filters.severity) &&
    matchesSearch(review, terms)
  ).sort((a, b) => {
    if (filters.sort === 'highest' || filters.sort === 'lowest') {
      // Missing scores always sort last. Ties use the latest review first.
      const validA = Number.isFinite(a.score), validB = Number.isFinite(b.score);
      if (validA !== validB) return validA ? -1 : 1;
      if (validA && a.score !== b.score) return filters.sort === 'highest' ? b.score - a.score : a.score - b.score;
    }
    return compareDates(a, b, filters.sort === 'oldest');
  });
}

export function reviewDateLabel(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : 'Unknown date';
}
