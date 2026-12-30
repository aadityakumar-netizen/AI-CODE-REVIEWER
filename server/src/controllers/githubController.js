const PublicError = require('../middleware/publicError');
const ALLOWED_EXTENSIONS = new Set(['.js','.jsx','.ts','.tsx','.py','.java','.go','.cpp','.cc','.c','.h','.hpp']);
const IGNORE = /(^|\/)(node_modules|dist|build|coverage|\.git)(\/|$)/i;
const MAX_FILES = 12;
const MAX_FILE_SIZE = 70000;

function parseRepoUrl(value){
  try {
    if (typeof value !== 'string' || value.length > 512) return null;
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password || url.port) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2 || !/^[a-z\d][a-z\d-]{0,38}$/i.test(parts[0]) || !/^[a-z\d_.-]{1,100}$/i.test(parts[1]) || ['.', '..'].includes(parts[1])) return null;
    return { owner: parts[0], repo: parts[1].replace(/\.git$/,'') };
  } catch { return null; }
}

async function githubRequest(url, signal){
  const response = await fetch(url, { redirect: 'error', signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AI-Code-Reviewer' } });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PublicError(response.status === 404 ? 'Public GitHub repository not found.' : 'GitHub is temporarily unavailable. Please retry.', response.status === 404 ? 404 : 502);
  }
  return data;
}

async function getRepository(req,res,next){
  try {
    const parsed = parseRepoUrl(req.query.url || '');
    const signal = AbortSignal.timeout(15000);
    if (!parsed) { return next(new PublicError('Enter a valid public GitHub repository URL.', 400)); }
    const repo = await githubRequest(`https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`, signal);
    const tree = await githubRequest(`https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`, signal);
    const files = (tree.tree || []).filter(x => x.type === 'blob' && !IGNORE.test(x.path) && ALLOWED_EXTENSIONS.has(x.path.slice(x.path.lastIndexOf('.')).toLowerCase()) && Number(x.size || 0) <= MAX_FILE_SIZE).slice(0,MAX_FILES);
    const results=[];
    for(const file of files){
      const raw = await fetch(`https://raw.githubusercontent.com/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/${encodeURIComponent(repo.default_branch)}/${file.path.split('/').map(encodeURIComponent).join('/')}`, { redirect: 'error', signal });
      if(!raw.ok) continue;
      const content = await raw.text();
      results.push({path:file.path,content:content.slice(0,MAX_FILE_SIZE)});
    }
    res.json({success:true,data:{name:repo.full_name,description:repo.description,branch:repo.default_branch,files:results,totalFiles:files.length,repositoryUrl:repo.html_url}});
  } catch(e){next(e instanceof PublicError ? e : new PublicError('GitHub could not complete the request. Please retry.', 502));}
}
module.exports={getRepository};
