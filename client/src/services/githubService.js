import request from './api';

export function getGitHubRepository(url, signal) {
  return request(`/github/repository?url=${encodeURIComponent(url)}`, { signal, cache: 'no-store' });
}

export function getPrIntegration(signal) {
  return request('/github/automation', { signal, cache: 'no-store' });
}
export function createPrIntegration(repository) {
  return request('/github/automation', { method:'POST', body:JSON.stringify({ repository, consent:true }), cache:'no-store' });
}
export function revokePrIntegration() {
  return request('/github/automation', { method:'DELETE', cache:'no-store' });
}
