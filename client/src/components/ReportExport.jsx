import { useEffect, useRef, useState } from 'react';
import { createReviewReport, reportCodeAvailability, reportFilename, reportMarkdown } from '../utils/reviewReport';
import { downloadReportFile, downloadReviewPdf, printReviewReport } from '../utils/downloadReviewReport';
import './ReportExport.css';

export default function ReportExport({ review, suggestion }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const job = useRef(null);
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [includeSuggested, setIncludeSuggested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const available = reportCodeAvailability(review, suggestion);

  useEffect(() => () => { job.current = null; }, []);

  function open() {
    job.current = null;
    setIncludeOriginal(false);
    setIncludeSuggested(false);
    setBusy(false);
    setStatus('');
    setError('');
    dialog.current.showModal();
  }

  function close() {
    job.current = null;
    setBusy(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function change(setter, value) {
    setter(value);
    setStatus('');
    setError('');
  }

  async function exportFile(format) {
    if (job.current) return;
    const exportedAt = new Date();
    const report = createReviewReport(review, suggestion, {includeOriginal, includeSuggested}, exportedAt);
    const filename = reportFilename(review, format, exportedAt);
    setStatus('');
    setError('');
    if (format === 'md') {
      try {
        downloadReportFile(reportMarkdown(report), 'text/markdown;charset=utf-8', filename);
        setStatus('Markdown download started.');
      } catch { setError('Could not download the report. Try again.'); }
      return;
    }
    const request = {};
    job.current = request;
    setBusy(true);
    try {
      const downloaded = await downloadReviewPdf(report, filename, () => job.current === request);
      if (downloaded && job.current === request) setStatus('PDF download started.');
    } catch (err) {
      if (job.current === request) setError(err.name === 'PdfFontCoverageError' ? err.message : 'Could not create the PDF. Try again, use Print / Save PDF, or download Markdown.');
    } finally {
      if (job.current === request) { job.current = null; setBusy(false); }
    }
  }

  function print() {
    if (job.current) return;
    setError('');
    setStatus('');
    try {
      printReviewReport(createReviewReport(review, suggestion, {includeOriginal, includeSuggested}));
      setStatus('Use your browser’s print dialog to save a PDF.');
    } catch { setError('Could not open the print dialog. Download Markdown or try PDF again.'); }
  }

  return <>
    <button type="button" className="report-export-trigger" ref={trigger} aria-haspopup="dialog" onClick={open}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></svg>
      Export report
    </button>
    <dialog ref={dialog} className="report-export-dialog" aria-label="Export review report" onClose={close} onCancel={() => { job.current = null; }}>
      <header className="report-export-header">
        <div><h2>Export review report</h2><p>Save a copy of this review for documentation or sharing.</p></div>
        <button type="button" className="report-export-close" aria-label="Close export" onClick={() => { job.current = null; dialog.current.close(); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
      </header>
      <div className="report-export-content">
        <div className="report-export-summary">
          <div><span>Overall score</span><strong>{typeof review.score === 'number' ? `${review.score}/100` : 'Not recorded'}</strong></div>
          <div><span>Reported findings</span><strong>{review.issues?.length ?? 0}</strong></div>
        </div>
        <p className="report-export-included">Includes the summary, score breakdown, all reported findings and their recommendations, analysis details, and available complexity estimates.</p>
        <fieldset className="report-export-options" disabled={busy}>
          <legend>Code attachments (optional)</legend>
          <label><input type="checkbox" checked={includeOriginal && available.original} disabled={!available.original}
            onChange={e => change(setIncludeOriginal,e.target.checked)} /><span>Include original source code<small>{available.original ? 'The full submitted snippet.' : 'Not available in this review.'}</small></span></label>
          <label><input type="checkbox" checked={includeSuggested && available.suggested} disabled={!available.suggested}
            onChange={e => change(setIncludeSuggested,e.target.checked)} /><span>Include full suggested code<small>{available.suggested ? 'The complete AI suggestion, not a manually selected draft.' : 'No suggestion has been generated.'}</small></span></label>
        </fieldset>
        <p className="report-export-privacy">Review text may contain sensitive code or project details even without attachments. Check the report before sharing. Export is local to your browser and does not run another AI review.</p>
        <div className="report-export-formats">
          <button type="button" className="report-export-pdf" onClick={() => exportFile('pdf')} disabled={busy}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3H5v18h14V9l-6-6Zm0 0v6h6M8 13h8m-8 4h6" /></svg>
            <span><strong>{busy ? 'Preparing PDF…' : 'Download PDF'}</strong><small>Formatted report</small></span>
          </button>
          <button type="button" className="report-export-markdown" onClick={() => exportFile('md')} disabled={busy}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M6 15v-5l3 3 3-3v5m5-5v5m-2-2 2 2 2-2" /></svg>
            <span><strong>Download Markdown</strong><small>Developer-friendly text</small></span>
          </button>
        </div>
        <button type="button" className="report-export-print" disabled={busy} onClick={print}>Print / Save PDF</button>
        {status && <p className="report-export-status" role="status">{status}</p>}
        {error && <p className="report-export-error" role="alert">{error}</p>}
      </div>
    </dialog>
  </>;
}
