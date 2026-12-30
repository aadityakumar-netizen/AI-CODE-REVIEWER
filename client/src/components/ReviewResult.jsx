import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { generateSuggestedCode } from '../services/reviewService';
import { hasIssueLine } from '../utils/issueLines';
import { reviewInputError } from '../utils/languageMismatch';
import { getReviewSources, filterReviewIssues } from '../utils/reviewSources';
import { REVIEW_TABS, initialReviewTab, nextReviewTab } from '../utils/reviewTabs';
import CodeEditor from './CodeEditor';
import CodeComparison from './CodeComparison';
import ReportExport from './ReportExport';
import ComplexityAnalysis from './ComplexityAnalysis';
import './ReviewResult.css';

const SEVERITY_CLASS = {
  critical: 'sev-critical',
  high: 'sev-high',
  medium: 'sev-medium',
  low: 'sev-low',
};

const SCORE_ITEMS = [
  {
    key: 'correctness',
    label: 'Correctness',
    weight: '30%',
  },
  {
    key: 'security',
    label: 'Security',
    weight: '25%',
  },
  {
    key: 'performance',
    label: 'Performance',
    weight: '15%',
  },
  {
    key: 'maintainability',
    label: 'Maintainability',
    weight: '15%',
  },
  {
    key: 'quality',
    label: 'Code Quality',
    weight: '15%',
  },
];

function getScoreLevel(score) {
  if (score >= 90) return 'excellent';
  if (score >= 80) return 'good';
  if (score >= 60) return 'acceptable';
  if (score >= 40) return 'poor';
  return 'very-poor';
}

