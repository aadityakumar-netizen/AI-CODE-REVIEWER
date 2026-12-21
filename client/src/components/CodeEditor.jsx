import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import './CodeEditor.css';

function CodeEditor({ value, language, onChange, readOnly, warning }) {
  const host = useRef(null);
  const fallback = useRef(null);
  const instance = useRef(null);
  const [monaco, setMonaco] = useState(null);
  const [failed, setFailed] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [cursor, setCursor] = useState({ lineNumber: 1, column: 1 });
  const [lineCount, setLineCount] = useState(1);

  const notifyChange = useEffectEvent((text) => onChange(text));

  // Read the latest draft when the lazy import finishes, including any code
  // typed or pasted into the plain text field while Monaco was loading.
  const mount = useEffectEvent((api) => {
    const control = api.editor.create(host.current, {
      value,
      language: api.editorLanguage(language),
      theme: 'review-dark',
      ariaLabel: 'Code',
      placeholder: 'Paste your code here...',
      readOnly,
      automaticLayout: true,
      minimap: { enabled: false },
      stickyScroll: { enabled: false },
      scrollBeyondLastLine: false,
      scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 10 },
      wordWrap: wrap ? 'on' : 'off',
      wordBasedSuggestions: 'currentDocument',
      fontFamily: '"IBM Plex Mono", Consolas, monospace',
      fontSize: 14,
      lineHeight: 22,
      lineNumbersMinChars: 3,
      padding: { top: 12, bottom: 12 },
      tabSize: 4,
      quickSuggestions: { other: true, comments: false, strings: false },
      formatOnPaste: false,
      fixedOverflowWidgets: true,
    });
    instance.current = control;
    const model = control.getModel();
    setLineCount(model.getLineCount());
    control.onDidChangeCursorPosition(({ position }) => setCursor(position));
    control.onDidChangeModelContent(() => {
      setLineCount(model.getLineCount());
      notifyChange(model.getValue());
    });
    if (document.activeElement === fallback.current) {
      const { selectionStart, selectionEnd } = fallback.current;
      const start = model.getPositionAt(selectionStart);
      const end = model.getPositionAt(selectionEnd);
      control.setSelection({
        startLineNumber: start.lineNumber, startColumn: start.column,
        endLineNumber: end.lineNumber, endColumn: end.column,
      });
      control.focus();
      control.revealPosition(end);
    }
    setMonaco(api);
  });

  useEffect(() => {
    let active = true;
    import('./monacoSetup')
      .then(api => { if (active) mount(api); })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      instance.current?.dispose();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    if (!monaco) return;
    const control = instance.current;
    const model = control.getModel();
    const id = monaco.editorLanguage(language);
    if (model.getLanguageId() !== id) monaco.editor.setModelLanguage(model, id);
    control.updateOptions({
      readOnly,
      wordWrap: wrap ? 'on' : 'off',
      ariaLabel: `Code, ${LANGUAGE_LABELS[language]}${warning ? '. Check the language warning below.' : ''}`,
    });
  }, [monaco, language, readOnly, wrap, warning]);

  function find() {
    instance.current.focus();
    instance.current.getAction('actions.find').run();
  }

  return (
    <div className="code-panel">
      <div className="code-toolbar">
        <span className="code-title">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
          </svg>
          Code
        </span>
        {monaco && (
          <>
            <span className="code-lines">{lineCount} {lineCount === 1 ? 'line' : 'lines'}</span>
            <span className="code-position">Ln {cursor.lineNumber}, Col {cursor.column}</span>
            <button type="button" aria-pressed={wrap} onClick={() => setWrap(!wrap)} title="Toggle word wrap">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 5h18M3 11h14a4 4 0 0 1 0 8h-4m3-3-3 3 3 3M3 18h5" />
              </svg>
              Wrap
            </button>
            <button type="button" onClick={find} title="Find in code (Ctrl+F)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10" cy="10" r="6.5" /><path d="m15 15 6 6" />
              </svg>
              Find
            </button>
          </>
        )}
        {failed && <span role="status">Plain text mode</span>}
      </div>
      <div className="code-surface">
        <div className="code-host" ref={host} />
        {!monaco && (
          <textarea
            ref={fallback}
            aria-label="Code"
            aria-describedby={warning ? 'language-warning' : undefined}
            value={value}
            onChange={event => onChange(event.target.value)}
            readOnly={readOnly}
            placeholder="Paste your code here..."
            spellCheck="false"
          />
        )}
      </div>
    </div>
  );
}

export default CodeEditor;
