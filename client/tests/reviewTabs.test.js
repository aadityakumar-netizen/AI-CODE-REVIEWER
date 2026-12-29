import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVIEW_TABS, initialReviewTab, nextReviewTab } from '../src/utils/reviewTabs.js';

test('opens findings when there are issues and overview for clean or legacy reports', () => {
  assert.equal(initialReviewTab([{ title: 'Finding' }]), 'issues');
  assert.equal(initialReviewTab([]), 'overview');
  assert.equal(initialReviewTab(undefined), 'overview');
});

test('all four result tabs can be reached with the keyboard and wrap in both directions', () => {
  assert.deepEqual(REVIEW_TABS.map(tab => tab.id), ['overview','issues','complexity','suggested']);
  assert.equal(nextReviewTab('overview','ArrowRight'),'issues');
  assert.equal(nextReviewTab('suggested','ArrowRight'),'overview');
  assert.equal(nextReviewTab('overview','ArrowLeft'),'suggested');
  assert.equal(nextReviewTab('issues','Home'),'overview');
  assert.equal(nextReviewTab('overview','End'),'suggested');
  assert.equal(nextReviewTab('issues','Tab'),null);
  assert.equal(nextReviewTab('unknown','ArrowRight'),null);
});