function SuggestedCode({ review, suggestion, setSuggestion, onViewComplexity, onUseDraft }) {
  const navigate = useNavigate();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState('Copy code');
  const { improvedCode, reviewMode, skippedEdits } = suggestion || review;
  const hasCode = Boolean(improvedCode?.trim());
  const inputProblem = !hasCode && reviewInputError(review.sourceCode || '', review.language);
  const unchanged = !review.issues?.length && improvedCode === review.sourceCode;

  async function generate() {
    if (loading || hasCode || review.guest) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await generateSuggestedCode(review._id);
      if (!data?.improvedCode?.trim()) throw new Error('No code was returned. Please try again.');
      setSuggestion(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(improvedCode);
      setCopyStatus('✓ Copied!');
    } catch {
      setCopyStatus('Copy failed');
    }
    setTimeout(() => setCopyStatus('Copy code'), 2000);
  }

  return (
    <section className="improved-code" aria-label="Suggested code">
      <div className="improved-heading">
        <h2>Suggested improved code</h2>
        {hasCode && !unchanged && (
          <div className="improved-actions">
            {review.sourceCode && review.sourceCode !== improvedCode && (
              <CodeComparison review={review} improvedCode={improvedCode} copyCode={copyCode} copyStatus={copyStatus}
                replacesDraft={Boolean(onUseDraft)} onUseDraft={code => onUseDraft ? onUseDraft(code, suggestion) : navigate('/review', { state: { language: review.language, sourceCode: code } })} />
            )}
            <button type="button" onClick={copyCode}>{copyStatus}</button>
          </div>
        )}
      </div>
      {unchanged ? (
        <p className="suggestion-note">The review found no issues requiring a code change.</p>
      ) : hasCode ? (
        <>
          <p className="suggestion-note">
            {skippedEdits > 0 ? (
              <strong>Partial suggestion. Skipped {skippedEdits} {skippedEdits === 1 ? 'edit' : 'edits'} that could not be applied reliably. </strong>
            ) : reviewMode === 'edits' ? 'This copy includes targeted edits. ' : ''}
            Review the changes and run your tests before using this code.
          </p>
          {suggestion && (
            <p className="suggestion-note" role="status">
              Saved to this review in History.
              {suggestion.suggestedComplexity && (
                <> <button type="button" className="complexity-link result-text-button" onClick={onViewComplexity}>View complexity comparison</button></>
              )}
            </p>
          )}
          <pre><code>{improvedCode}</code></pre>
        </>
      ) : review.guest ? (
        <p className="suggestion-note">Improved code was not returned in this guest review. <Link to="/register">Create an account</Link> to unlock on-demand generation for future reviews.</p>
      ) : inputProblem ? (
        <p className="suggestion-note">Cannot generate a suggestion for this saved input. {inputProblem.message}</p>
      ) : (
        <div className="suggestion-request">
          <p className="suggestion-note">
            {!review.issues?.length
              ? 'The review found no issues requiring a change.'
              : reviewMode === 'edits'
              ? 'The suggested edits could not be applied to your file.'
              : 'This review was saved without a code suggestion.'}
            {' '}Generation uses one AI request and can retry once if needed.
          </p>
          <button type="button" className="review-button" disabled={loading} onClick={generate}>
            {loading ? 'Generating code…' : 'Generate Suggested Code'}
          </button>
          {error && <p className="suggestion-error" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}

function ReviewIssues({ review, onJump, savedTarget }) {
  const [sourceFilter, setSourceFilter] = React.useState('all');
  const { staticCount, aiCount, hybrid } = getReviewSources(review);
  const issues = review.issues || [];
  const visibleIssues = filterReviewIssues(issues, sourceFilter);
  const show = onJump;
  const lineCount = review.sourceCode?.split(/\r\n?|\n/).length ?? 0;

  function jump(issue, card) {
    show({
      issue,
      back() {
        show(null);
        requestAnimationFrame(() => {
          if (!card.isConnected || card.closest('[hidden]')) return;
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'nearest' });
        });
      },
    });
  }

  return (
    <div className="issues">
      <div className="findings-heading">
        <h2>Issues</h2>
        {hybrid && <div className="findings-filters" role="group" aria-label="Filter findings">
          {[['all', 'All', issues.length], ['static', 'Static', staticCount], ['ai', 'AI', aiCount]].map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={sourceFilter === key} onClick={() => { show(null); setSourceFilter(key); }}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>}
      </div>
      {issues.some(issue => issue.source === 'ai' && issue.evidenceStatus) && <p className="finding-evidence-note">Location checks match AI-quoted text to your source, not the validity of the finding. Findings without a verified location remain advisory and count toward the score.</p>}
      {savedTarget && (
        <CodeEditor
          value={review.sourceCode}
          language={review.language}
          readOnly
          issues={review.issues}
          issueTarget={savedTarget}
        />
      )}
      {visibleIssues.length === 0 && (
        <div className="findings-empty">
          <strong>{issues.length ? 'No findings from this source' : 'No findings reported'}</strong>
          <p>{issues.length ? 'Choose another filter to view the available findings.' : 'No issues were identified in this review. This is not a guarantee of correctness or security.'}</p>
        </div>
      )}
      {visibleIssues.map((issue, i) => {
        const linked = hasIssueLine(issue.line, lineCount);
        const Card = linked ? 'button' : 'div';
        return (
          <Card
            key={i}
            className={`issue ${SEVERITY_CLASS[issue.severity] || ''}`}
            type={linked ? 'button' : undefined}
            onClick={linked ? event => jump(issue, event.currentTarget) : undefined}
          >
            <span className="issue-header">
              <span className="issue-severity">{issue.severity}</span>
              <span className="issue-type">{issue.type}</span>
              {issue.source && <span className={`finding-source ${issue.source === 'static' ? 'source-static' : 'source-ai'}`}>
                {issue.source === 'static' ? 'Static' : 'AI'}
              </span>}
              {issue.ruleId && <span className="finding-rule">{issue.ruleId}</span>}
              {issue.source === 'ai' && issue.evidenceStatus === 'matched' && <span className="finding-evidence evidence-matched" title="The quoted source matches this location; the finding itself still needs review.">Location matched</span>}
              {issue.source === 'ai' && issue.evidenceStatus === 'unverified' && <span className="finding-evidence evidence-unverified" title="The AI could not provide an exact, uniquely located source fragment.">Location unverified</span>}
              {linked && (
                <span className="issue-line">
                  Go to line {issue.line}
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M3 13 13 3M4 3h9v9" />
                  </svg>
                </span>
              )}
            </span>
            <span className="issue-title">{issue.title}</span>
            <span className="issue-explanation">{issue.explanation}</span>
            <span className="issue-suggestion">{issue.suggestion}</span>
          </Card>
        );
      })}
    </div>
  );
}

function AnalysisOverview({ review }) {
  const { staticCount, aiCount, hybrid, meta } = getReviewSources(review);
  if (!meta) return null; // Existing saved reviews have no analyzer metadata.
  return (
    <section className="analysis-overview" aria-label="Review analysis sources">
      <div className="analysis-mode-row">
        <div>
          <h2>{hybrid ? 'Hybrid review' : 'AI review'}</h2>
          <p>{hybrid ? `${meta.engine || 'Static analysis'} · ${meta.status === 'partial' ? 'Partial scan' : `${meta.ruleCount} rules checked`}` : 'Static analysis not run'}</p>
        </div>
        {hybrid && <div className="analysis-counts">
          <div><strong>{staticCount}</strong><span>Static findings</span></div>
          <div><strong>{aiCount}</strong><span>AI findings</span></div>
        </div>}
      </div>
      {meta.reason && <p className="analysis-note">{meta.reason}</p>}
      {meta.truncated && <p className="analysis-note">Showing {meta.reportedFindings} of {meta.totalFindings} rule findings, prioritized by severity.</p>}
      {hybrid && <p className="analysis-note">Rule-based findings and contextual AI feedback inform the score. This is not a guarantee that the code is correct or secure.</p>}
    </section>
  );
}

function ReviewResult({ review, onJump, onUseDraft }) {
  // Keep a newly generated suggestion and its estimates tied to one review.
  return <ReviewContent key={review._id} review={review} onJump={onJump} onUseDraft={onUseDraft} />;
}

function ReviewContent({ review, onJump, onUseDraft }) {
  const [suggestion, setSuggestion] = React.useState(null);
  const [activeTab, setActiveTab] = React.useState(() => initialReviewTab(review.issues));
  const [savedTarget, setSavedTarget] = React.useState(null);
  const id = React.useId();
  const tabs = React.useRef({});
  const issues = review.issues || [];
  const highPriority = issues.filter(issue => issue.severity === 'critical' || issue.severity === 'high').length;
  const { hybrid, meta } = getReviewSources(review);
  const showIssue = onJump || setSavedTarget;

  function selectTab(next, focus = false) {
    if (next !== activeTab) {
      if (activeTab === 'issues') showIssue(null);
      setActiveTab(next);
    }
    if (focus) tabs.current[next]?.focus();
  }

  function handleTabKey(event) {
    const next = nextReviewTab(activeTab, event.key);
    if (!next) return;
    event.preventDefault();
    selectTab(next, true);
  }

  return (
    <div className="review-result">
      <div className="result-header">
        <h2>Review results</h2>
        <div className="result-header-actions">
          {meta && <span className="result-engine">
            {hybrid ? meta.status === 'partial' ? 'Partial hybrid review' : 'Hybrid review' : 'AI review'}
          </span>}
          <ReportExport review={review} suggestion={suggestion} />
        </div>
      </div>

      <div className="result-metrics">
        <div className="result-metric">
          <span className="result-metric-label">Overall score</span>
          <div className={`result-score ${getScoreLevel(review.score)}`}>
            <strong>{review.score}</strong><span>/100</span>
          </div>
        </div>
        <div className="result-metric">
          <span className="result-metric-label">Findings</span>
          <strong className="result-metric-value">{issues.length}</strong>
          <span className={highPriority ? 'result-high-priority' : 'result-metric-detail'}>
            {highPriority ? `${highPriority} high priority` : 'No high-priority findings'}
          </span>
        </div>
      </div>

      <div className="result-tabs" role="tablist" aria-label="Review result sections" onKeyDown={handleTabKey}>
        {REVIEW_TABS.map(({ id: tab, label }) => (
          <button
            key={tab}
            ref={node => { tabs.current[tab] = node; }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab}`}
            aria-selected={activeTab === tab}
            aria-controls={`${id}-panel-${tab}`}
            tabIndex={activeTab === tab ? 0 : -1}
            onClick={() => selectTab(tab)}
          >
            {label}{tab === 'issues' && <span className="tab-count">{issues.length}</span>}
          </button>
        ))}
      </div>

      <div className="result-panels">
        <div role="tabpanel" className="result-panel" id={`${id}-panel-overview`} aria-labelledby={`${id}-tab-overview`} hidden={activeTab !== 'overview'} tabIndex={0}>
          <AnalysisOverview review={review} />
          <div className="result-summary"><h2>AI summary</h2><p>{review.summary}</p></div>
          {review.scoreBreakdown && (
            <div className="score-breakdown">
              <h2>Score breakdown</h2>
              <div className="score-breakdown-list">
                {SCORE_ITEMS.map(({ key, label, weight }) => {
                  const value = Number(review.scoreBreakdown[key]);
                  if (!Number.isFinite(value)) return null;
                  return (
                    <div className="score-item" key={key}>
                      <div className="score-item-header">
                        <span className="score-item-label">{label}</span>
                        <span className="score-item-value">{value}/100</span>
                      </div>
                      <div className="score-bar">
                        <div className={`score-bar-fill ${getScoreLevel(value)}`} style={{ width: `${value}%` }} />
                      </div>
                      <span className="score-weight">Weight: {weight}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {review.strengths?.length > 0 && (
            <div className="strengths">
              <h2>Strengths</h2>
              <ul>{review.strengths.map((strength, i) => <li key={i}>{strength}</li>)}</ul>
            </div>
          )}
        </div>
        <div role="tabpanel" className="result-panel" id={`${id}-panel-issues`} aria-labelledby={`${id}-tab-issues`} hidden={activeTab !== 'issues'} tabIndex={0}>
          <ReviewIssues review={review} onJump={showIssue} savedTarget={savedTarget} />
        </div>
        <div role="tabpanel" className="result-panel" id={`${id}-panel-complexity`} aria-labelledby={`${id}-tab-complexity`} hidden={activeTab !== 'complexity'} tabIndex={0}>
          <ComplexityAnalysis review={review} suggestion={suggestion || review} />
        </div>
        <div role="tabpanel" className="result-panel" id={`${id}-panel-suggested`} aria-labelledby={`${id}-tab-suggested`} hidden={activeTab !== 'suggested'} tabIndex={0}>
          <SuggestedCode review={review} suggestion={suggestion} setSuggestion={setSuggestion} onViewComplexity={() => selectTab('complexity', true)} onUseDraft={onUseDraft} />
        </div>
      </div>
    </div>
  );
}

export default ReviewResult;
