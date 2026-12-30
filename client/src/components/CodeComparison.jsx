import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { changeStats } from '../utils/changeStats';
import { createChangePlan, selectedDraft, changeLabel } from '../utils/selectedChanges';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import './CodeComparison.css';

function ComparisonView({ sourceCode, improvedCode, language, onUseDraft, replacesDraft, guest }) {
  const host = useRef(null);
  const editor = useRef(null);
  const cancelRef = useRef(null);
  const previewRef = useRef(null);
  const useRefButton = useRef(null);
  const copyTimer = useRef(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [inline, setInline] = useState(false);
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  const [plan, setPlan] = useState(null);
  const [selected, setSelected] = useState([]);
  const [view, setView] = useState('diff');
  const [focusedBlock, setFocusedBlock] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [copyFailed, setCopyFailed] = useState(false);
  const split = !narrow && !inline;
  const code = selectedDraft(plan, selected);
  const selectable = Boolean(plan?.blocks.length);
  const canUse = selectable && selected.length > 0 && Boolean(code?.trim()) && code !== sourceCode;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const resize = () => setNarrow(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    editor.current?.updateOptions({ renderSideBySide: split });
  }, [split]);

  useEffect(() => {
    if (view !== 'diff') return;
    const frame = requestAnimationFrame(() => {
      const diff = editor.current;
      if (!diff) return;
      diff.layout();
      if (focusedBlock) {
        const original = diff.getOriginalEditor();
        const modified = diff.getModifiedEditor();
        original.revealLineInCenter(Math.min(original.getModel().getLineCount(), focusedBlock.originalStart + 1));
        modified.revealLineInCenter(Math.min(modified.getModel().getLineCount(), focusedBlock.modifiedStart + 1));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [view, focusedBlock]);

  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
  }, [confirming]);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const createEditor = useEffectEvent((api, lineCount) => api.editor.createDiffEditor(host.current, {
    theme: 'review-dark',
    originalAriaLabel: 'Original code',
    modifiedAriaLabel: 'Suggested code',
    readOnly: true,
    originalEditable: false,
    domReadOnly: true,
    renderMarginRevertIcon: false,
    renderGutterMenu: false,
    renderSideBySide: split,
    useInlineViewWhenSpaceIsLimited: false,
    enableSplitViewResizing: false,
    automaticLayout: true,
    ignoreTrimWhitespace: false,
    diffAlgorithm: 'advanced',
    maxComputationTime: 5000,
    diffWordWrap: 'on',
    minimap: { enabled: false },
    stickyScroll: { enabled: false },
    scrollBeyondLastLine: false,
    renderLineHighlight: 'none',
    fontFamily: '"IBM Plex Mono", Consolas, monospace',
    fontSize: 13,
    lineHeight: 21,
    lineNumbersMinChars: Math.max(3, String(lineCount).length + 1),
    lineDecorationsWidth: 18,
    renderOverviewRuler: false,
    padding: { top: 12, bottom: 12 },
  }));

  useEffect(() => {
    let active = true;
    let original, modified, subscription;
    import('./monacoSetup').then(api => {
      if (!active) return;
      const id = api.editorLanguage(language);
      original = api.editor.createModel(sourceCode, id);
      modified = api.editor.createModel(improvedCode, id);
      const diff = createEditor(api, Math.max(original.getLineCount(), modified.getLineCount()));
      editor.current = diff;
      let first = true;
      subscription = diff.onDidUpdateDiff(() => {
        const changes = diff.getLineChanges();
        if (!active || !changes || !first) return;
        first = false;
        setStats(changeStats(changes));
        const validated = createChangePlan(sourceCode, improvedCode, changes);
        setPlan(validated);
        setSelected(validated?.blocks.map(block => block.id) || []);
        if (changes.length) diff.revealFirstDiff();
      });
      diff.setModel({ original, modified });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      subscription?.dispose();
      editor.current?.dispose();
      editor.current = null;
      original?.dispose();
      modified?.dispose();
    };
  }, [sourceCode, improvedCode, language]);

  function choose(ids) {
    setSelected(ids);
    setCopyMessage('');
    clearTimeout(copyTimer.current);
    setConfirming(false);
  }

  function toggle(block, checked) {
    choose(checked ? [...selected, block.id] : selected.filter(id => id !== block.id));
  }

  function inspect(block) {
    setFocusedBlock({ ...block });
    setView('diff');
  }

  async function copySelected() {
    if (!canUse) return;
    clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(code);
      setCopyFailed(false);
      setCopyMessage('Selected code copied.');
      copyTimer.current = setTimeout(() => setCopyMessage(''), 3000);
    } catch {
      setCopyFailed(true);
      setCopyMessage('Clipboard unavailable. Select and copy the code in the preview.');
      setView('preview');
      requestAnimationFrame(() => previewRef.current?.focus());
    }
  }

  if (failed) {
    return (
      <div className="comparison-fallback">
        <p role="status">Highlighting is unavailable. Both versions are shown below. You can still copy the full suggestion.</p>
        <h3>Original</h3><pre><code>{sourceCode}</code></pre>
        <h3>Suggested</h3><pre><code>{improvedCode}</code></pre>
      </div>
    );
  }

  return (
    <>
      <div className="comparison-toolbar">
        <div className="comparison-modes comparison-views" role="group" aria-label="Comparison view">
          <button type="button" aria-pressed={view === 'diff'} onClick={() => setView('diff')}>Full diff</button>
          <button type="button" aria-pressed={view === 'preview'} disabled={!selectable} onClick={() => setView('preview')}>Selected preview</button>
        </div>
        {view === 'diff' && !narrow && (
          <div className="comparison-modes" role="group" aria-label="Comparison layout">
            <button type="button" aria-pressed={split} onClick={() => setInline(false)}>Side by side</button>
            <button type="button" aria-pressed={!split} onClick={() => setInline(true)}>Inline</button>
          </div>
        )}
        <span className="comparison-count" role="status">
          {!stats ? 'Comparing…' : !stats.blocks ? 'No line changes' :
            `${stats.blocks} ${stats.blocks === 1 ? 'change block' : 'change blocks'}`}
        </span>
        {view === 'diff' && <div className="comparison-navigation">
          {['previous', 'next'].map(direction => {
            const label = direction === 'previous' ? 'Previous change' : 'Next change';
            return (
              <button type="button" key={direction} aria-label={label} title={label}
                disabled={!stats?.blocks} onClick={() => editor.current?.goToDiff(direction)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={direction === 'previous' ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
                </svg>
              </button>
            );
          })}
        </div>}
      </div>
      <div className={`comparison-workspace${selectable ? ' with-change-list' : ''}`}>
        {selectable && <aside className="comparison-changes" aria-label="Choose change blocks">
          <div className="change-list-heading">
            <strong>Select changes</strong>
            <span role="status">{selected.length} of {plan.blocks.length} selected</span>
          </div>
          <div className="change-list-actions">
            <button type="button" disabled={confirming || selected.length === plan.blocks.length} onClick={() => choose(plan.blocks.map(block => block.id))}>Select all</button>
            <button type="button" disabled={confirming || selected.length === 0} onClick={() => choose([])}>Deselect all</button>
          </div>
          <div className="change-list">
            {plan.blocks.map(block => (
              <div key={block.id} className={`change-row${selected.includes(block.id) ? ' included' : ''}`}>
                <label>
                  <input type="checkbox" checked={selected.includes(block.id)} disabled={confirming}
                    onChange={event => toggle(block, event.target.checked)} />
                  <span><strong>{changeLabel(block)}</strong>
                    <small><span className="change-removed">−{block.removed}</span> <span className="change-added">+{block.added}</span></small>
                  </span>
                </label>
                <button type="button" className="inspect-change" aria-label={`Inspect change ${block.id + 1}: ${changeLabel(block)}`} title="Inspect in diff"
                  onClick={() => inspect(block)}>View</button>
              </div>
            ))}
          </div>
        </aside>}
        <div className="comparison-code-area">
          <div className="comparison-diff-pane" hidden={view !== 'diff'}>
            <div className={split ? 'comparison-labels split' : 'comparison-labels'}>
              <span>Original <strong className="removed">−{stats?.removed ?? '–'}</strong></span>
              <span>AI suggestion <strong className="added">+{stats?.added ?? '–'}</strong></span>
            </div>
            <div ref={host} className="comparison-editor monaco-component" />
          </div>
          {view === 'preview' && <div className="comparison-preview-pane">
            <div className="comparison-preview-heading"><strong>Selected code</strong><span>{selected.length === 0 ? 'Original, unchanged' : selected.length === plan.blocks.length ? 'Full AI suggestion' : 'Partial suggestion'}</span></div>
            <pre ref={previewRef} tabIndex={0} aria-label="Selected code preview"><code>{code}</code></pre>
          </div>}
        </div>
      </div>
      <div className="comparison-footer">
        {selectable ? <>
          {confirming ? <div className="comparison-confirm" role="group" aria-label="Confirm use of selected code">
            <div><strong>{replacesDraft ? 'Replace the editor draft?' : 'Open selected code in the editor?'}</strong>
              <p>{replacesDraft ? (guest ? 'The current review will close. You can restore the original draft until editing or reviewing again.' : 'The current review will close. Your saved review stays unchanged, and you can restore the original draft until editing or reviewing again.') : 'This opens a new draft. Your saved review remains unchanged.'} No review is submitted automatically.</p></div>
            <button type="button" ref={cancelRef} onClick={() => { setConfirming(false); requestAnimationFrame(() => useRefButton.current?.focus()); }}>Cancel</button>
            <button type="button" className="fix-primary" onClick={() => onUseDraft(code)}>{replacesDraft ? 'Replace draft' : 'Open draft'}</button>
          </div> : <>
            <div className="comparison-footer-info">
              <p>{selected.length === 0 ? 'Select a change block to build a draft.' : !canUse ? 'Selected changes leave no usable code.' : 'Change blocks may depend on each other. Inspect the selected preview and run your tests.'}</p>
              {copyMessage && <span className={copyFailed ? 'fix-copy-error' : 'fix-copy-success'} role="status">{copyMessage}</span>}
            </div>
            <div className="comparison-footer-actions">
              <button type="button" disabled={!canUse} onClick={copySelected}>Copy selected code</button>
              <button type="button" className="fix-primary" ref={useRefButton} disabled={!canUse}
                onClick={() => { setView('preview'); setConfirming(true); }}>Use selected in editor</button>
            </div>
          </>}
        </> : <p role="status">{!stats ? 'Preparing the change list…' : stats.blocks ? 'Selective changes are unavailable for this comparison. You can still copy the complete suggestion.' : 'There are no selectable line changes. The full suggestion is still available to copy.'}</p>}
      </div>
    </>
  );
}

export default function CodeComparison({ review, improvedCode, copyCode, copyStatus, onUseDraft, replacesDraft }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="compare-trigger" aria-haspopup="dialog" ref={trigger}
        onClick={() => { dialog.current.showModal(); setOpen(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M12 4v16M6 12h3m6 0h3m-1.5-1.5v3" />
        </svg>
        Compare &amp; select changes
      </button>
      <dialog ref={dialog} className="code-comparison" aria-label="Compare changes"
        onClose={() => { setOpen(false); trigger.current?.focus({preventScroll:true}); }}>
        <div className="comparison-header">
          <h2>Compare changes</h2>
          <span>{LANGUAGE_LABELS[review.language] || review.language}</span>
          <button type="button" onClick={copyCode} title="Copy the full AI suggestion">{copyStatus === 'Copy code' ? 'Copy full code' : copyStatus}</button>
          <button type="button" aria-label="Close comparison" title="Close (Esc)"
            onClick={() => dialog.current.close()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        {open && <ComparisonView sourceCode={review.sourceCode} improvedCode={improvedCode} language={review.language}
          onUseDraft={code => { dialog.current.close(); onUseDraft(code); }} replacesDraft={replacesDraft} guest={review.guest} />}
      </dialog>
    </>
  );
}
