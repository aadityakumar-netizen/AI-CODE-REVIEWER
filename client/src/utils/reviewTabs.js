export const REVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'issues', label: 'Issues' },
  { id: 'complexity', label: 'Complexity' },
  { id: 'suggested', label: 'Suggested code' },
];

export function initialReviewTab(issues) {
  return issues?.length ? 'issues' : 'overview';
}

export function nextReviewTab(current, key) {
  const index = REVIEW_TABS.findIndex(tab => tab.id === current);
  if (index < 0) return null;
  const count = REVIEW_TABS.length;
  switch (key) {
    case 'ArrowRight': return REVIEW_TABS[(index + 1) % count].id;
    case 'ArrowLeft': return REVIEW_TABS[(index + count - 1) % count].id;
    case 'Home': return REVIEW_TABS[0].id;
    case 'End': return REVIEW_TABS[count - 1].id;
    default: return null;
  }
}
