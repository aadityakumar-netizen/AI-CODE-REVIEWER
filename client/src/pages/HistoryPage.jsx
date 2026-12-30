import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getReviews, getReviewById, deleteReview } from '../services/reviewService';
import ReviewResult from '../components/ReviewResult';
import LoadingState from '../components/LoadingState';
import { languageLabel, scoreLabel } from '../utils/analyticsFormatting';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import { HISTORY_DEFAULTS, HISTORY_PAGE_SIZE, filterHistory, findingCounts, reviewDateLabel } from '../utils/historyFilters';
import './HistoryPage.css';

function HistoryFilters({ filters, onChange, onReset }) {
  const changed = Object.keys(HISTORY_DEFAULTS).some(key => filters[key] !== HISTORY_DEFAULTS[key]);
  return <section className="history-filters" aria-label="Review history filters">
    <label className="history-search">
      <span>Search reviews</span>
      <input type="search" value={filters.query} onChange={e => onChange('query', e.target.value)}
        placeholder="Language, summary or issue…" />
    </label>
    <label>Language
      <select aria-label="Language" value={filters.language} onChange={e => onChange('language', e.target.value)}>
        <option value="all">All languages</option>
        {Object.entries(LANGUAGE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <label>Findings
      <select aria-label="Findings" value={filters.severity} onChange={e => onChange('severity', e.target.value)}>
        <option value="all">All reviews</option>
        <option value="priority">High or critical</option>
        <option value="findings">With findings</option>
        <option value="clean">No findings</option>
      </select>
    </label>
    <label>Sort by
      <select aria-label="Sort by" value={filters.sort} onChange={e => onChange('sort', e.target.value)}>
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="highest">Highest score</option>
        <option value="lowest">Lowest score</option>
      </select>
    </label>
    <button type="button" className="history-secondary" onClick={onReset} disabled={!changed}>Reset</button>
  </section>;
}

function ReviewListItem({ review, selected, onOpen }) {
  const counts = findingCounts(review);
  return <button type="button" className={`review-list-item${selected ? ' selected' : ''}`}
    aria-pressed={selected} onClick={() => onOpen(review._id)}>
    <span className="review-meta"><strong>{languageLabel(review.language)}</strong><span className="history-score">{scoreLabel(review.score)}</span></span>
    <span className="review-date">{reviewDateLabel(review.createdAt)}</span>
    <span className="review-preview">{review.summary || 'Saved code review'}</span>
    <span className="review-list-footer">
      <span>{counts.total} {counts.total === 1 ? 'finding' : 'findings'}</span>
      {counts.high > 0 && <span className="history-priority">{counts.high} high priority</span>}
      <span className="review-open-label">Open ›</span>
    </span>
  </button>;
}

function SavedReview({ review, onDelete, onBack }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const deleteLock = useRef(false);
  const cancelRef = useRef(null);
  const deleteRef = useRef(null);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  async function remove() {
    if (deleteLock.current) return;
    deleteLock.current = true;
    setDeleting(true);
    setError('');
    try {
      await deleteReview(review._id);
      onDelete(review._id);
    } catch (err) {
      setError(err.message || 'Could not delete this review.');
      setDeleting(false);
      deleteLock.current = false;
    }
  }

  function cancel() {
    setConfirming(false);
    setError('');
    // Restore focus after the confirmation disappears.
    requestAnimationFrame(() => deleteRef.current?.focus());
  }

  return <>
    <div className="history-detail-header">
      <div>
        <h2>{languageLabel(review.language)} review</h2>
        <span>{reviewDateLabel(review.createdAt)}</span>
      </div>
      <div className="history-detail-actions"><Link className="history-secondary" to={'/history/compare?after=' + encodeURIComponent(review._id)}>Compare with earlier review</Link><button type="button" className="history-secondary history-danger" ref={deleteRef}
        disabled={confirming || deleting} onClick={() => setConfirming(true)}>Delete review</button></div>
    </div>
    {confirming && <div className="history-confirm" role="group" aria-label="Confirm permanent deletion">
      <div><strong>Delete this saved review?</strong><p>This permanently removes its report and its contribution to your analytics.</p></div>
      <button type="button" className="history-secondary" ref={cancelRef} disabled={deleting} onClick={cancel}>Cancel</button>
      <button type="button" className="history-confirm-delete" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : 'Delete permanently'}</button>
      {error && <p className="history-error-text" role="alert">{error}</p>}
    </div>}
    <ReviewResult review={review} />
    <button type="button" className="history-secondary history-return" onClick={onBack}>Back to history</button>
  </>;
}

function HistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('review') || '';
  const [reviews, setReviews] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState(HISTORY_DEFAULTS);
  const [limit, setLimit] = useState(HISTORY_PAGE_SIZE);
  const [detail, setDetail] = useState(null);
  const [detailRevision, setDetailRevision] = useState(0);
  const listRef = useRef(null);
  const detailRef = useRef(null);
  const requestedSelection = useRef(null);
  const selectedIdRef = useRef(selectedId);
  const mounted = useRef(true);
  const deletedIds = useRef(new Set());

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    getReviews(controller.signal).then(response => {
      if (active) { setReviews(Array.isArray(response.data) ? response.data.filter(review => !deletedIds.current.has(review._id)) : []); setStatus('ready'); }
    }).catch(err => {
      if (active) { setError(err.message); setStatus('error'); }
    });
    return () => { active = false; controller.abort(); };
  }, [revision]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const controller = new AbortController();
    getReviewById(selectedId, controller.signal).then(response => {
      if (active) setDetail({ id: selectedId, revision: detailRevision, review: response.data, error: '' });
    }).catch(err => {
      if (active) setDetail({ id: selectedId, revision: detailRevision, review: null, error: err.message });
    });
    return () => { active = false; controller.abort(); };
  }, [selectedId, detailRevision]);

  useEffect(() => {
    if (!window.matchMedia('(max-width: 900px)').matches) {
      // Choosing a different review after reading a long report should show
      // its heading, not leave the user halfway down the old report.
      if (selectedId && detailRef.current?.getBoundingClientRect().top < 0) {
        detailRef.current.scrollIntoView({ block: 'start' });
      }
      return;
    }
    if (selectedId) {
      detailRef.current?.focus({ preventScroll: true });
      detailRef.current?.scrollIntoView({ block: 'start' });
    } else if (requestedSelection.current === 'back') {
      listRef.current?.focus({ preventScroll: true });
      listRef.current?.scrollIntoView({ block: 'start' });
    }
    requestedSelection.current = null;
  }, [selectedId]);

  const filtered = useMemo(() => filterHistory(reviews, filters), [reviews, filters]);
  const selectedDetail = detail?.id === selectedId && detail?.revision === detailRevision ? detail : null;
  const selectedOutsideFilters = status === 'ready' && selectedId && reviews.some(r => r._id === selectedId) && !filtered.some(r => r._id === selectedId);
  const onChangeFilter = (key, value) => { setFilters(old => ({ ...old, [key]: value })); setLimit(HISTORY_PAGE_SIZE); };
  const reset = () => { setFilters(HISTORY_DEFAULTS); setLimit(HISTORY_PAGE_SIZE); };

  const selectReview = useCallback(id => {
    if (id !== selectedId) {
      const params = new URLSearchParams();
      if (id) params.set('review', id);
      setSearchParams(params);
    }
  }, [selectedId, setSearchParams]);

  function backToList() {
    requestedSelection.current = 'back';
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  function deleted(id) {
    if (!mounted.current) return;
    deletedIds.current.add(id);
    setDetail(old => old?.id === id ? null : old);
    setReviews(old => old.filter(r => r._id !== id));
    // An inflight deletion must not close a different review opened meanwhile.
    if (selectedIdRef.current === id) {
      requestedSelection.current = 'back';
      setSearchParams(new URLSearchParams(), { replace: true });
    }
  }

  function retryList() {
    setStatus('loading');
    setError('');
    setRevision(old => old + 1);
  }

  return <div className="history-page">
    <header className="history-header">
      <div><h1>Review history</h1><p>Search and revisit your saved code reviews.</p></div>
      <div className="history-detail-actions"><Link className="history-secondary" to="/history/compare">Compare reviews</Link><Link className="history-primary" to="/review">New review</Link></div>
    </header>

    <div className={`history-layout${selectedId ? ' history-has-selection' : ''}`}>
      <section className="history-list-pane" ref={listRef} tabIndex={-1} aria-label="Saved review list">
        <HistoryFilters filters={filters} onChange={onChangeFilter} onReset={reset} />
        {status === 'loading' && <LoadingState label="Loading saved reviews…" />}
        {status === 'error' && <div className="history-state" role="alert"><p>{error || 'Could not load history.'}</p><button type="button" className="history-secondary" onClick={retryList}>Try again</button></div>}
        {status === 'ready' && <>
          <div className="history-list-heading"><h2>Saved reviews</h2><span role="status">{filtered.length} of {reviews.length}</span></div>
          {!reviews.length ? <div className="history-state">
            <h3>No reviews yet</h3><p>Complete a review while signed in to build your history.</p><Link className="history-primary" to="/review">Start a review</Link>
          </div> : !filtered.length ? <div className="history-state">
            <h3>No matching reviews</h3><p>Try different search terms or filters.</p><button type="button" className="history-secondary" onClick={reset}>Clear filters</button>
          </div> : <div className="review-list">
            {filtered.slice(0, limit).map(review => <ReviewListItem key={review._id} review={review} selected={selectedId === review._id} onOpen={selectReview} />)}
            {filtered.length > limit && <button className="history-secondary history-show-more" type="button" onClick={() => setLimit(old => old + HISTORY_PAGE_SIZE)}>Show more ({Math.min(HISTORY_PAGE_SIZE, filtered.length - limit)})</button>}
          </div>}
        </>}
      </section>
      <section className="history-detail" ref={detailRef} tabIndex={-1} aria-label="Saved review detail">
        {!selectedId ? <div className="history-state history-placeholder"><h2>Select a review</h2><p>Choose a saved review to inspect its findings, score, complexity and suggested code.</p></div> : <>
          <button type="button" className="history-secondary history-mobile-back" onClick={backToList}>‹ Back to history</button>
          {selectedOutsideFilters && <p className="history-filter-notice">This review is outside the current filters. <button type="button" onClick={reset}>Reset filters</button></p>}
          {!selectedDetail ? <LoadingState label="Loading review…" variant="report" /> : selectedDetail.error ?
            <div className="history-state" role="alert"><h2>Could not open review</h2><p>{selectedDetail.error}</p><div className="history-state-actions"><button type="button" className="history-secondary" onClick={() => setDetailRevision(old => old + 1)}>Try again</button><button type="button" className="history-secondary" onClick={backToList}>Close review</button></div></div> :
            <SavedReview key={selectedId} review={selectedDetail.review} onDelete={deleted} onBack={backToList} />}
        </>}
      </section>
    </div>
  </div>;
}
export default HistoryPage;
