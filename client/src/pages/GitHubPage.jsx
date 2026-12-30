import LoadingState from '../components/LoadingState';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getGitHubRepository } from '../services/githubService';
import { useAuth } from '../context/AuthContext';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import { normalizeGitHubRepository, filterRepositoryFiles, repositoryFileLanguage, previewSource, githubTab } from '../utils/githubInput';
import PrAutomation from '../components/PrAutomation';
import './GitHubPage.css';

function RepositoryImport({ onAutomate }) {
  const [input, setInput] = useState('');
  const [repo, setRepo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('all');
  const [selectedPath, setSelectedPath] = useState('');
  const requestRef = useRef(null);
  const navigate = useNavigate();
  const normalized = normalizeGitHubRepository(input);

  useEffect(() => () => requestRef.current?.abort(), []);

  async function load(event) {
    event.preventDefault();
    if (requestRef.current) return;
    if (!normalized) {
      setError('Enter a repository root such as owner/repository or https://github.com/owner/repository.');
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError('');
    setRepo(null);
    setQuery('');
    setLanguage('all');
    setSelectedPath('');
    try {
      const r = await getGitHubRepository(normalized.url, controller.signal);
      if (!controller.signal.aborted) {
        setRepo({ ...r.data, normalized });
        setInput(normalized.repository);
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Could not fetch this repository.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      requestRef.current = null;
    }
  }

  const files = Array.isArray(repo?.files) ? repo.files : [];
  const matched = filterRepositoryFiles(files, query, language);
  const selected = matched.find(file => file.path === selectedPath) || matched[0];
  const preview = selected ? previewSource(selected.content) : null;

  function reviewFile(file) {
    // Import as a draft only; reviewing still requires a separate explicit action.
    const fileLanguage = repositoryFileLanguage(file.path);
    if (!fileLanguage) return;
    navigate('/review', { state: { language: fileLanguage, sourceCode: file.content, githubFile: file.path, githubRepository: repo.normalized.repository } });
  }

  return <section className="github-panel" aria-labelledby="manual-heading">
    <div className="github-panel-heading">
      <div><h2 id="manual-heading">Import a public repository</h2><p>Choose a supported source file and open it in the review editor.</p></div>
    </div>
    <form className="github-form" onSubmit={load}>
      <label htmlFor="repository-input">GitHub repository</label>
      <div className="github-input-row">
        <input id="repository-input" value={input} onChange={e => { setInput(e.target.value); setError(''); }} placeholder="owner/repository or GitHub URL" disabled={loading} aria-describedby="repository-hint" autoComplete="off" spellCheck={false} required />
        <button className="github-primary" type="submit" disabled={loading || !input.trim()}>{loading ? 'Fetching…' : 'Fetch repository'}</button>
      </div>
      <p id="repository-hint" className="github-help">Public repositories only. Paste the repository root, not a file or branch URL.</p>
    </form>
    {error && <div className="github-error" role="alert">{error}<p>Check the repository name or try again. Private repositories cannot be imported here.</p></div>}
    {loading && <LoadingState label="Fetching supported source files from GitHub…" />}
    {!repo && !loading && !error && <div className="github-state">
      <h3>Choose a repository to get started</h3>
      <p>We fetch up to 12 supported files from its default branch. Select one to preview, then open it in the editor. Importing does not run an AI review.</p>
    </div>}
    {repo && <section className="repo-card" aria-label="Repository files">
      <div className="repo-heading">
        <div><h3><a href={repo.normalized.url} target="_blank" rel="noreferrer">{repo.name || repo.normalized.repository} ↗</a></h3><p>{repo.description || 'No repository description.'}</p></div>
        <div className="repo-heading-actions"><span className="github-chip">{repo.branch || 'Default branch'}</span><button type="button" className="github-secondary" onClick={() => onAutomate(repo.normalized.repository)}>Set up PR reviews</button></div>
      </div>
      <p className="repo-note">{files.length} {files.length === 1 ? 'file' : 'files'} returned · up to 12 supported files of 70,000 bytes each are fetched; oversized files and common build/dependency directories are skipped. This is not a full repository scan.</p>
      {files.length ? <>
        <div className="repo-filters">
          <label>Search files<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. src/App" /></label>
          <label>Language<select aria-label="File language" value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="all">All languages</option>{Object.entries(LANGUAGE_LABELS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        <div className="repo-browser">
          <div className="repo-list">
            <div className="repo-list-heading"><strong>Source files</strong><span role="status">{matched.length} of {files.length}</span></div>
            {matched.length ? <div className="repo-files">{matched.map(file =>
              <button key={file.path} type="button" aria-pressed={selected?.path === file.path} onClick={() => setSelectedPath(file.path)}>
                <span>{file.path}</span><small>{LANGUAGE_LABELS[repositoryFileLanguage(file.path)]}</small>
              </button>)}</div> : <div className="github-state github-small-state"><p>No matching files.</p><button type="button" className="github-secondary" onClick={() => { setQuery(''); setLanguage('all'); }}>Clear filters</button></div>}
          </div>
          <div className="repo-preview">
            {selected ? <>
              <div className="repo-preview-heading"><div><strong title={selected.path}>{selected.path}</strong><small>{LANGUAGE_LABELS[repositoryFileLanguage(selected.path)]} · {preview.lineCount} {preview.lineCount === 1 ? 'line' : 'lines'} returned</small></div><button type="button" className="github-primary" onClick={() => reviewFile(selected)}>Open in editor</button></div>
              <pre aria-label="Source code preview" tabIndex={0}><code>{preview.text || '(Empty file)'}</code></pre>
              <p className="github-help">{preview.truncated ? 'Preview shortened. Open in the editor to see all returned code.' : 'Read-only preview. No code is sent to the AI provider until you submit a review.'}</p>
            </> : <div className="github-state github-small-state"><p>Choose a matching file to preview.</p></div>}
          </div>
        </div>
      </> : <div className="github-state"><h3>No source files returned</h3><p>Try a different public repository with supported source files.</p></div>}
    </section>}
  </section>;
}

function GuestIntegration({ tab }) {
  const from = tab === 'automatic' ? '/github?view=automatic' : '/github';
  return <section className="github-panel github-guest">
    <h2>{tab === 'manual' ? 'Review a file from GitHub' : 'Review pull requests automatically'}</h2>
    <p>{tab === 'manual' ? 'Fetch public repository files, inspect a preview, and run a review when you are ready.' : 'Create a repository-scoped review token, add it as a GitHub Actions secret, and install the workflow. Findings are posted in GitHub without modifying your source files.'}</p>
    <div className="github-guest-actions">
      <Link to="/login" state={{ from }} className="github-primary">Sign in to continue</Link>
      <Link to="/register" state={{ from }} className="github-secondary">Create account</Link>
      <Link to="/review" className="github-text-link">Try a guest review</Link>
    </div>
    <p className="github-help">GitHub integrations require an AI Code Reviewer account. No GitHub password is needed.</p>
  </section>;
}

function GitHubPage() {
  const { user, authLoading } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = githubTab(params.get('view'));
  const [automationRepo, setAutomationRepo] = useState('');
  const [automationVisited, setAutomationVisited] = useState(tab === 'automatic');
  const tabs = useRef({});
  // Keep both panels mounted when signed in so switching tabs does not
  // discard fetched files, unsaved setup, or a newly issued token.
  function selectTab(next, focus = false) {
    if (next === 'automatic') setAutomationVisited(true);
    setParams(next === 'automatic' ? { view: 'automatic' } : {});
    if (focus) tabs.current[next]?.focus();
  }

  function handleTabKey(event) {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'manual' : event.key === 'End' ? 'automatic' : tab === 'manual' ? 'automatic' : 'manual';
    selectTab(next, true);
  }

  function automate(repository) {
    setAutomationRepo(repository);
    selectTab('automatic');
    requestAnimationFrame(() => tabs.current.automatic?.focus());
  }

  return <div className="github-page">
    <header className="github-page-header"><h1>GitHub reviews</h1><p>Import code for a manual review or connect a repository for automatic pull request feedback.</p></header>
    <div className="github-tabs" role="tablist" aria-label="GitHub review methods" onKeyDown={handleTabKey}>
      {[['manual','Manual import'],['automatic','Automatic PR reviews']].map(([key,label]) =>
        <button key={key} ref={node => { tabs.current[key] = node; }} type="button" role="tab" id={`github-tab-${key}`} aria-controls={`github-panel-${key}`}
          aria-selected={tab===key} tabIndex={tab===key?0:-1} onClick={() => selectTab(key)}>{label}</button>)}
    </div>
    {authLoading ? <div className="github-state" role="status">Checking your session…</div> : <>
      <div role="tabpanel" id="github-panel-manual" aria-labelledby="github-tab-manual" hidden={tab!=='manual'}>
        {user ? <RepositoryImport onAutomate={automate} /> : <GuestIntegration tab="manual" />}
      </div>
      <div role="tabpanel" id="github-panel-automatic" aria-labelledby="github-tab-automatic" hidden={tab!=='automatic'}>
        {user ? (automationVisited || tab === 'automatic') && <PrAutomation repository={automationRepo} setRepository={setAutomationRepo} /> : <GuestIntegration tab="automatic" />}
      </div>
    </>}
  </div>;
}
export default GitHubPage;
