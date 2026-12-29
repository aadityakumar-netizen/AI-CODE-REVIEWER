import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreLabel, deltaLabel, languageLabel, modeLabel, categoryLabel, periodLabel } from '../src/utils/analyticsFormatting.js';

test('missing score is not shown as zero but a real zero is preserved',()=>{
  assert.equal(scoreLabel(null),'—');
  assert.equal(scoreLabel(undefined),'—');
  assert.equal(scoreLabel(0),'0/100');
  assert.equal(scoreLabel(97.5),'97.5/100');
});
test('compared-score changes have explicit signs and insufficient data',()=>{
  assert.equal(deltaLabel(4.5),'+4.5 pts');
  assert.equal(deltaLabel(-3),'−3 pts');
  assert.equal(deltaLabel(0),'0 pts');
  assert.equal(deltaLabel(null),'Not enough data');
});
test('labels use known names and UTC periods',()=>{
  assert.equal(languageLabel('c++'),'C++');
  assert.equal(languageLabel('constructor'),'Other');
  assert.equal(modeLabel('hybrid-findings'),'Hybrid');
  assert.equal(modeLabel('legacy'),'Earlier scoring');
  assert.equal(categoryLabel('bug'),'Correctness bugs');
  assert.equal(periodLabel('2026-12-29','day'),'Dec 29');
  assert.match(periodLabel('2026-12-01','month'),/Dec 26/);
});
