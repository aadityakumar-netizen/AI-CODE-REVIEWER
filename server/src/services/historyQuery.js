const { LANGUAGE_LABELS } = require('../../review-input');

const HISTORY_FIELDS = 'language score summary issues.title issues.type issues.severity issues.ruleId createdAt';
const HISTORY_PROJECT = Object.fromEntries(HISTORY_FIELDS.split(' ').map(field => [field, 1]));
const SORTS = new Set(['newest', 'oldest', 'highest', 'lowest']);
const SEVERITIES = new Set(['all', 'priority', 'findings', 'clean']);
const LANGUAGES = new Set(Object.keys(LANGUAGE_LABELS));
const escapeRegex = value => value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&');

function parseHistoryParams(query) {
  const { query: search = '', language = 'all', severity = 'all', sort = 'newest',
    page = '1', limit = '12', include = '' } = query;
  if ([search, language, severity, sort, page, limit, include].some(value => typeof value !== 'string') ||
      search.length > 200 || !SORTS.has(sort) || !SEVERITIES.has(severity) ||
      (language !== 'all' && !LANGUAGES.has(language)) ||
      !/^\d+$/.test(page) || !/^\d+$/.test(limit) ||
      (include && !/^[0-9a-f]{24}$/i.test(include))) return null;
  const size = Number(limit), number = Number(page);
  if (!Number.isSafeInteger(number) || number < 1 || !Number.isInteger(size) ||
      size < 1 || size > 50 || !Number.isSafeInteger(number * size)) return null;
  return { search: search.trim(), language, severity, sort, page: number, limit: size, include };
}

function historyFilter(user, { search, language, severity }) {
  const filter = { user };
  if (language !== 'all') filter.language = language;
  if (severity === 'priority') filter['issues.severity'] = { $in: ['high', 'critical'] };
  if (severity === 'findings') filter['issues.0'] = { $exists: true };
  if (severity === 'clean') filter['issues.0'] = { $exists: false };
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length) filter.$and = [...new Set(terms)].map(term => {
    const pattern = new RegExp(escapeRegex(term), 'i');
    const alternatives = ['language', 'summary', 'issues.title', 'issues.severity', 'issues.type', 'issues.ruleId']
      .map(field => ({ [field]: pattern }));
    // As in the editor, unknown historical languages display as "Other".
    if ('other'.includes(term)) alternatives.push({ language: { $nin: [...LANGUAGES] } });
    return { $or: alternatives };
  });
  return filter;
}

function historyPipeline(filter, { sort, page, limit }) {
  const order = sort === 'oldest' ? 1 : -1;
  const pipeline = [{ $match: filter }];
  if (sort === 'highest' || sort === 'lowest') {
    // Keep documents without a numeric legacy score at the end for both sorts.
    pipeline.push({ $project: HISTORY_PROJECT }, { $addFields: { numericScore: { $isNumber: '$score' } } },
      { $sort: { numericScore: -1, score: sort === 'highest' ? -1 : 1, createdAt: -1, _id: -1 } });
  } else pipeline.push({ $sort: { createdAt: order, _id: order } });
  pipeline.push({ $skip: (page - 1) * limit }, { $limit: limit }, { $project: HISTORY_PROJECT });
  return pipeline;
}

module.exports = { HISTORY_FIELDS, parseHistoryParams, historyFilter, historyPipeline };
