import { useState } from 'react';
import { useLocation } from 'react-router-dom';

import { createReview } from '../services/reviewService';
import { LANGUAGE_LABELS, suggestLanguage } from '../utils/languageMismatch';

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
  const [confirmed, setConfirmed] = useState(false);

  const suggestion = confirmed ? null : suggestLanguage(sourceCode, language);
  const canReview = sourceCode.trim() && !suggestion && status !== 'loading' && !review;

  function updateDraft(nextLanguage, nextCode) {
    setLanguage(nextLanguage);
    setSourceCode(nextCode);
    setConfirmed(false);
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

        {/* Code */}
        <label className="field">
          <span className="field-label">Code</span>

          <textarea
            value={sourceCode}
            onChange={(e) => updateDraft(language, e.target.value)}
            readOnly={status === 'loading'}
            aria-describedby={suggestion ? 'language-warning' : undefined}
            placeholder="Paste your code here..."
            className="code-editor"
            spellCheck="false"
            rows={16}
          />
        </label>

        {suggestion && (
          <div className="language-warning">
            <span id="language-warning" role="alert">
              This looks like <strong>{LANGUAGE_LABELS[suggestion]}</strong>, but{' '}
              <strong>{LANGUAGE_LABELS[language]}</strong> is selected.
            </span>
            <div className="language-actions">
              <button
                type="button"
                className="review-button"
                onClick={() => updateDraft(suggestion, sourceCode)}
              >
                Switch to {LANGUAGE_LABELS[suggestion]}
              </button>
              <button type="button" className="keep-language" onClick={() => setConfirmed(true)}>
                Keep {LANGUAGE_LABELS[language]}
              </button>
            </div>
          </div>
        )}

        <button
          type="submit"
          className={`review-button ${review ? 'reviewed' : ''}`}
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
      {review && <ReviewResult review={review} />}
    </div>
  );
}

export default ReviewPage;
