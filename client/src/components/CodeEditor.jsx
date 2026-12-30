import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { hasIssueLine, issueDecorations, plainLineRange } from '../utils/issueLines';
import { isDuplicatePaste } from '../utils/duplicatePaste';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import './CodeEditor.css';

function CodeEditor({ value, language, onChange, readOnly, warning, issues, issueTarget }) {
  const saved = readOnly && !onChange;
  const title = saved ? 'Original code' : 'Code';
  const panel = useRef(null);
  const host = useRef(null);
  const fallback = useRef(null);
  const instance = useRef(null);
  const [monaco, setMonaco] = useState(null);
  const [failed, setFailed] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [cursor, setCursor] = useState({ lineNumber: 1, column: 1 });
  const [lineCount, setLineCount] = useState(1);
  const numberWidth = Math.max(3, String(lineCount).length + 1);
  const [pasteHint, setPasteHint] = useState('');
  const [duplicateNotice, setDuplicateNotice] = useState(0);
  const pendingPaste = useRef(null);
  const lastPasteRange = useRef(null);
  const syncingDraft = useRef(false);

  const notifyChange = useEffectEvent((text) => onChange?.(text));

  useEffect(() => {
    if (!duplicateNotice) return;
    const timer = setTimeout(() => setDuplicateNotice(0), 3500);
    return () => clearTimeout(timer);
  }, [duplicateNotice]);

  const insertText = useCallback((text) => {
    const control = instance.current;
    if (!text || !control || control.getRawOptions().readOnly) return;
    pendingPaste.current = null;
    setPasteHint('');
    control.focus();

    // Also catch an immediate double paste into a larger draft. Moving the
    // cursor still lets someone reuse a snippet elsewhere in their code.
    const last = lastPasteRange.current;
    const selection = control.getSelection();
    const repeated = last && selection.isEmpty() &&
      selection.getPosition().equals(last.getEndPosition()) &&
      isDuplicatePaste(control.getModel().getValueInRange(last), text);
    if (repeated || isDuplicatePaste(control.getValue(), text)) {
      setDuplicateNotice(count => count + 1);
      return;
    }
    control.trigger('keyboard', 'paste', { text });
  }, []);

  // Only an explicit Paste command needs to request clipboard access.
  // A native paste event already contains the text, even if access is denied.
  const pasteFromClipboard = useCallback(async () => {
    const control = instance.current;
    if (!control || control.getRawOptions().readOnly || pendingPaste.current) return;
    const request = {};
    pendingPaste.current = request;
    let text;
    try {
      text = await navigator.clipboard?.readText?.();
    } catch {
      // The browser can block clipboard reads or omit the API entirely.
    }
    if (pendingPaste.current !== request) return;
    pendingPaste.current = null;
    if (text) insertText(text);
    else {
      setDuplicateNotice(0);
      setPasteHint(text === '' ? 'The clipboard has no text.' : 'Automatic paste is blocked.');
    }
  }, [insertText]);

  function handlePaste(event) {
    // Leave Find and Replace inputs and the loading textarea to the browser.
    if (readOnly || !event.target.matches('textarea.inputarea')) return;
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    event.stopPropagation();
    insertText(text);
  }

  function handlePlainPaste(event) {
    const text = event.clipboardData?.getData('text/plain');
    if (readOnly || !isDuplicatePaste(event.currentTarget.value, text)) return;
    event.preventDefault();
    setDuplicateNotice(count => count + 1);
  }

  function cancelPaste() {
    setPasteHint('');
    instance.current?.focus();
  }

  // Read the latest draft when the lazy import finishes, including any code
  // typed or pasted into the plain text field while Monaco was loading.
  const mount = useEffectEvent((api) => {
    const control = api.editor.create(host.current, {
      value,
      language: api.editorLanguage(language),
      theme: 'review-dark',
      ariaLabel: title,
      domReadOnly: saved,
      placeholder: 'Paste your code here...',
      readOnly,
      // Use the browser's textarea input path across Chromium versions.
      editContext: false,
      pasteAs: { enabled: false },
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
    control.onDidPaste(({ range }) => { lastPasteRange.current = range; });
    control.onDidChangeModelContent(() => {
      pendingPaste.current = null;
      lastPasteRange.current = null;
      setDuplicateNotice(0);
      setPasteHint('');
      setLineCount(model.getLineCount());
      if (!syncingDraft.current) notifyChange(model.getValue());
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
      pendingPaste.current = null;
      instance.current?.dispose();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    if (!monaco || saved) return;
    // Monaco's built-in menu silently drops denied clipboard reads.
    const command = monaco.editor.registerCommand('editor.action.clipboardPasteAction', pasteFromClipboard);
    return () => command.dispose();
  }, [monaco, saved, pasteFromClipboard]);

  useEffect(() => {
    if (!monaco) return;
    if (readOnly) pendingPaste.current = null;
    const control = instance.current;
    const model = control.getModel();
    const id = monaco.editorLanguage(language);
    if (model.getLanguageId() !== id) monaco.editor.setModelLanguage(model, id);
    control.updateOptions({
      readOnly,
      lineNumbersMinChars: numberWidth,
      wordWrap: wrap ? 'on' : 'off',
      ariaLabel: `${title}, ${LANGUAGE_LABELS[language]}${warning ? '. Check the language warning.' : ''}`,
    });
  }, [monaco, language, readOnly, wrap, warning, title, numberWidth]);

  // File, sample and clear actions replace the controlled draft without
  // remounting Monaco. Do not treat the external value as an editor edit.
  useEffect(() => {
    if (!monaco) return;
    const control = instance.current;
    if (control.getValue() === value) return;
    syncingDraft.current = true;
    try {
      control.setValue(value);
      control.setPosition({ lineNumber: 1, column: 1 });
      control.setScrollTop(0);
    } finally {
      syncingDraft.current = false;
    }
  }, [monaco, value]);

  useEffect(() => {
    if (!monaco || !issues?.length) return;
    const control = instance.current;
    const marks = control.createDecorationsCollection(
      issueDecorations(issues, control.getModel(), issueTarget?.issue.line)
    );
    return () => marks.clear();
  }, [monaco, issues, issueTarget]);

  useEffect(() => {
    if (!issueTarget) return;
    const { line } = issueTarget.issue;
    if (monaco) {
      const control = instance.current;
      const model = control.getModel();
      if (!hasIssueLine(line, model.getLineCount())) return;
      const position = { lineNumber: line, column: model.getLineFirstNonWhitespaceColumn(line) || 1 };
      control.setPosition(position);
      control.revealPositionInCenter(position, monaco.editor.ScrollType.Immediate);
      // Keep the virtual keyboard from hiding the highlighted line on phones.
      if (window.matchMedia('(pointer: coarse)').matches) panel.current.focus({ preventScroll: true });
      else control.focus();
    } else {
      const field = fallback.current;
      const range = plainLineRange(field.value, line);
      if (!range) return;
      field.focus({ preventScroll: true });
      field.setSelectionRange(...range);
      field.scrollTop = (line - 1) * parseFloat(getComputedStyle(field).lineHeight) - field.clientHeight / 2;
    }
    // A long suggestion can make the panel taller than a landscape phone.
    const destination = panel.current.offsetHeight > window.innerHeight ? host.current : panel.current;
    const besideResults = panel.current.closest('.review-workspace') && window.matchMedia('(min-width: 1080px)').matches;
    destination.scrollIntoView({ block: besideResults ? 'nearest' : 'center' });
  }, [issueTarget, monaco]);

  function find() {
    instance.current.focus();
    instance.current.getAction('actions.find').run();
  }

  return (
    <div className="code-panel" ref={panel} tabIndex={-1}>
      <div className="code-toolbar">
        <span className="code-title">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
          </svg>
          {title}
        </span>
        {monaco && <span className="code-lines">{lineCount} {lineCount === 1 ? 'line' : 'lines'}</span>}
        <span className="code-paste-notice" role="status" aria-atomic="true">
          {duplicateNotice > 0 && <span key={duplicateNotice}>Code already pasted.</span>}
        </span>
        {monaco && (
          <>
            <span className="code-position">Ln {cursor.lineNumber}, Col {cursor.column}</span>
            {!saved && (
              <button type="button" onClick={pasteFromClipboard} disabled={readOnly} title="Paste code from clipboard">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="8" y="3" width="8" height="5" rx="1" />
                  <path d="M8 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M8 12h8m-8 4h6" />
                </svg>
                Paste
              </button>
            )}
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
      {pasteHint && !readOnly && (
        <div className="code-paste" onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPasteHint('');
        }}>
          <label>
            {pasteHint} Press Ctrl+V (⌘V on Mac) or right-click and choose Paste here.
            <textarea
              autoFocus
              rows={2}
              aria-label="Paste code here"
              placeholder="Paste code here"
              spellCheck="false"
              onChange={event => insertText(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') cancelPaste(); }}
            />
          </label>
          <button type="button" onClick={cancelPaste}>Cancel</button>
        </div>
      )}
      <div className="code-surface">
        {/* Fixed menus are siblings of the editor and need its theme on the shared host. */}
        <div className="code-host monaco-component" ref={host} onPasteCapture={handlePaste} />
        {!monaco && (
          <textarea
            ref={fallback}
            aria-label={title}
            wrap={issues?.length ? 'off' : 'soft'}
            aria-describedby={warning ? 'language-warning' : undefined}
            value={value}
            onPaste={handlePlainPaste}
            onChange={event => {
              setDuplicateNotice(0);
              onChange?.(event.target.value);
            }}
            readOnly={readOnly}
            placeholder="Paste your code here..."
            spellCheck="false"
          />
        )}
      </div>
      {issueTarget && (
        <div className="issue-context">
          <div role="status">
            <span>Line {issueTarget.issue.line} · {issueTarget.issue.severity}</span>
            <strong>{issueTarget.issue.title}</strong>
            <p>{issueTarget.issue.suggestion}</p>
          </div>
          <button type="button" onClick={issueTarget.back}>Back to issue</button>
        </div>
      )}
    </div>
  );
}

export default CodeEditor;
