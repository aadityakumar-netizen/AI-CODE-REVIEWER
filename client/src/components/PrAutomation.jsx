import { useCallback, useEffect, useRef, useState } from 'react';
import { getPrIntegration, createPrIntegration, revokePrIntegration } from '../services/githubService';
import { normalizeGitHubRepository } from '../utils/githubInput';

const SECRET_NAME = 'AI_CODE_REVIEWER_TOKEN';
const WORKFLOW_PATH = '.github/workflows/ai-code-review.yml';

function dateLabel(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown';
}

export default function PrAutomation({ repository, setRepository }) {
  const [integration, setIntegration] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [consentFor, setConsentFor] = useState('');
  const [issued, setIssued] = useState(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(null);
  const lock = useRef(false);
  const requestRef = useRef(null);
  const alive = useRef(true);
  const cancelRef = useRef(null);
  const tokenField = useRef(null);
  const normalized = normalizeGitHubRepository(repository);
  const consent = Boolean(normalized && consentFor === normalized.repository);
  const repoUrl = integration ? normalizeGitHubRepository(integration.repository)?.url : null;

  const applySettings = useCallback(data => {
    setIntegration(data.integration);
    setAllowance(data.allowance);
    // Loading or refreshing status must not overwrite a typed/prefilled repository.
    setRepository(current => current || data.integration?.repository || '');
    setIssued(current => current && current.repository === data.integration?.repository &&
      current.createdAt === data.integration?.createdAt ? current : null);
    setReady(true);
  }, [setRepository]);

  const fetchSettings = useCallback(async controller => {
    try {
      const response = await getPrIntegration(controller.signal);
      if (!controller.signal.aborted) applySettings(response.data);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Could not load automatic review settings.');
    } finally {
      if (!controller.signal.aborted) { setBusy(false); lock.current = false; requestRef.current = null; }
    }
  }, [applySettings]);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    lock.current = true;
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return fetchSettings(controller);
    });
    return () => {
      alive.current = false;
      requestRef.current?.abort();
    };
  }, [fetchSettings]);

  useEffect(() => {
    if (pending) cancelRef.current?.focus({ preventScroll: true });
  }, [pending]);

  function refresh() {
    if (lock.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    fetchSettings(controller);
  }

  async function createToken(target) {
    if (lock.current || !target || consentFor !== target) return;
    lock.current = true;
    setBusy(true);
    setPending(null);
    setError('');
    setNotice('');
    try {
      const { data } = await createPrIntegration(target);
      if (!alive.current) return;
      setIntegration(data.integration);
      setRepository(data.integration.repository);
      setIssued({ value: data.token, repository: data.integration.repository, createdAt: data.integration.createdAt });
      setVisible(false);
      setCopied(false);
      setConsentFor('');
      setNotice('Token generated. Copy it before leaving this page.');
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not create a review token.');
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (!normalized || !consent || lock.current || pending) return;
    if (integration) setPending({ kind:'replace', repository: normalized.repository });
    else createToken(normalized.repository);
  }

  async function revoke() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setPending(null);
    setError('');
    setNotice('');
    try {
      await revokePrIntegration();
      if (!alive.current) return;
      setIntegration(null);
      setIssued(null);
      setVisible(false);
      setCopied(false);
      setConsentFor('');
      setNotice('Token revoked. Future workflow review requests will be rejected.');
    } catch (err) {
      if (alive.current) setError(err.message || 'Could not revoke the token.');
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function copyToken() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.value);
      setCopied(true);
      setNotice('Token copied. Paste it directly into your GitHub Actions secret.');
    } catch {
      setVisible(true);
      setNotice('Clipboard access is unavailable. Select the revealed token and copy it manually.');
      requestAnimationFrame(() => { tokenField.current?.focus(); tokenField.current?.select(); });
    }
  }

  async function copySecretName() {
    try { await navigator.clipboard.writeText(SECRET_NAME); setNotice('Secret name copied.'); }
    catch { setNotice('Clipboard access is unavailable. Select and copy the secret name in step 2.'); }
  }

  function discardToken() {
    setIssued(null);
    setVisible(false);
    setCopied(false);
    setPending(null);
    setNotice('Token hidden permanently on this page. The GitHub integration has not been revoked.');
  }

  const status = !ready ? (busy ? 'Checking status' : 'Status unavailable') : integration?.lastUsedAt ? 'Review received' : integration ? 'Setup required' : 'Not configured';
  const confirmText = pending?.kind === 'replace'
    ? `Replace the existing token with a new token for ${pending.repository}? The previous GitHub Actions secret will stop working immediately.`
    : pending?.kind === 'revoke'
      ? 'Revoke automatic review access? Future GitHub workflow requests will be rejected until you configure a new token.'
      : 'Discard the only visible copy of this token? You will need to create a replacement if you have not saved it securely.';

  return <section className="github-panel pr-automation" aria-labelledby="pr-automation-heading">
    <div className="github-panel-heading">
      <div><h2 id="pr-automation-heading">Automatic pull request reviews</h2><p>Configure one repository with a review token and a GitHub Actions workflow.</p></div>
      <span className={`pr-status${ready && integration?.lastUsedAt ? ' pr-status-active' : ''}`}>{status}</span>
    </div>
    {error && <div className="github-error" role="alert">{error}</div>}
    {notice && <div className="pr-notice" role="status">{notice}</div>}
    {!ready ? <div className="github-state">
      {busy ? <span role="status">Loading automatic review settings…</span> : <button type="button" className="github-secondary" onClick={refresh}>Retry loading settings</button>}
    </div> : <>
      <div className="pr-overview">
        <div className="pr-status-card">
          <span>Repository</span>
          <strong>{integration?.repository || 'None configured'}</strong>
          <small>{integration?.lastUsedAt ? `Last successful file review: ${dateLabel(integration.lastUsedAt)}` : integration ? 'Waiting for the first successful workflow review.' : 'Create a repository-scoped token to start.'}</small>
        </div>
        {allowance && <div className="pr-status-card">
          <span>Automatic file reviews remaining today</span>
          <strong className="pr-quota-value">{allowance.remaining} <small>/ {allowance.limit}</small></strong>
          <div className="pr-quota-track" aria-hidden="true"><span style={{width:`${allowance.limit ? Math.min(100,Math.max(0,allowance.remaining/allowance.limit*100)) : 0}%`}} /></div>
          <small>{allowance.maxFilesPerRun} files per PR · {allowance.maxFileCharacters.toLocaleString()} characters and {allowance.maxFileLines} lines per file · UTC reset</small>
        </div>}
      </div>
      <div className="pr-step">
        <div className="pr-step-number" aria-hidden="true">1</div>
        <div className="pr-step-body">
          <h3>{integration ? 'Manage your review token' : 'Create a review token'}</h3>
          <p>The token is scoped to one repository. It is not your GitHub password or personal access token.</p>
          <form className="pr-connect-form" onSubmit={submit}>
            <label htmlFor="pr-repository">GitHub repository</label>
            <input id="pr-repository" value={repository} onChange={event => { setRepository(event.target.value); setConsentFor(''); }} placeholder="owner/repository or GitHub URL" aria-describedby="pr-repo-hint" required disabled={busy || Boolean(pending)} autoComplete="off" spellCheck={false} />
            <p id="pr-repo-hint" className="github-help">{repository.trim() && !normalized ? 'Enter a valid repository root, not a branch or file URL.' : 'Use a repository you are authorized to connect.'}</p>
            <label className="pr-consent">
              <input type="checkbox" checked={consent} onChange={event => setConsentFor(event.target.checked ? normalized?.repository || '' : '')} required disabled={busy || !normalized || Boolean(pending)} />
              <span>I am authorized to send this repository's changed source files to the review service and its configured AI provider. Avoid code containing secrets.</span>
            </label>
            <div className="pr-actions">
              <button className={integration?'github-secondary':'github-primary'} disabled={busy || !consent || !normalized || Boolean(pending)} type="submit">
                {integration ? 'Replace review token' : 'Create review token'}
              </button>
              {integration && <button type="button" className="pr-danger" disabled={busy || Boolean(pending)} onClick={() => setPending({kind:'revoke'})}>Revoke token</button>}
            </div>
          </form>
          {issued && <div className="pr-secret">
            <strong>New token — shown only on this page</strong>
            <p>Copy it into a GitHub Actions repository secret. Never commit or share the token.</p>
            <div className="pr-token-row">
              <input ref={tokenField} aria-label="Automatic review token" type={visible ? 'text' : 'password'} value={issued.value} readOnly autoComplete="off" spellCheck={false} onFocus={event => event.target.select()} />
              <button type="button" className="github-secondary" onClick={() => setVisible(old => !old)} aria-pressed={visible}>{visible ? 'Hide token' : 'Show token'}</button>
              <button type="button" className="github-primary" onClick={copyToken}>{copied ? 'Copied' : 'Copy token'}</button>
            </div>
            <button type="button" className="github-text-button" disabled={Boolean(pending) || busy} onClick={() => setPending({kind:'discard'})}>Discard token from this page</button>
          </div>}
          {pending && <div className="pr-confirm" role="group" aria-label="Confirm token action">
            <p>{confirmText}</p>
            <div className="pr-actions">
              <button type="button" className="github-secondary" ref={cancelRef} onClick={() => setPending(null)}>Cancel</button>
              <button type="button" className="pr-danger" onClick={() => pending.kind === 'replace' ? createToken(pending.repository) : pending.kind === 'revoke' ? revoke() : discardToken()}>
                {pending.kind === 'replace' ? 'Replace token' : pending.kind === 'revoke' ? 'Revoke access' : 'Discard visible token'}
              </button>
            </div>
          </div>}
        </div>
      </div>
      <div className="pr-step">
        <div className="pr-step-number" aria-hidden="true">2</div>
        <div className="pr-step-body"><h3>Add the GitHub Actions secret</h3><p>In the repository, open Settings → Secrets and variables → Actions. Create a new repository secret with this exact name and paste the generated token as its value.</p>
          <div className="pr-code-row"><code>{SECRET_NAME}</code><button type="button" className="github-secondary" onClick={copySecretName}>Copy secret name</button></div>
          {repoUrl && <a className="github-secondary" href={`${repoUrl}/settings/secrets/actions`} target="_blank" rel="noreferrer">Open Actions secrets ↗</a>}
        </div>
      </div>
      <div className="pr-step">
        <div className="pr-step-number" aria-hidden="true">3</div>
        <div className="pr-step-body"><h3>Install the workflow</h3><p>Download the workflow file and commit it to the repository's default branch at:</p>
          <div className="pr-code-row"><code>{WORKFLOW_PATH}</code></div>
          <div className="pr-actions"><a className="github-secondary" href="/ai-code-review.yml" download="ai-code-review.yml">Download workflow</a>{repoUrl && <a className="github-text-link" href={repoUrl} target="_blank" rel="noreferrer">Open repository ↗</a>}</div>
        </div>
      </div>
      <div className="pr-step">
        <div className="pr-step-number" aria-hidden="true">4</div>
        <div className="pr-step-body"><h3>Test a pull request</h3><p>Open or update a non-draft pull request from a branch in the same repository. Find the review in the PR and check the Actions run. Refresh status after the workflow completes.</p>
          <div className="pr-actions">{repoUrl && <a className="github-secondary" href={`${repoUrl}/actions`} target="_blank" rel="noreferrer">Open Actions ↗</a>}<button type="button" className="github-secondary" disabled={busy} onClick={refresh}>{busy?'Please wait…':'Refresh status'}</button></div>
          <p className="github-help">A received review confirms a successful request in the past, not that a workflow is currently installed or running.</p>
        </div>
      </div>
      <details className="pr-limits"><summary>Review limits and privacy</summary><p>Only supported changed files are reviewed. Fork PRs, oversized files and generated content are skipped. Review tokens are revocable; source is sent to the configured review service and AI provider. Automatic reviews do not appear in app History. Findings are advisory and do not approve, block, or merge pull requests.</p></details>
    </>}
  </section>;
}
