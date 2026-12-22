import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { createReview } from '../services/reviewService';
import { LANGUAGE_LABELS, reviewInputError } from '../utils/languageMismatch';

import CodeEditor from '../components/CodeEditor';
import ReviewResult from '../components/ReviewResult';

import './ReviewPage.css';

function ReviewPage() {
  const location = useLocation();
  const githubFile = location.state?.githubFile || '';
  const [language, setLanguage] = useState(location.state?.language || 'javascript');
  const [sourceCode, setSourceCode] = useState(location.state?.sourceCode || '');
  const [status, setStatus] = useState('idle'); // idle | loading | error
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [issueTarget, setIssueTarget] = useState(null);
  const hasInput = Boolean(sourceCode.trim());
  const problem = hasInput && reviewInputError(sourceCode, language);
  const suggestion = problem?.suggestion;
  const canReview = hasInput && !problem && status !== 'loading' && !review;

  function updateDraft(nextLanguage, nextCode) {
    setLanguage(nextLanguage);
    setSourceCode(nextCode);
    setIssueTarget(null);
    setReview(null);
    setStatus('idle');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canReview) return;

    setStatus('loading');
    setError('');
    setReview(null);

    try {
      const res = await createReview({
        language,
        sourceCode,
      });

      setReview(res.data);
      setStatus('idle');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }

  return (
    <div className="review-page">
      <h1>Review your code</h1>

      <p className="page-subtitle">
        Choose the language, paste a snippet, and get a structured review.
      </p>
      {githubFile && <div className="github-context">GitHub file: <strong>{githubFile}</strong></div>}

      <form onSubmit={handleSubmit} className="review-form">
        {/* Language */}
        <label className="field">
          <span className="field-label">Language</span>

          <select
            value={language}
            onChange={(e) => updateDraft(e.target.value, sourceCode)}
            disabled={status === 'loading'}
            className="language-select"
          >
            {Object.entries(LANGUAGE_LABELS).map(([lang, label]) => (
              <option key={lang} value={lang}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <CodeEditor
          value={sourceCode}
          language={language}
          onChange={code => updateDraft(language, code)}
          readOnly={status === 'loading'}
          warning={Boolean(problem)}
          issues={review?.issues}
          issueTarget={issueTarget}
        />

        {problem && (
          <div className="language-warning">
            <span id="language-warning" role="status">{problem.message}</span>
            {suggestion && (
              <button
                type="button"
                className="review-button"
                onClick={() => updateDraft(suggestion, sourceCode)}
              >
                Switch to {LANGUAGE_LABELS[suggestion]}
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          className={`review-button ${review ? 'reviewed' : ''}`}
          aria-describedby={problem ? 'language-warning' : undefined}
          disabled={!canReview}
        >
          {status === 'loading'
            ? 'Reviewing...'
            : review
              ? '✓ Reviewed'
              : 'Review Code'}
        </button>
      </form>

      {/* Error message */}
      {status === 'error' && (
        <p className="error-message" role="alert">
          Review failed: {error}
        </p>
      )}

      {/* Review result */}
      {review && <ReviewResult review={review} onJump={setIssueTarget} />}
    </div>
  );
}

export default ReviewPage;
