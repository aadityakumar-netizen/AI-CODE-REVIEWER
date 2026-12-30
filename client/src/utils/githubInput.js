// Canonicalize repository roots only. Never forward a user-supplied URL
// to the repository API or permit GitHub login credentials in an input.
export function normalizeGitHubRepository(value) {
  if (typeof value !== 'string' || value.length > 512) return null;
  let name = value.trim();
  const rootUrl = name.match(/^(?:https:\/\/)?github\.com\/([^?#]+)(?:[?#].*)?$/i);
  if (rootUrl) name = rootUrl[1];
  name = name.replace(/\/$/, '').replace(/\.git$/i, '');
  if (!/^[a-z\d](?:[a-z\d-]{0,38})\/[a-z\d_.-]{1,100}$/i.test(name) || /\/(?:\.|\.\.)$/.test(name)) return null;
  const repository = name.toLowerCase();
  return { repository, url: 'https://github.com/' + repository };
}

const FILE_LANGUAGES = { js:'javascript', jsx:'javascript', ts:'typescript', tsx:'typescript', py:'python', java:'java', go:'go', cpp:'c++', cc:'c++', c:'c++', h:'c++', hpp:'c++' };

export function repositoryFileLanguage(path) {
  const extension = typeof path === 'string' ? path.match(/\.([^./]+)$/)?.[1]?.toLowerCase() : '';
  return Object.hasOwn(FILE_LANGUAGES, extension) ? FILE_LANGUAGES[extension] : null;
}

export function filterRepositoryFiles(files, query, language) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return files.filter(file => {
    const detected = repositoryFileLanguage(file.path);
    return detected && typeof file.content === 'string' &&
      (language === 'all' || language === detected) &&
      terms.every(term => file.path.toLowerCase().includes(term));
  });
}

export const PREVIEW_LINES = 24;
export const PREVIEW_CHARACTERS = 3000;
export function previewSource(source = '') {
  const lines = source.split(/\r\n?|\n/);
  const text = lines.slice(0, PREVIEW_LINES).join('\n').slice(0, PREVIEW_CHARACTERS);
  return { text, lineCount: lines.length, truncated: lines.length > PREVIEW_LINES || lines.slice(0, PREVIEW_LINES).join('\n').length > PREVIEW_CHARACTERS };
}

// Only known in-app routes can be resumed after login or registration.
export function authDestination(value) {
  if (typeof value !== 'string' || value.length > 2048) return '/';
  const [path] = value.split(/[?#]/);
  return ['/', '/review', '/github', '/dashboard', '/history', '/history/compare', '/vscode'].includes(path) ? value : '/';
}

export function githubTab(value) {
  return value === 'automatic' ? 'automatic' : 'manual';
}
