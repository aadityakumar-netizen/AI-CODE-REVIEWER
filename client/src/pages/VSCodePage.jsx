import { Link } from 'react-router-dom';
import './VSCodePage.css';

const PACKAGE = '/ai-code-reviewer-0.2.0.vsix';
const commands = [
  ['Review Selection', 'Analyze one selected block of source code.'],
  ['Review Current File', 'Analyze the active file using its editor language mode.'],
  ['Show Last Review', 'See the score, static and AI findings, and recommendations in Output.'],
  ['Open Suggested Code', 'Inspect an available proposed revision in a read-only editor.'],
  ['Clear Findings', 'Remove the extension’s diagnostics from the Problems panel.'],
  ['Sign Out', 'Remove your locally saved account session.'],
];

export default function VSCodePage() {
  return (
    <div className="vscode-page">
      <section className="vscode-hero">
        <div>
          <h1>Review code in VS Code</h1>
          <p>Get AI and static analysis feedback on your current file or selected code, directly in your editor.</p>
          <a className="vscode-download" href={PACKAGE} download="ai-code-reviewer-0.2.0.vsix">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width="18" height="18"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
            Download extension
          </a>
          <p className="vscode-meta">Version 0.2.0 · VSIX · VS Code 1.96 or newer</p>
        </div>
        <div className="vscode-product">
          <img src="/favicon.svg" alt="" width="68" height="68" />
          <div><strong>AI Code Reviewer</strong><p>VS Code extension</p></div>
        </div>
      </section>

      <div className="vscode-columns">
        <section className="vscode-panel">
          <h2>Install and start reviewing</h2>
          <ol className="vscode-steps">
            <li><strong>Install from VSIX</strong><p>Download the package above. Open Extensions in VS Code, click the three-dot menu, then choose <b>Install from VSIX…</b> and select the file.</p></li>
            <li><strong>Sign in</strong><p>Open the Command Palette with <kbd>Ctrl+Shift+P</kbd> (Windows/Linux) or <kbd>Cmd+Shift+P</kbd> (macOS). Run <code>AI Code Reviewer: Sign In</code> with your existing account.</p></li>
            <li><strong>Review your code</strong><p>Select a block or open a source file. Right-click and choose <b>Review Selection</b> or <b>Review Current File</b>. Confirm the upload to start.</p></li>
            <li><strong>Inspect the findings</strong><p>Read the review in the AI Code Reviewer Output channel. Click findings in the Problems panel to navigate to affected lines.</p></li>
          </ol>
          <div className="vscode-account">New to AI Code Reviewer? <Link to="/register">Create an account</Link></div>
        </section>

        <section className="vscode-panel">
          <h2>Commands</h2>
          <p>Search for <strong>AI Code Reviewer:</strong> in the Command Palette.</p>
          <dl className="vscode-commands">
            {commands.map(([name, detail]) => <div key={name}><dt>{name}</dt><dd>{detail}</dd></div>)}
          </dl>
        </section>
      </div>
      <section className="vscode-panel vscode-coverage">
        <h2>Language coverage</h2>
        <div className="vscode-language-rows">
          <div><span>JavaScript, JSX, TypeScript, TSX</span><strong>Hybrid · ESLint + AI</strong></div>
          <div><span>Python</span><strong>Hybrid · Python syntax rules + AI</strong></div>
          <div><span>Java, C/C++, Go</span><strong>AI analysis</strong></div>
        </div>
        <p>Up to 80,000 characters and 2,500 lines per review. For larger files, review a smaller selection.</p>
      </section>
      <section className="vscode-panel">
        <h2>Privacy and safety</h2>
        <p>Code is sent only after explicit approval to your AI Code Reviewer backend and its configured AI provider. Results are saved to your account History. Do not submit secrets or code you are not authorized to share. The extension never executes code or edits your source files. The account session is stored in VS Code’s secure storage.</p>
        <p className="vscode-meta">Currently distributed by manual VSIX installation; not published on the VS Code Marketplace.</p>
      </section>
    </div>
  );
}
