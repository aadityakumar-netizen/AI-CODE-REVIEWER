const { reserveOperation } = require('../middleware/rateLimiters');
const PublicError = require('../middleware/publicError');
const { normalizeRepository } = require('../services/prReviewPolicy');

const ALLOWED_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.cpp', '.cc', '.c', '.h', '.hpp']);
const IGNORE = /(^|\/)(node_modules|dist|build|coverage|vendor|\.git)(\/|$)/i;
const MAX_FILES = 12;
const MAX_FILE_SIZE = 70000;
const TREE_LIMIT = 8 * 1024 * 1024;
const REPO_LIMIT = 1024 * 1024;
const DEADLINE = 15000;

function parseRepoUrl(value) {
  if (typeof value !== 'string' || value.length > 300) return null;
  // Accept only a repository root, not arbitrary URLs, credentials or paths.
  const input = value.trim();
  if (!/^(?:https:\/\/github\.com\/)?[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,104}\/?$/i.test(input)) return null;
  const normalized = normalizeRepository(input);
  return normalized ? normalized.split('/') : null;
}

function validPath(path) {
  return typeof path === 'string' && path.length <= 1024 && !/[\u0000-\u001f\u007f\\]/u.test(path) &&
    !path.split('/').some(part => !part || part === '.' || part === '..');
}

async function boundedText(response, limit) {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > limit) {
    await response.body?.cancel().catch(() => {});
    throw new PublicError('GitHub returned a response that exceeds the import limit.', 502);
  }
  if (!response.body) throw new PublicError('GitHub returned an empty response.', 502);
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new PublicError('GitHub returned a response that exceeds the import limit.', 502);
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size).toString('utf8');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function githubRequest(url, limit, signal) {
  let response;
  try {
    response = await fetch(url, {
      signal, redirect: 'error',
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AI-Code-Reviewer' },
    });
  } catch {
    throw new PublicError('Could not reach GitHub. Please retry.', 502);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new PublicError('Public GitHub repository not found.', 404);
    if (response.status === 403 || response.status === 429) throw new PublicError('GitHub import is temporarily rate limited. Please retry later.', 429);
    throw new PublicError('GitHub could not complete the import. Please retry.', 502);
  }
  try {
    return JSON.parse(await boundedText(response, limit));
  } catch (error) {
    if (error instanceof PublicError) throw error;
    throw new PublicError('GitHub returned an invalid or incomplete response.', 502);
  }
}

async function getRepository(req, res, next) {
  const parsed = parseRepoUrl(req.query.url);
  if (!parsed) return next(new PublicError('Enter a valid public GitHub repository URL.', 400));
  if (!await reserveOperation(req, res, 'repository')) return;
  const [owner, name] = parsed.map(encodeURIComponent);
  const signal = AbortSignal.timeout(DEADLINE);
  try {
    const repo = await githubRequest('https://api.github.com/repos/' + owner + '/' + name, REPO_LIMIT, signal);
    if (!validPath(repo?.default_branch) || repo.default_branch.length > 256 || repo.private === true) {
      throw new PublicError('Only public repositories with a valid default branch can be imported.', 400);
    }
    const branch = encodeURIComponent(repo.default_branch);
    const tree = await githubRequest('https://api.github.com/repos/' + owner + '/' + name + '/git/trees/' + branch + '?recursive=1', TREE_LIMIT, signal);
    if (!Array.isArray(tree?.tree)) throw new PublicError('GitHub did not return a valid file list.', 502);
    const files = tree.tree.filter(x => x?.type === 'blob' && validPath(x.path) &&
      !IGNORE.test(x.path) && !x.path.split('/').some(part => part.startsWith('.')) &&
      ALLOWED_EXTENSIONS.has(x.path.slice(x.path.lastIndexOf('.')).toLowerCase()) &&
      Number.isSafeInteger(x.size) && x.size >= 0 && x.size <= MAX_FILE_SIZE).slice(0, MAX_FILES);
    const results = [];
    // Limit concurrent requests AND share a deadline across the entire import.
    for (let i = 0; i < files.length && !signal.aborted; i += 4) {
      const batch = await Promise.all(files.slice(i, i + 4).map(async file => {
        try {
          const url = 'https://raw.githubusercontent.com/' + owner + '/' + name + '/' + branch + '/' +
            file.path.split('/').map(encodeURIComponent).join('/');
          const raw = await fetch(url, { signal, redirect: 'error' });
          if (!raw.ok) { await raw.body?.cancel().catch(() => {}); return null; }
          return { path: file.path, content: await boundedText(raw, MAX_FILE_SIZE) };
        } catch { return null; }
      }));
      results.push(...batch.filter(Boolean));
    }
    if (files.length && !results.length) throw new PublicError('Could not retrieve the repository source files. Please retry.', 502);
    return res.json({ success: true, data: {
      name: repo.full_name, description: repo.description, branch: repo.default_branch, files: results,
      totalFiles: results.length, repositoryUrl: 'https://github.com/' + owner + '/' + name,
    } });
  } catch (error) {
    return next(error);
  }
}
module.exports = { getRepository, parseRepoUrl, boundedText };
