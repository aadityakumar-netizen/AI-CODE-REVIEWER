import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGitHubRepository, repositoryFileLanguage, filterRepositoryFiles, previewSource, authDestination, githubTab } from '../src/utils/githubInput.js';

test('repository shorthand, root URLs, clone suffix, and tab query normalize to one safe URL', () => {
  const expected = { repository:'owner/repo', url:'https://github.com/owner/repo' };
  for (const value of ['Owner/Repo',' https://github.com/Owner/Repo/ ','github.com/Owner/Repo.git','https://github.com/owner/repo?tab=readme-ov-file#top']) {
    assert.deepEqual(normalizeGitHubRepository(value), expected, value);
  }
});
test('rejects off-site URLs, credentials, tree/blob paths, invalid repository names, and query tricks', () => {
  for (const value of ['https://example.com/owner/repo','https://github.com.evil.com/owner/repo','https://user:pass@github.com/owner/repo','https://github.com/owner/repo/tree/main','https://github.com/owner/repo/blob/main/a.js','owner/..','owner/.','https://github.com/owner/%2e%2e','owner/repo/extra','owner/repo?x=1','https://github.com:443/owner/repo','http://github.com/owner/repo','//github.com/owner/repo','']) {
    assert.equal(normalizeGitHubRepository(value),null,value);
  }
});
test('matches API-supported extensions and filters file paths by language and terms', () => {
  const files = [{path:'src/main.PY',content:'print(1)'},{path:'src/app.tsx',content:'const x = 1;'},{path:'README.md',content:'text'},{path:'lib/other.py',content:'x = 1'}];
  assert.equal(repositoryFileLanguage('src/main.PY'),'python');
  assert.equal(repositoryFileLanguage('src/thing.c'),'c++');
  assert.equal(repositoryFileLanguage('README.md'),null);
  assert.deepEqual(filterRepositoryFiles(files,' SRC main ','python').map(f=>f.path),['src/main.PY']);
  assert.deepEqual(filterRepositoryFiles(files,'','typescript').map(f=>f.path),['src/app.tsx']);
  assert.deepEqual(filterRepositoryFiles(files,'','all').map(f=>f.path),['src/main.PY','src/app.tsx','lib/other.py']);
});
test('preview is bounded while preserving full-file line count and short text', () => {
  assert.deepEqual(previewSource('x = 1\nprint(x)'),{text:'x = 1\nprint(x)',lineCount:2,truncated:false});
  assert.equal(previewSource('x\n'.repeat(50)).lineCount,51);
  assert.equal(previewSource('x\n'.repeat(50)).truncated,true);
  assert.equal(previewSource('x'.repeat(10000)).text.length,3000);
});
test('post-auth navigation permits known in-app destinations but rejects open redirects', () => {
  assert.equal(authDestination('/github?view=automatic'),'/github?view=automatic');
  assert.equal(authDestination('/history?review=123'),'/history?review=123');
  for (const value of ['//evil.com','https://evil.com','/github\\evil','/unknown',null]) assert.equal(authDestination(value),'/');
  assert.equal(githubTab('automatic'),'automatic');
  assert.equal(githubTab('invalid'),'manual');
});
