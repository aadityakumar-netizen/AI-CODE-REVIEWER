import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getReviews, getReviewById } from '../services/reviewService';
import { languageLabel, scoreLabel } from '../utils/analyticsFormatting';
import { reviewDateLabel } from '../utils/historyFilters';
import LoadingState from '../components/LoadingState';
import ReviewComparison from '../components/ReviewComparison';
import './HistoryPage.css';
import './ReviewComparisonPage.css';

export default function ReviewComparisonPage() {
  const [params] = useSearchParams();
  const [list, setList] = useState(null);
  const [listError, setListError] = useState('');
  const [retry, setRetry] = useState(0);
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState(params.get('after') || '');
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const controllerRef = useRef(null);
  const resultRef = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    getReviews(controller.signal).then(({data}) => {
      if (!controller.signal.aborted) setList(Array.isArray(data) ? data : []);
    }).catch(err => { if (!controller.signal.aborted) setListError(err.message || 'Could not load reviews.'); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => () => controllerRef.current?.abort(), []);
  const later = list?.find(item => item._id === after);
  const earlier = list?.find(item => item._id === before);
  const eligible = earlier && later && earlier._id !== later._id && earlier.language === later.language &&
    new Date(earlier.createdAt).getTime() <= new Date(later.createdAt).getTime();
  function reset() { setResult(null); setError(''); setConfirmed(false); }
  async function compare(event) {
    event.preventDefault();
    if (busy || controllerRef.current || !confirmed || !eligible) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true); setError(''); setResult(null);
    try {
      const [a,b] = await Promise.all([getReviewById(before,controller.signal), getReviewById(after,controller.signal)]);
      if (!controller.signal.aborted) {
        setResult({ before:a.data,after:b.data });
        requestAnimationFrame(() => resultRef.current?.focus());
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Could not open the reviews.');
    } finally {
      if (!controller.signal.aborted) { setBusy(false); controllerRef.current = null; }
    }
  }
  const option = item => languageLabel(item.language) + ' · ' + reviewDateLabel(item.createdAt) + ' · ' + scoreLabel(item.score) + (item.summary ? ' · ' + item.summary.slice(0,70) : '');
  return <div className="history-page comparison-page">
    <header className="history-header"><div><h1>Compare saved reviews</h1><p>Choose two versions of the same snippet or file to track your progress.</p></div><Link className="history-secondary" to="/history">Back to history</Link></header>
    {listError ? <div className="history-state" role="alert"><p>{listError}</p><button className="history-secondary" type="button" onClick={() => {setListError('');setRetry(n=>n+1);}}>Try again</button></div> :
      !list ? <LoadingState label="Loading saved reviews…" /> : list.length < 2 ? <div className="history-state"><h2>Two saved reviews needed</h2><p>Review a snippet and its revised version while signed in.</p><Link className="history-primary" to="/review">Start a review</Link></div> :
      <form className="comparison-selection" onSubmit={compare}>
        <label>Earlier review<select value={earlier ? before : ''} disabled={busy} onChange={e=>{setBefore(e.target.value);reset();}} required><option value="">Select previous version</option>{list.filter(item=>!later || (item._id!==later._id && item.language===later.language && new Date(item.createdAt)<=new Date(later.createdAt))).map(item=><option key={item._id} value={item._id}>{option(item)}</option>)}</select></label>
        <label>Later review<select value={later ? after : ''} disabled={busy} onChange={e=>{setAfter(e.target.value);const selected = list.find(item => item._id === e.target.value);if (!earlier || !selected || earlier._id === selected._id || earlier.language !== selected.language || new Date(earlier.createdAt) > new Date(selected.createdAt)) setBefore('');reset();}} required><option value="">Select current version</option>{list.map(item=><option key={item._id} value={item._id}>{option(item)}</option>)}</select></label>
        <label className="comparison-confirm"><input type="checkbox" checked={confirmed} disabled={busy || !eligible} onChange={e=>setConfirmed(e.target.checked)} /> These reviews describe the same file or snippet.</label>
        <button type="submit" className="history-primary" disabled={busy || !eligible || !confirmed}>{busy?'Comparing…':'Compare reviews'}</button>
      </form>}
    {busy && <LoadingState label="Opening both reports…" variant="report" />}
    {error && <p className="history-error-text" role="alert">{error}</p>}
    {result && <div tabIndex={-1} ref={resultRef}><ReviewComparison {...result}/></div>}
  </div>;
}
