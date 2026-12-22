import React from 'react';
import { generateSuggestedCode } from '../services/reviewService';
import CodeComparison from './CodeComparison';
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

function SuggestedCode({ review }) {
  const [suggestion, setSuggestion] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState('Copy code');
  const { improvedCode, reviewMode, skippedEdits } = suggestion || review;
  const hasCode = Boolean(improvedCode?.trim());
  const unchanged = !review.issues?.length && improvedCode === review.sourceCode;

  async function generate() {
    if (loading || hasCode) return;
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
          {suggestion && <p className="suggestion-note" role="status">Saved to this review in History.</p>}
          <pre><code>{improvedCode}</code></pre>
        </>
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

function ReviewResult({ review }) {
  return (
    <div className="review-result">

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

      {/* Issues */}
      {review.issues?.length > 0 && (
        <div className="issues">
          <h2>Issues</h2>

          {review.issues.map((issue, i) => (
            <div
              key={i}
              className={`issue ${
                SEVERITY_CLASS[issue.severity] || ''
              }`}
            >
              <div className="issue-header">
                <span className="issue-severity">
                  {issue.severity}
                </span>

                <span className="issue-type">
                  {issue.type}
                </span>

                {issue.line != null && (
                  <span className="issue-line">
                    line {issue.line}
                  </span>
                )}
              </div>

              <p className="issue-title">
                {issue.title}
              </p>

              <p className="issue-explanation">
                {issue.explanation}
              </p>

              <p className="issue-suggestion">
                {issue.suggestion}
              </p>
            </div>
          ))}
        </div>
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

      <SuggestedCode key={review._id} review={review} />
    </div>
  );
}

export default ReviewResult;
