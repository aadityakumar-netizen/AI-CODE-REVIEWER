# AI Code Reviewer for VS Code

Review a selected block of code or an entire file using your existing AI Code Reviewer account, without leaving the editor.

## Install

Download the VSIX from the [AI Code Reviewer website](https://ai-code-reviewer-beta-five.vercel.app/vscode). In VS Code, open Extensions, select **… → Install from VSIX…**, choose the file, and reload if prompted. Requires VS Code 1.96 or newer.

## Review code

1. Open the Command Palette (`Ctrl+Shift+P` on Windows/Linux, `Cmd+Shift+P` on macOS).
2. Run **AI Code Reviewer: Sign In** and enter your existing AI Code Reviewer account credentials. Create an account on the website if needed.
3. Select code and run **AI Code Reviewer: Review Selection**, or run **AI Code Reviewer: Review Current File**. Both are also available in the editor context menu.
4. Confirm the upload. The review appears in the **AI Code Reviewer** Output channel; line-specific findings appear in **Problems** and editor diagnostics.
5. If offered, run **AI Code Reviewer: Open Suggested Code** to inspect a read-only suggested revision beside your original code.

Use **Show Last Review**, **Clear Findings**, **Sign Out**, or **Open Website** from the Command Palette.

## Coverage

JavaScript/JSX and TypeScript/TSX use hybrid static analysis and AI (ESLint). Python uses hybrid Python syntax rules and AI. Java, C/C++ and Go use AI. The current editor language mode determines the submitted language. The extension accepts up to 80,000 characters and 2,500 lines per request. Large files should be reviewed as smaller selections. Findings are advisory, not a guarantee of correctness or security.

## Privacy and permissions

Reviews require an account and explicit confirmation for each submission. Source goes to the production AI Code Reviewer API and its configured AI provider, and the review is saved to your website History. Never submit secrets or unauthorized code. The extension does not run your code, modify files, read other files in the workspace, or submit code automatically. Your account session is stored in VS Code SecretStorage; the password is sent only to the fixed HTTPS login endpoint and is not stored. Sign Out removes the local session. Cancellation stops local waiting; the server may still complete the request and save its result. Untrusted and virtual workspaces are not supported.

## Development

Run `npm test` from this directory. Run `npm run package` to regenerate the website's downloadable VSIX with the pinned VSCE CLI. The extension is distributed as a manual VSIX install, not yet via the Marketplace.
