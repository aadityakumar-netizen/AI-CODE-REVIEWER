import request from './api';
export function getGitHubRepository(url){ return request(`/github/repository?url=${encodeURIComponent(url)}`); }

export function getPrIntegration(){ return request('/github/automation'); }
export function createPrIntegration(repository){ return request('/github/automation', {method:'POST',body:JSON.stringify({repository,consent:true})}); }
export function revokePrIntegration(){ return request('/github/automation',{method:'DELETE'}); }
