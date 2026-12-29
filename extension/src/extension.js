'use strict';
const api = require('./api');
const core = require('./reviewCore');

const SESSION_KEY = 'aiCodeReviewer.session';
const PREFIX = 'aiCodeReviewer.';

function initialize(vscode, context, service = api) {
  const output = vscode.window.createOutputChannel('AI Code Reviewer');
  const diagnostics = vscode.languages.createDiagnosticCollection('AI Code Reviewer');
  const suggestions = new Map();
  let lastReview = null;
  let busy = false;
  let signingIn = false;
  let serial = 0;
  let activeAbort = null;

  const provider = { provideTextDocumentContent: uri => suggestions.get(uri.toString()) || '' };
  context.subscriptions.push(
    output, diagnostics,
    vscode.workspace.registerTextDocumentContentProvider('acr-suggestion', provider),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.contentChanges.length) diagnostics.delete(event.document.uri);
    }),
    vscode.workspace.onDidCloseTextDocument(document => {
      diagnostics.delete(document.uri);
      // Keep up to four suggestion previews in memory; language-mode changes
      // can emit a close/open event for the same read-only document.
    }),
    { dispose: () => { activeAbort?.abort(); suggestions.clear(); } }
  );

  async function signIn() {
    if (busy || signingIn) {
      vscode.window.showInformationMessage('Wait for the current AI Code Reviewer request to finish.');
      return false;
    }
    signingIn = true;
    try {
      const email = await vscode.window.showInputBox({ title: 'AI Code Reviewer · Sign In', prompt: 'Your AI Code Reviewer account email', ignoreFocusOut: true,
        validateInput: value => value.trim().includes('@') ? undefined : 'Enter your account email.' });
      if (!email) return false;
      const password = await vscode.window.showInputBox({ title: 'AI Code Reviewer · Sign In', prompt: 'Your AI Code Reviewer account password', password: true, ignoreFocusOut: true });
      if (!password) return false;
      const result = await service.login(email.trim(), password);
      if (typeof result.token !== 'string' || !result.token || result.token.length > 8192) throw new api.ApiError('Could not establish an account session.');
      await context.secrets.store(SESSION_KEY, result.token);
      vscode.window.showInformationMessage('Signed in to AI Code Reviewer.');
      return true;
    } catch (error) {
      vscode.window.showErrorMessage(error instanceof api.ApiError ? error.status === 401 ? 'Incorrect email or password.' : error.message : 'Could not securely save the account session.');
      return false;
    } finally { signingIn = false; }
  }

  async function signOut() {
    if (busy || signingIn) {
      vscode.window.showInformationMessage('Wait for the current AI Code Reviewer request to finish.');
      return;
    }
    try {
      await context.secrets.delete(SESSION_KEY);
      diagnostics.clear(); output.clear(); suggestions.clear(); lastReview = null;
      vscode.window.showInformationMessage('Signed out of AI Code Reviewer in VS Code.');
    } catch { vscode.window.showErrorMessage('Could not remove the saved session. Try again.'); }
  }

  async function reviewCurrent(selectionOnly) {
    if (busy || signingIn) {
      vscode.window.showInformationMessage('An AI Code Reviewer request is already in progress.');
      return;
    }
    const editor = vscode.window.activeTextEditor;
    if (!editor) return vscode.window.showWarningMessage('Open a source file first.');
    const document = editor.document;
    if (document.uri.scheme === 'acr-suggestion') return vscode.window.showWarningMessage('Review the original source file, not the suggested-code preview.');
    if (selectionOnly && (editor.selection.isEmpty || editor.selections.length !== 1)) {
      return vscode.window.showWarningMessage('Select one non-empty block of code first.');
    }
    const language = core.languageFor(document.languageId);
    if (!language) return vscode.window.showWarningMessage('Supported languages: JavaScript, TypeScript, Python, Java, C/C++ and Go. Check the VS Code language mode.');
    const range = selectionOnly ? editor.selection : new vscode.Range(new vscode.Position(0, 0), document.positionAt(document.getText().length));
    const snapshot = { sourceCode: document.getText(range), startLine: range.start.line, startCharacter: range.start.character, version: document.version };
    const problem = core.sourceProblem(snapshot.sourceCode);
    if (problem) return vscode.window.showWarningMessage(problem);
    // Only send code after a per-review confirmation. No background upload.
    let token;
    try { token = await context.secrets.get(SESSION_KEY); }
    catch { return vscode.window.showErrorMessage('Could not read the saved account session.'); }
    if (!token) {
      const choice = await vscode.window.showInformationMessage('Sign in to your AI Code Reviewer account to review code.', 'Sign In', 'Open Website');
      if (choice === 'Open Website') return vscode.env.openExternal(vscode.Uri.parse(api.WEBSITE + '/register'));
      if (choice !== 'Sign In' || !await signIn()) return;
      token = await context.secrets.get(SESSION_KEY);
      if (!token) return;
    }
    // Competing commands can have been started while the sign-in prompt was open.
    if (busy || signingIn) return vscode.window.showInformationMessage('An AI Code Reviewer request is already in progress.');
    busy = true;
    try {
      const scope = selectionOnly ? 'selected code' : 'entire current file';
      const confirmation = await vscode.window.showWarningMessage(
        'Review the ' + scope + '?',
        { modal: true, detail: 'The submitted code is sent to AI Code Reviewer and its configured AI provider, and the result is saved to your account History. Do not submit secrets or code you are not authorized to share. No files will be modified.' },
        'Review Code'
      );
      if (confirmation !== 'Review Code') return;
      if (document.isClosed || document.version !== snapshot.version) {
        return vscode.window.showWarningMessage('The source changed before submission. Run the review again.');
      }
      diagnostics.delete(document.uri);
      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: 'AI Code Reviewer · Analyzing ' + scope,
        cancellable: true,
      }, async (_progress, cancel) => {
        const abort = new AbortController();
        activeAbort = abort;
        const listener = cancel.onCancellationRequested(() => abort.abort());
        if (cancel.isCancellationRequested) abort.abort();
        try {
          const raw = await service.review(language, snapshot.sourceCode, token, abort.signal);
          if (abort.signal.aborted) throw new api.ApiError('Cancelled locally. An already submitted review may still finish on the server.', -1);
          const result = core.normalizeReview(raw);
          const stale = document.isClosed || document.version !== snapshot.version;
          lastReview = { result, documentLanguage: document.languageId, snapshot, stale };
          output.clear();
          for (const line of core.reportLines(result, snapshot, stale)) output.appendLine(line);
          if (!stale) {
            const markers = [];
            for (const issue of result.issues) {
              const location = core.issueLocation(issue, snapshot);
              if (!location || location.line >= document.lineCount) continue;
              const content = document.lineAt(location.line);
              const start = Math.min(location.character, content.text.length);
              const maxEnd = location.line === range.end.line ? range.end.character : content.text.length;
              const end = Math.min(Math.max(start, maxEnd), start + 1);
              if (location.line === range.end.line && start > range.end.character) continue;
              const level = issue.severity === 'critical' || issue.severity === 'high' ? vscode.DiagnosticSeverity.Warning :
                issue.severity === 'medium' ? vscode.DiagnosticSeverity.Information : vscode.DiagnosticSeverity.Hint;
              const marker = new vscode.Diagnostic(new vscode.Range(location.line, start, location.line, end),
                '[' + issue.severity.toUpperCase() + '] ' + issue.title + (issue.suggestion ? ' — ' + issue.suggestion : ''), level);
              marker.source = 'AI Code Reviewer · ' + core.provenance(issue);
              if (issue.ruleId) marker.code = issue.ruleId;
              markers.push(marker);
            }
            diagnostics.set(document.uri, markers);
          }
          output.show(true);
          vscode.window.showInformationMessage('Review complete: ' + result.score + '/100 · ' + result.issues.length + ' findings' + (stale ? ' (source changed)' : '') + '.');
        } finally { listener.dispose(); activeAbort = null; }
      });
    } catch (error) {
      if (error instanceof api.ApiError && error.status === 401) {
        await context.secrets.delete(SESSION_KEY).catch(() => {});
      }
      if (error instanceof api.ApiError && error.status === -1) vscode.window.showInformationMessage(error.message);
      else vscode.window.showErrorMessage(error instanceof api.ApiError ? error.message : 'Review could not be displayed. Check History on the website before trying again.');
    } finally { busy = false; }
  }

  async function showSuggestion() {
    if (!lastReview?.result.improvedCode.trim()) return vscode.window.showInformationMessage('No suggested code is available. Review a file or selection first.');
    const uri = vscode.Uri.parse('acr-suggestion:/review-' + (++serial) + '.txt');
    suggestions.set(uri.toString(), lastReview.result.improvedCode);
    while (suggestions.size > 4) suggestions.delete(suggestions.keys().next().value);
    try {
      let doc = await vscode.workspace.openTextDocument(uri);
      doc = await vscode.languages.setTextDocumentLanguage(doc, lastReview.documentLanguage);
      await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
    } catch { vscode.window.showErrorMessage('Could not display suggested code. View your review in website History.'); }
  }

  const commands = {
    signIn, signOut,
    reviewSelection: () => reviewCurrent(true),
    reviewFile: () => reviewCurrent(false),
    showReview: () => lastReview ? output.show() : vscode.window.showInformationMessage('No review yet. Run Review Selection or Review Current File.'),
    showSuggestion,
    clearFindings: () => {
      if (busy) return vscode.window.showInformationMessage('Wait for the current review to finish before clearing its findings.');
      diagnostics.clear(); output.clear(); lastReview = null; suggestions.clear(); vscode.window.showInformationMessage('Cleared AI Code Reviewer findings.');
    },
    openWebsite: () => vscode.env.openExternal(vscode.Uri.parse(api.WEBSITE)),
  };
  for (const [name, handler] of Object.entries(commands)) context.subscriptions.push(vscode.commands.registerCommand(PREFIX + name, handler));
  return commands;
}

function activate(context) { return initialize(require('vscode'), context); }
function deactivate() {}
module.exports = { activate, deactivate, initialize, SESSION_KEY };
