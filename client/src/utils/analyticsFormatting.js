const languages = { javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', 'c++': 'C++', java: 'Java', go: 'Go', other: 'Other' };
const modes = { 'hybrid-findings': 'Hybrid', 'ai-heuristics': 'AI-only', legacy: 'Earlier scoring' };
const categories = { bug: 'Correctness bugs', security: 'Security', performance: 'Performance', style: 'Code quality', other: 'Other', correctness: 'Correctness', maintainability: 'Maintainability', quality: 'Code quality' };

export function languageLabel(value) { return Object.hasOwn(languages,value) ? languages[value] : 'Other'; }
export function modeLabel(value) { return Object.hasOwn(modes,value) ? modes[value] : 'Earlier scoring'; }
export function categoryLabel(value) { return Object.hasOwn(categories,value) ? categories[value] : 'Other'; }
export function scoreLabel(score) { return Number.isFinite(score) ? `${score}/100` : '—'; }
export function deltaLabel(delta) { return Number.isFinite(delta) ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)} pts` : 'Not enough data'; }
export function periodLabel(period, granularity) {
  const date = new Date(period + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en', { month:'short', ...(granularity === 'month' ? { year:'2-digit' } : { day:'numeric' }), timeZone:'UTC' }).format(date) : 'Unknown';
}
