import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { createReview, createGuestReview, getGuestAllowance } from '../services/reviewService';
import { useAuth } from '../context/AuthContext';
import { LANGUAGE_LABELS, reviewInputError } from '../utils/languageMismatch';

import CodeEditor from '../components/CodeEditor';
import ReviewResult from '../components/ReviewResult';

import './ReviewPage.css';

function ReviewPage() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <div className="auth-loading">Checking your session...</div>;
  // Switching between guest and account always resets this editor/result.
  return <ReviewWorkspace key={user?.id || 'guest'} guest={!user} />;
}

function ReviewWorkspace({ guest }) {
  const location = useLocation();
  const githubFile = location.state?.githubFile || '';
  const [language, setLanguage] = useState(location.state?.language || 'javascript');
  const [sourceCode, setSourceCode] = useState(location.state?.sourceCode || '');
  const [status, setStatus] = useState('idle'); // idle | loading | error
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [issueTarget, setIssueTarget] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [allowanceError, setAllowanceError] = useState(false);
  const [refreshingAllowance, setRefreshingAllowance] = useState(guest);

  async function refreshAllowance() {
    setRefreshingAllowance(true);
    setAllowanceError(false);
    try {
      const { data } = await getGuestAllowance();
      setAllowance(data);
    } catch {
      setAllowance(null);
      setAllowanceError(true);
    } finally {
      setRefreshingAllowance(false);
    }
  }

  useEffect(() => {
    if (!guest) return;
    let active = true;
    getGuestAllowance()
      .then(({ data }) => { if (active) setAllowance(data); })
      .catch(() => { if (active) setAllowanceError(true); })
      .finally(() => { if (active) setRefreshingAllowance(false); });
    return () => { active = false; };
  }, [guest]);
  const hasInput = Boolean(sourceCode.trim());
  const problem = hasInput && reviewInputError(sourceCode, language);
  const suggestion = problem?.suggestion;
  const guestTooLarge = guest && allowance && (sourceCode.length > allowance.maxCharacters ||
    sourceCode.split(/\r\n?|\n/).length > allowance.maxLines);
  const canReview = hasInput && !problem && !guestTooLarge && status !== 'loading' && !review &&
    (!guest || (allowance?.available && !refreshingAllowance));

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
      const res = await (guest ? createGuestReview : createReview)({
        language,
        sourceCode,
      });

      setReview(res.data);
      setStatus('idle');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    } finally {
      if (guest) await refreshAllowance();
    }
  }

  return (
    <div className="review-page">
      <h1>Review your code</h1>

      <p className="page-subtitle">
        Choose the language, paste a snippet, and get a structured review.
      </p>
      {guest && (
        <section className="guest-notice" aria-label="Guest review allowance">
          <div className="guest-info">
            <div className="guest-status-line">
              <strong className="guest-mode">Guest mode</strong>
              <span className="guest-meta" role="status">
                {refreshingAllowance ? 'Checking allowance…' :
                  allowanceError ? 'Unable to check remaining reviews.' :
                  !allowance?.available ? (allowance?.reason === 'network'
                    ? 'Daily free reviews used · resets at 00:00 UTC'
                    : 'Guest reviews temporarily unavailable') :
                  `${allowance.remaining} of ${allowance.limit} free reviews remaining today`}
              </span>
            </div>
            <p className="guest-meta">Up to 6,000 characters and 180 lines. Reviews aren’t saved; code goes to the AI provider. Avoid secrets.</p>
          </div>
          <div className="guest-actions">
            {allowanceError || (!refreshingAllowance && allowance && !allowance.available) ?
              <button className="guest-refresh" type="button" onClick={refreshAllowance}>Check allowance</button> : null}
            <Link className="guest-login" to="/register">Create account for more reviews</Link>
          </div>
        </section>
      )}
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

        <div className="review-engine-note">
          {['javascript', 'typescript'].includes(language)
            ? 'Hybrid analysis · ESLint + AI'
            : language === 'python'
              ? 'Hybrid analysis · Python syntax rules + AI'
              : 'AI analysis · Static rules currently available for JavaScript, TypeScript and Python'}
        </div>
        <CodeEditor
          value={sourceCode}
          language={language}
          onChange={code => updateDraft(language, code)}
          readOnly={status === 'loading'}
          warning={Boolean(problem)}
          issues={review?.issues}
          issueTarget={issueTarget}
        />

        {guestTooLarge && (
          <div className="language-warning" role="status">
            Guest reviews support up to 6,000 characters and 180 lines. <Link to="/login">Sign in</Link> to review a larger file.
          </div>
        )}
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
              : guest ? 'Review as Guest' : 'Review Code'}
        </button>
      </form>

      {/* Error message */}
      {status === 'error' && (
        <p className="error-message" role="alert">
          Review failed: {error}
        </p>
      )}

      {/* Review result */}
      {review && <>
        {guest && <p className="guest-result-note">This review is temporary. <Link to="/register">Create an account</Link> to save future reviews, access History and unlock on-demand suggested code.</p>}
        <ReviewResult review={review} onJump={setIssueTarget} />
      </>}
    </div>
  );
}

export default ReviewPage;
