import { useCallback, useEffect, useState } from 'react';
import { getPrIntegration, createPrIntegration, revokePrIntegration } from '../services/githubService';

export default function PrAutomation() {
  const [integration, setIntegration] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [repository, setRepository] = useState('');
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const response = await getPrIntegration();
      setIntegration(response.data.integration);
      setAllowance(response.data.allowance);
      setRepository(response.data.integration?.repository || '');
      setReady(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function create(event) {
    event.preventDefault();
    if (integration && !window.confirm('Replace the current token? Existing GitHub workflows will stop reviewing until you update their secret.')) return;
    setBusy(true);
    setError('');
    setToken('');
    setCopied(false);
    try {
      const response = await createPrIntegration(repository);
      setIntegration(response.data.integration);
      setRepository(response.data.integration.repository);
      setToken(response.data.token);
      setConsent(false);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function revoke() {
    if (!window.confirm('Revoke automatic review access? Future GitHub review requests will be rejected.')) return;
    setBusy(true);
    setError('');
    try {
      await revokePrIntegration();
      setIntegration(null);
      setToken('');
      setCopied(false);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch { setError('Clipboard access failed. Select and copy the token manually.'); }
  }

  const repoUrl = integration && `https://github.com/${integration.repository.split('/').map(encodeURIComponent).join('/')}`;

  return (
    <section className="pr-automation" aria-labelledby="pr-automation-heading">
      <div className="pr-automation-heading">
        <div>
          <h2 id="pr-automation-heading">Automatic pull request reviews</h2>
          <p>Connect one repository to review changed code and receive actionable findings in GitHub.</p>
        </div>
        {ready && <span className={`pr-status ${integration?.lastUsedAt ? 'pr-status-active' : ''}`}>
          {integration?.lastUsedAt ? 'Review received' : integration ? 'Token created' : 'Not connected'}
        </span>}
      </div>
      {error && <div className="github-error" role="alert">{error}</div>}
      {!ready ? (
        <button type="button" className="pr-secondary" disabled={busy} onClick={refresh}>
          {busy ? 'Loading settings…' : 'Retry loading settings'}
        </button>
      ) : (
        <>
          {allowance && <div className="pr-usage">
            <strong>{allowance.remaining} / {allowance.limit} automatic file reviews remaining today</strong>
            <span>Up to {allowance.maxFilesPerRun} files per PR · {allowance.maxFileCharacters.toLocaleString()} characters or {allowance.maxFileLines} lines per file · UTC reset</span>
          </div>}
          <form className="pr-connect-form" onSubmit={create}>
            <label htmlFor="pr-repository">GitHub repository</label>
            <input id="pr-repository" value={repository} onChange={event => setRepository(event.target.value)} placeholder="owner/repository" required disabled={busy} />
            <label className="pr-consent">
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required />
              <span>I am authorized to send this repository's changed source files to the review service and its configured AI provider. Avoid code containing secrets.</span>
            </label>
            <button className="pr-primary" disabled={busy || !consent || !repository.trim()} type="submit">
              {busy ? 'Please wait…' : integration ? 'Replace review token' : 'Create review token'}
            </button>
          </form>
          {token && <div className="pr-secret" role="status">
            <strong>Copy your new token now</strong>
            <p>It is shown only once. Save it as a GitHub Actions repository secret, not in code.</p>
            <div className="pr-token-row">
              <input aria-label="Automatic review token" type="text" value={token} readOnly autoComplete="off" spellCheck="false" onFocus={event => event.target.select()} />
              <button type="button" className="pr-secondary" onClick={copyToken}>{copied ? 'Copied' : 'Copy token'}</button>
            </div>
            <button type="button" className="pr-text-button" onClick={() => setToken('')}>Hide token</button>
          </div>}
          {integration && <div className="pr-setup">
            <div className="pr-setup-header">
              <div><strong>{integration.repository}</strong>
                <p>{integration.lastUsedAt ? `Last successful file review: ${new Date(integration.lastUsedAt).toLocaleString()}` : 'Waiting for the first successful workflow review.'}</p>
              </div>
              <button className="pr-secondary" disabled={busy} onClick={refresh} type="button">Refresh status</button>
            </div>
            <ol>
              <li><a href={`${repoUrl}/settings/secrets/actions`} target="_blank" rel="noreferrer">Open repository Actions secrets</a> and create <code>AI_CODE_REVIEWER_TOKEN</code> with your copied token.</li>
              <li><a href="/ai-code-review.yml" download="ai-code-review.yml">Download the workflow</a> and commit it as <code>.github/workflows/ai-code-review.yml</code> on the repository's default branch.</li>
              <li>Open or update a non-draft pull request from a branch in the same repository. Check the review in the PR and the Actions run.</li>
            </ol>
            <p className="pr-privacy">Only supported changed files are reviewed. Fork PRs, oversized files and generated content are skipped. Review tokens are revocable and source is not stored in your app history. Results are posted to GitHub, not used to approve or block merges.</p>
            <button className="pr-revoke" disabled={busy} type="button" onClick={revoke}>Revoke token</button>
          </div>}
        </>
      )}
    </section>
  );
}
