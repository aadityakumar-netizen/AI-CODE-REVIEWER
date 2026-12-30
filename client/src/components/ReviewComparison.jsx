import { useId } from 'react';
import { compareReviews } from '../utils/reviewComparison';
import './ReviewComparison.css';

const displayScore = value => value === null ? 'Not recorded' : value + '/100';
function Finding({ issue, suffix }) {
  return <li><strong>{issue.title || 'Untitled finding'}</strong><span>{[issue.severity, issue.source === 'static' ? 'Static analysis' : issue.source === 'ai' ? 'AI' : '', issue.ruleId, issue.line > 0 ? 'Line ' + issue.line : '', suffix].filter(Boolean).join(' · ')}</span></li>;
}
function FindingGroup({ title, count, children }) {
  return <details className="comparison-findings">
    <summary>{title}<span>{count}</span></summary>
    {count ? <ul>{children}</ul> : <p>None reported in this group.</p>}
  </details>;
}
export default function ReviewComparison({ before, after }) {
  const title = useId();
  const result = compareReviews(before, after);
  if (!result) return <p role="alert">Choose two reviews in the same language.</p>;
  return <section className="revision-comparison" aria-labelledby={title}>
    <div className="comparison-heading"><h2 id={title}>Before &amp; after</h2><p>Compare the two review reports, not just the code.</p></div>
    <div className="comparison-scores">
      <div><span>Previous score</span><strong>{displayScore(result.beforeScore)}</strong><small>{result.beforeCount} findings</small></div>
      <div><span>Current score</span><strong>{displayScore(result.afterScore)}</strong><small>{result.afterCount} findings</small></div>
      <div><span>Score change</span><strong className={result.scoreDelta > 0 ? 'comparison-positive' : ''}>{result.scoreDelta === null ? '—' : (result.scoreDelta > 0 ? '+' : '') + result.scoreDelta}</strong><small>{result.scoreDelta === null ? 'Not comparable' : 'points'}</small></div>
    </div>
    {result.scoreDelta === null && <p className="comparison-note">Score change is unavailable because scoring methods, analysis coverage or scores are different or not recorded.</p>}
    {result.unchangedCode && <p className="comparison-note">Both reviews contain identical source code. Differences may reflect review variation rather than an actual change.</p>}
    <div className="comparison-groups">
      <FindingGroup title="No longer reported" count={result.cleared.length}>{result.cleared.map((issue,i) => <Finding key={i} issue={issue}/>)}</FindingGroup>
      <FindingGroup title="Still reported (matched)" count={result.remaining.length}>{result.remaining.map(({before,after},i) => <Finding key={i} issue={after} suffix={before.line > 0 && before.line !== after.line ? 'Previously line ' + before.line : ''}/>)}</FindingGroup>
      <FindingGroup title="Newly reported" count={result.added.length}>{result.added.map((issue,i) => <Finding key={i} issue={issue}/>)}</FindingGroup>
      {result.uncertain.length > 0 && <FindingGroup title="Uncertain matches" count={result.uncertain.length}>{result.uncertain.map((item,i) => <Finding key={i} issue={item.before || item.after} suffix={item.before ? 'Previous report' : 'Current report'}/>)}</FindingGroup>}
    </div>
    <p className="comparison-note">Matches use finding titles, sources and rules; repeated findings may be uncertain. AI wording and coverage can vary. No longer reported does not prove an issue was fixed — test the revised code.</p>
  </section>;
}
