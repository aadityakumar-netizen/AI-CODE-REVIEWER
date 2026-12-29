import React from 'react';
import { Link } from 'react-router-dom';
import { generateSuggestedCode } from '../services/reviewService';
import { hasIssueLine } from '../utils/issueLines';
import { reviewInputError } from '../utils/languageMismatch';
import { getReviewSources, filterReviewIssues } from '../utils/reviewSources';
import CodeEditor from './CodeEditor';
import CodeComparison from './CodeComparison';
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

function SuggestedCode({ review, suggestion, setSuggestion }) {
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
              <CodeComparison review={review} improvedCode={improvedCode} copyCode={copyCode} copyStatus={copyStatus} />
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
                <> <a className="complexity-link" href="#complexity">View complexity comparison</a></>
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

function ReviewIssues({ review, onJump }) {
  // History has no draft editor. Mount a read-only copy only when requested.
  const [savedTarget, setSavedTarget] = React.useState(null);
  const [sourceFilter, setSourceFilter] = React.useState('all');
  const { staticCount, aiCount, hybrid } = getReviewSources(review);
  const visibleIssues = filterReviewIssues(review.issues, sourceFilter);
  const show = onJump ?? setSavedTarget;
  const lineCount = review.sourceCode?.split(/\r\n?|\n/).length ?? 0;

  function jump(issue, card) {
    show({
      issue,
      back() {
        show(null);
        requestAnimationFrame(() => {
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'center' });
        });
      },
    });
  }

  return (
    <div className="issues">
      <div className="findings-heading">
        <h2>Issues</h2>
        {hybrid && <div className="findings-filters" role="group" aria-label="Filter findings">
          {[['all', 'All', review.issues.length], ['static', 'Static', staticCount], ['ai', 'AI', aiCount]].map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={sourceFilter === key} onClick={() => setSourceFilter(key)}>
              {label} <span>{count}</span>
            </button>
          ))}
        </div>}
      </div>
      {savedTarget && (
        <CodeEditor
          value={review.sourceCode}
          language={review.language}
          readOnly
          issues={review.issues}
          issueTarget={savedTarget}
        />
      )}
      {visibleIssues.length === 0 && <p className="suggestion-note">No findings from this source.</p>}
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

function ReviewResult({ review, onJump }) {
  // Keep a newly generated suggestion and its estimates tied to one review.
  return <ReviewContent key={review._id} review={review} onJump={onJump} />;
}

function ReviewContent({ review, onJump }) {
  const [suggestion, setSuggestion] = React.useState(null);
  return (
    <div className="review-result">

      <AnalysisOverview review={review} />

      {/* Overall Score */}
      <div className="score-overview">
        <div className={`score-circle ${getScoreLevel(review.score)}`}>
          <span className="score">{review.score}</span>
          <span className="score-label">/ 100</span>
        </div>

        <div className="score-overview-text">
          <h2>Overall Score</h2>
          <p>
            Your code received a score of <strong>{review.score}/100</strong>.
          </p>
        </div>
      </div>

      {/* Score Breakdown */}
      {review.scoreBreakdown && (
        <div className="score-breakdown">
          <h2>Score Breakdown</h2>

          <div className="score-breakdown-list">
            {SCORE_ITEMS.map(({ key, label, weight }) => {
              const value = Number(review.scoreBreakdown[key]);

              if (!Number.isFinite(value)) {
                return null;
              }

              return (
                <div className="score-item" key={key}>
                  <div className="score-item-header">
                    <span className="score-item-label">
                      {label}
                    </span>

                    <span className="score-item-value">
                      {value}/100
                    </span>
                  </div>

                  <div className="score-bar">
                    <div
                      className={`score-bar-fill ${getScoreLevel(value)}`}
                      style={{ width: `${value}%` }}
                    />
                  </div>

                  <span className="score-weight">
                    Weight: {weight}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="result-summary"><div><span>AI Summary</span><p>{review.summary}</p></div><div className="issue-count">{review.issues?.length || 0}<small>issues</small></div></div>

      <ComplexityAnalysis review={review} suggestion={suggestion || review} />

      {/* Issues */}
      {review.issues?.length > 0 && (
        <ReviewIssues key={`issues-${review._id}`} review={review} onJump={onJump} />
      )}

      {/* Strengths */}
      {review.strengths?.length > 0 && (
        <div className="strengths">
          <h2>Strengths</h2>

          <ul>
            {review.strengths.map((strength, i) => (
              <li key={i}>{strength}</li>
            ))}
          </ul>
        </div>
      )}

      <SuggestedCode review={review} suggestion={suggestion} setSuggestion={setSuggestion} />
    </div>
  );
}

export default ReviewResult;
