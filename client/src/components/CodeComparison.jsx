import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { changeStats } from '../utils/changeStats';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import './CodeComparison.css';

function ComparisonView({ sourceCode, improvedCode, language }) {
  const host = useRef(null);
  const editor = useRef(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [inline, setInline] = useState(false);
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  const split = !narrow && !inline;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const resize = () => setNarrow(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    editor.current?.updateOptions({ renderSideBySide: split });
  }, [split]);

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
    let original, modified;
    import('./monacoSetup').then(api => {
      if (!active) return;
      const id = api.editorLanguage(language);
      // These models belong only to the comparison. Leave the draft alone.
      original = api.editor.createModel(sourceCode, id);
      modified = api.editor.createModel(improvedCode, id);
      const diff = createEditor(api, Math.max(original.getLineCount(), modified.getLineCount()));
      editor.current = diff;
      let first = true;
      diff.onDidUpdateDiff(() => {
        const changes = diff.getLineChanges();
        if (!active || !changes) return;
        setStats(changeStats(changes));
        if (first && changes.length) diff.revealFirstDiff();
        first = false;
      });
      diff.setModel({ original, modified });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      editor.current?.dispose();
      editor.current = null;
      original?.dispose();
      modified?.dispose();
    };
  }, [sourceCode, improvedCode, language]);

  if (failed) {
    return (
      <div className="comparison-fallback">
        <p role="status">Highlighting is unavailable. Both versions are shown below.</p>
        <h3>Original</h3><pre><code>{sourceCode}</code></pre>
        <h3>Suggested</h3><pre><code>{improvedCode}</code></pre>
      </div>
    );
  }

  return (
    <>
      <div className="comparison-toolbar">
        {!narrow && (
          <div className="comparison-modes" role="group" aria-label="Comparison layout">
            <button type="button" aria-pressed={split} onClick={() => setInline(false)}>Side by side</button>
            <button type="button" aria-pressed={!split} onClick={() => setInline(true)}>Inline</button>
          </div>
        )}
        <span className="comparison-count" role="status">
          {!stats ? 'Comparing…' : !stats.blocks ? 'No line changes' :
            `${stats.blocks} ${stats.blocks === 1 ? 'change' : 'changes'}`}
        </span>
        <div className="comparison-navigation">
          {['previous', 'next'].map(direction => {
            const label = direction === 'previous' ? 'Previous change' : 'Next change';
            return (
              <button type="button" key={direction} aria-label={label} title={label}
                disabled={!stats?.blocks} onClick={() => editor.current.goToDiff(direction)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={direction === 'previous' ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
                </svg>
              </button>
            );
          })}
        </div>
      </div>
      <div className={split ? 'comparison-labels split' : 'comparison-labels'}>
        <span>Original <strong className="removed">−{stats?.removed}</strong></span>
        <span>Suggested <strong className="added">+{stats?.added}</strong></span>
      </div>
      <div ref={host} className="comparison-editor monaco-component" />
    </>
  );
}

export default function CodeComparison({ review, improvedCode, copyCode, copyStatus }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="compare-trigger" aria-haspopup="dialog"
        onClick={() => { dialog.current.showModal(); setOpen(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M12 4v16M6 12h3m6 0h3m-1.5-1.5v3" />
        </svg>
        Compare changes
      </button>
      <dialog ref={dialog} className="code-comparison" aria-label="Compare changes"
        onClose={() => setOpen(false)}>
        <div className="comparison-header">
          <h2>Compare changes</h2>
          <span>{LANGUAGE_LABELS[review.language] || review.language}</span>
          <button type="button" onClick={copyCode} title="Copy the full suggestion">{copyStatus}</button>
          <button type="button" aria-label="Close comparison" title="Close (Esc)"
            onClick={() => dialog.current.close()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
          </button>
        </div>
        {open && <ComparisonView sourceCode={review.sourceCode} improvedCode={improvedCode} language={review.language} />}
      </dialog>
    </>
  );
}
