// Only load Monaco on the review page, with the six languages in the picker.
import { editor, languages } from 'monaco-editor/editor/editor.api';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import TypeScriptWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker';
import { javascriptDefaults, typescriptDefaults } from 'monaco-editor/languages/features/typescript/register';
import 'monaco-editor/languages/definitions/javascript/register';
import 'monaco-editor/languages/definitions/typescript/register';
import * as cpp from 'monaco-editor/languages/definitions/cpp/cpp';
import * as python from 'monaco-editor/languages/definitions/python/python';
import * as java from 'monaco-editor/languages/definitions/java/java';
import * as go from 'monaco-editor/languages/definitions/go/go';

import 'monaco-editor/editor/browser/coreCommands';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
// The lazy TypeScript service also uses these contributions. Register them
// before creating the first editor so reopening a GitHub file works too.
import 'monaco-editor/features/codelens/register';
// Register the outline service before TypeScript loads diff breadcrumbs.
import 'monaco-editor/features/documentSymbols/register';
import 'monaco-editor/features/dropOrPasteInto/register';
import 'monaco-editor/features/bracketMatching/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/codicon/register';
import 'monaco-editor/features/comment/register';
import 'monaco-editor/features/contextmenu/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/folding/register';
import 'monaco-editor/features/gotoLine/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/indentation/register';
import 'monaco-editor/features/linesOperations/register';
import 'monaco-editor/features/multicursor/register';
import 'monaco-editor/features/parameterHints/register';
import 'monaco-editor/features/placeholderText/register';
import 'monaco-editor/features/snippet/register';
import 'monaco-editor/features/toggleTabFocusMode/register';
import 'monaco-editor/features/tokenization/register';
import 'monaco-editor/features/wordOperations/register';

globalThis.MonacoEnvironment = {
  getWorker(_, label) {
    return label === 'typescript' || label === 'javascript'
      ? new TypeScriptWorker()
      : new EditorWorker();
  },
};

// Snippets often rely on definitions outside the editor. Keep completions,
// but leave diagnostics to the review so missing imports don't obscure it.
for (const defaults of [javascriptDefaults, typescriptDefaults]) {
  defaults.setModeConfiguration({ completionItems: true, hovers: true, signatureHelp: true });
}

// Monaco ships grammars, but no language servers, for these four languages.
// Use their own keywords alongside words already in the current document.
for (const [id, { conf, language }] of Object.entries({ cpp, python, java, go })) {
  languages.register({ id });
  languages.setLanguageConfiguration(id, conf);
  languages.setMonarchTokensProvider(id, language);
  const keywords = [...new Set(language.keywords)];
  languages.registerCompletionItemProvider(id, {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
        startColumn: word.startColumn, endColumn: word.endColumn,
      };
      return {
        suggestions: keywords.map(label => ({
          label, insertText: label, kind: languages.CompletionItemKind.Keyword, range,
        })),
      };
    },
  });
}

editor.defineTheme('review-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: 'C8A5FF' },
    { token: 'string', foreground: 'A7DCB1' },
    { token: 'number', foreground: 'F4BD70' },
    { token: 'comment', foreground: '8896AB', fontStyle: 'italic' },
    { token: 'type', foreground: '73D7D0' },
  ],
  colors: {
    'editor.background': '#1A1D28',
    'editor.foreground': '#E7E8ED',
    'editor.placeholder.foreground': '#ADB7CC',
    'editor.lineHighlightBackground': '#212534',
    'editorLineNumber.foreground': '#82899F',
    'editorLineNumber.activeForeground': '#F2B84B',
    'editorCursor.foreground': '#F2B84B',
    'editor.selectionBackground': '#384A71',
    'editorIndentGuide.background1': '#2D3243',
    'diffEditor.insertedLineBackground': '#35C7881F',
    'diffEditor.insertedTextBackground': '#35C78840',
    'diffEditor.removedLineBackground': '#F4697B22',
    'diffEditor.removedTextBackground': '#F4697B40',
    'editorWidget.background': '#212433',
    'menu.background': '#242938',
    'menu.foreground': '#F5F7FF',
    'menu.border': '#73819C',
    'menu.separatorBackground': '#515D75',
    'menu.selectionBackground': '#F2B84B',
    'menu.selectionForeground': '#1A1400',
    'menu.selectionBorder': '#FFE3A3',
    'focusBorder': '#F2B84B',
  },
});

export function editorLanguage(language) {
  return language === 'c++' ? 'cpp' : language;
}

export { editor };
