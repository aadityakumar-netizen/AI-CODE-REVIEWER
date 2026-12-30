import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { createReview, createGuestReview, getGuestAllowance } from '../services/reviewService';
import { useAuth } from '../context/AuthContext';
import { LANGUAGE_LABELS, reviewInputError } from '../utils/languageMismatch';
import { SOURCE_ACCEPT, readSourceFile, sampleFor, isReviewShortcut } from '../utils/editorDraft';

import CodeEditor from '../components/CodeEditor';
import ReviewResult from '../components/ReviewResult';
import ReviewComparison from '../components/ReviewComparison';
import LoadingState from '../components/LoadingState';

import './ReviewPage.css';

function ReviewPage() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <LoadingState label="Checking your session…" />;
  // Switching between guest and account always resets this editor/result.
  return <ReviewWorkspace key={user?.id || 'guest'} guest={!user} />;
}

function ReviewWorkspace({ guest }) {
  const location = useLocation();
  const [draftFile, setDraftFile] = useState(location.state?.githubFile || '');
  const [draftRepository, setDraftRepository] = useState(location.state?.githubRepository || '');
  const [language, setLanguage] = useState(location.state?.language || 'javascript');
  const [sourceCode, setSourceCode] = useState(location.state?.sourceCode || '');
  const [status, setStatus] = useState('idle'); // idle | loading | error
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [revisionBase, setRevisionBase] = useState(null);
  const [issueTarget, setIssueTarget] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [allowanceError, setAllowanceError] = useState(false);
  const [refreshingAllowance, setRefreshingAllowance] = useState(guest);
  const resultsRef = useRef(null);
  const editorShell = useRef(null);
  const formRef = useRef(null);
  const fileInput = useRef(null);
  const expandButton = useRef(null);
  const cancelDraftButton = useRef(null);
  const draftActionOrigin = useRef(null);
  const submitLock = useRef(false);
  const importLock = useRef(false);
  const [importing, setImporting] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [pendingDraft, setPendingDraft] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [beforeSuggestion, setBeforeSuggestion] = useState(null);
  const restoreDraftButton = useRef(null);

  useEffect(() => {
    if (!expanded) return;
    // Keep the same Monaco instance while the workspace is maximized.
    // Exclude the surrounding app from keyboard and assistive navigation.
    const inert = [];
    const root = document.getElementById('root');
    for (let node = editorShell.current; node && node !== root; node = node.parentElement) {
      for (const sibling of node.parentElement?.children || []) {
        if (sibling !== node && !sibling.inert) {
          sibling.inert = true;
          inert.push(sibling);
        }
      }
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    expandButton.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      inert.forEach(node => { node.inert = false; });
    };
  }, [expanded]);

  useEffect(() => {
    if (pendingDraft) cancelDraftButton.current?.focus({ preventScroll: true });
    else if (draftActionOrigin.current) {
      const origin = draftActionOrigin.current;
      if (origin !== document.body && origin.isConnected && !origin.disabled) origin.focus({ preventScroll: true });
      else expandButton.current?.focus({ preventScroll: true });
      draftActionOrigin.current = null;
    }
  }, [pendingDraft]);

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
  useEffect(() => {
    if (!review && status !== 'error') return;
    if (!window.matchMedia('(max-width: 1079px)').matches) return;
    // Results are below the editor on narrow screens. Move to the newly
    // completed result or recoverable error, without remounting the editor.
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: 'start' });
  }, [review, status]);

  const hasInput = Boolean(sourceCode.trim());
  const problem = hasInput && reviewInputError(sourceCode, language);
  const suggestion = problem?.suggestion;
  const guestTooLarge = guest && allowance && (sourceCode.length > allowance.maxCharacters ||
    sourceCode.split(/\r\n?|\n/).length > allowance.maxLines);
  const draftBusy = status === 'loading' || importing;
  const canReview = hasInput && !problem && !guestTooLarge && !draftBusy && !pendingDraft && !review &&
    (!guest || (allowance?.available && !refreshingAllowance));

  function updateDraft(nextLanguage, nextCode, preserveComparison = false) {
    if (!preserveComparison) setRevisionBase(null);
    setBeforeSuggestion(null);
    setLanguage(nextLanguage);
    setSourceCode(nextCode);
    setIssueTarget(null);
    setDraftError('');
    setReview(null);
    setStatus('idle');
  }

  function useSuggestedDraft(code, generatedSuggestion) {
    if (!review || review.sourceCode !== sourceCode || review.language !== language ||
        draftBusy || pendingDraft || code === sourceCode || !code.trim()) return;
    // Retain an on-demand suggestion in the undo snapshot as well, so
    // restoring the previous report does not require another request.
    const previousReview = generatedSuggestion ? {
      ...review,
      improvedCode: generatedSuggestion.improvedCode,
      reviewMode: generatedSuggestion.reviewMode,
      skippedEdits: generatedSuggestion.skippedEdits,
      suggestedComplexity: generatedSuggestion.suggestedComplexity,
    } : review;
    const previous = { sourceCode, language, review: previousReview };
    updateDraft(language, code, true);
    setRevisionBase(previousReview);
    setBeforeSuggestion(previous);
    requestAnimationFrame(() => {
      editorShell.current?.scrollIntoView({ block: 'start' });
      restoreDraftButton.current?.focus({ preventScroll: true });
    });
  }

  function startRevision() {
    if (!review || draftBusy || pendingDraft) return;
    setRevisionBase(review);
    setReview(null);
    requestAnimationFrame(() => {
      editorShell.current?.scrollIntoView({ block: "start" });
      expandButton.current?.focus({ preventScroll: true });
    });
  }

  function restoreOriginalDraft() {
    if (!beforeSuggestion || draftBusy || pendingDraft) return;
    const previous = beforeSuggestion;
    updateDraft(previous.language, previous.sourceCode);
    setReview(previous.review);
    requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }));
  }

  function applyDraft(draft) {
    updateDraft(draft.language, draft.sourceCode);
    setDraftFile(draft.fileName || '');
    setDraftRepository('');
    setPendingDraft(null);
  }

  function offerDraft(draft) {
    setDraftError('');
    if (sourceCode.length) {
      draftActionOrigin.current = document.activeElement;
      setPendingDraft(draft);
    }
    else applyDraft(draft);
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    // Let the user choose the same file again, even after a rejected import.
    event.target.value = '';
    if (!file || draftBusy || pendingDraft || importLock.current || submitLock.current) return;
    importLock.current = true;
    setImporting(true);
    setDraftError('');
    try {
      const draft = await readSourceFile(file);
      offerDraft({ ...draft, kind: 'file' });
    } catch (err) {
      setDraftError(err.message);
    } finally {
      importLock.current = false;
      setImporting(false);
    }
  }

  function handleEditorShortcut(event) {
    if (isReviewShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && canReview && !submitLock.current) formRef.current?.requestSubmit();
    } else if (event.key === 'Escape' && expanded && !event.defaultPrevented) {
      event.preventDefault();
      setExpanded(false);
      expandButton.current?.focus({ preventScroll: true });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canReview || submitLock.current || importLock.current) return;

    submitLock.current = true;
    setBeforeSuggestion(null);
    setExpanded(false);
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
      submitLock.current = false;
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

      <div className="review-workspace">
        <div ref={editorShell}
          className={`workspace-editor-shell${expanded ? ' workspace-editor-expanded' : ''}`}
          role={expanded ? 'dialog' : undefined}
          aria-modal={expanded || undefined}
          aria-label={expanded ? 'Full-screen code editor' : undefined}
          onKeyDownCapture={handleEditorShortcut}
        >
          <form ref={formRef} onSubmit={handleSubmit} className="review-form" aria-label="Code review editor">
            <div className="workspace-input-header">
              <label className="field">
                <span className="field-label">Language</span>
                <select
                  value={language}
                  onChange={(e) => updateDraft(e.target.value, sourceCode)}
                  disabled={draftBusy || Boolean(pendingDraft)}
                  className="language-select"
                >
                  {Object.entries(LANGUAGE_LABELS).map(([lang, label]) => (
                    <option key={lang} value={lang}>{label}</option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className={`review-button workspace-review-action ${review ? 'reviewed' : ''}`}
                aria-describedby={problem ? 'language-warning' : undefined}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title="Review code (Ctrl+Enter or Command+Enter)"
                disabled={!canReview}
              >
                {status === 'loading' ? 'Reviewing…' : review ? '✓ Reviewed' : guest ? 'Review as Guest' : 'Review Code'}
              </button>
              <div className="review-engine-note">
                {['javascript', 'typescript'].includes(language)
                  ? 'Hybrid analysis · ESLint + AI'
                  : language === 'python'
                    ? 'Hybrid analysis · Python syntax rules + AI'
                    : 'AI analysis · Static rules currently available for JavaScript, TypeScript and Python'}
              </div>
            </div>
            <div className="workspace-draft-tools">
              <div className="draft-tool-row" aria-label="Editor tools" role="group">
                <input ref={fileInput} type="file" accept={SOURCE_ACCEPT} onChange={importFile} hidden />
                <button type="button" disabled={draftBusy || Boolean(pendingDraft)} onClick={() => fileInput.current?.click()}>
                  {importing ? 'Reading file…' : 'Upload file'}
                </button>
                <button type="button" disabled={draftBusy || Boolean(pendingDraft)} onClick={() => offerDraft({ kind: 'sample', language, sourceCode: sampleFor(language) })}>Load sample</button>
                <button type="button" disabled={draftBusy || Boolean(pendingDraft) || !sourceCode.length} onClick={() => offerDraft({ kind: 'clear', language, sourceCode: '' })}>Clear</button>
                <button type="button" className="draft-expand" ref={expandButton} aria-pressed={expanded} disabled={status === 'loading' && !expanded}
                  onClick={() => setExpanded(value => !value)} title={expanded ? 'Exit full screen (Escape)' : 'Expand the editor'}>
                  {expanded ? 'Exit full screen' : 'Full screen'}
                </button>
              </div>
              {draftFile && <div className="draft-file-name" title={draftFile}>{draftRepository ? <><span>GitHub: </span><strong>{draftRepository}</strong><span> / </span></> : 'File: '}<strong>{draftFile}</strong></div>}
              {revisionBase && !review && <div className="revision-banner"><span>Comparing with the previous review. Edit the same snippet, then review again.</span><button type="button" disabled={draftBusy} onClick={() => setRevisionBase(null)}>Cancel comparison</button></div>}
              {beforeSuggestion && <div className="draft-suggestion-notice" role="status"><span>Selected changes loaded. Review again when ready.</span><button type="button" ref={restoreDraftButton} disabled={draftBusy || Boolean(pendingDraft)} onClick={restoreOriginalDraft}>Restore original draft</button></div>}
              {draftError && <p className="draft-import-error" role="alert">{draftError}</p>}
              {pendingDraft && (
                <div className="draft-confirm" role="group" aria-label="Confirm draft replacement">
                  <p id="draft-confirm-message">{pendingDraft.kind === 'clear' ? 'Clear the current draft and review results?' :
                    pendingDraft.kind === 'file' ? `Replace the current draft with ${pendingDraft.fileName}?` :
                      `Replace the current draft with a ${LANGUAGE_LABELS[pendingDraft.language]} sample?`}</p>
                  <button type="button" ref={cancelDraftButton} aria-describedby="draft-confirm-message" onClick={() => setPendingDraft(null)}>Cancel</button>
                  <button type="button" className="draft-confirm-action" onClick={() => applyDraft(pendingDraft)}>
                    {pendingDraft.kind === 'clear' ? 'Clear code' : 'Replace code'}
                  </button>
                </div>
              )}
            </div>
            {guestTooLarge && (
              <div className="language-warning" role="status">
                Guest reviews support up to 6,000 characters and 180 lines. <Link to="/login">Sign in</Link> to review a larger file.
              </div>
            )}
            {problem && (
              <div className="language-warning">
                <span id="language-warning" role="status">{problem.message}</span>
                {suggestion && (
                  <button type="button" className="review-button" onClick={() => updateDraft(suggestion, sourceCode)} disabled={draftBusy || Boolean(pendingDraft)}>
                    Switch to {LANGUAGE_LABELS[suggestion]}
                  </button>
                )}
              </div>
            )}
            <CodeEditor
              value={sourceCode}
              language={language}
              onChange={code => updateDraft(language, code, true)}
              readOnly={draftBusy}
              warning={Boolean(problem)}
              issues={review?.issues}
              issueTarget={issueTarget}
            />
            <div className="workspace-editor-hints">
              <span><kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Enter</kbd> to review</span>
              {expanded && <span><kbd>Esc</kbd> to exit full screen</span>}
            </div>
          </form>
        </div>

        <section className="workspace-results" ref={resultsRef} tabIndex={-1} aria-label="Review results" aria-busy={status === "loading"}>
          {review ? (
            <>
              {revisionBase && <ReviewComparison before={revisionBase} after={review} />}
              <button className="revision-action" type="button" onClick={startRevision} disabled={draftBusy || Boolean(pendingDraft)}>Review revised code</button>
              <ReviewResult review={review} onJump={setIssueTarget} onUseDraft={useSuggestedDraft} />
              {guest && <p className="guest-result-note">This review is temporary. <Link to="/register">Create an account</Link> to save future reviews, access History and unlock on-demand suggested code.</p>}
            </>
          ) : (
            <div className="workspace-result-placeholder">
              <div className="workspace-result-heading">
                <h2>Review results</h2>
              </div>
              {status === 'loading' ? (
                <LoadingState label="Analyzing your code…" variant="report" />
              ) : status === 'error' ? (
                <div className="workspace-state workspace-error" role="alert">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5m0 4h.01" /></svg>
                  <h3>Review failed</h3>
                  <p>{error}</p>
                  <p>Your code is still in the editor. Use the Review button to retry.</p>
                </div>
              ) : (
                <div className="workspace-state">
                  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="5" width="30" height="38" rx="5" /><path d="M16 15h16m-16 8h12m-12 8h7" /><path d="m30 31 3 3 6-7" />
                  </svg>
                  <h3>No review yet</h3>
                  <p>{hasInput ? 'Submit your code to see actionable findings, a quality score, complexity estimates and suggested code.' : 'Paste or upload a snippet, or try a sample to see how code review works.'}</p>
                  {!sourceCode.length && <div className="workspace-start-actions">
                    <button type="button" className="review-button" onClick={() => offerDraft({ kind: 'sample', language, sourceCode: sampleFor(language) })}>Try a sample</button>
                    <Link to="/github">Import from GitHub</Link>
                  </div>}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default ReviewPage;
