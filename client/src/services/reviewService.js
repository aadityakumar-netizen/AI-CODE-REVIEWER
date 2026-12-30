import request from './api';

export function createReview(data) {
  return request('/reviews', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function getHistoryPage(filters, page, limit, include, signal) {
  const params = new URLSearchParams({ ...filters, page, limit, ...(include ? { include } : {}) });
  return request('/reviews/history?' + params.toString(), { signal, cache: 'no-store' });
}

export function getReviewAnalytics(filters, signal) {
  return request('/reviews/analytics?' + new URLSearchParams(filters).toString(), { cache: 'no-store', signal });
}

export function getReviewById(id, signal) {
  return request(`/reviews/${encodeURIComponent(id)}`, { signal, cache: 'no-store' });
}

export function deleteReview(id) {
  return request(`/reviews/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function generateSuggestedCode(id) {
  return request(`/reviews/${encodeURIComponent(id)}/suggested-code`, { method: 'POST' });
}

export function getGuestAllowance() {
  return request('/guest-reviews/allowance', { cache: 'no-store' });
}

export function createGuestReview(data) {
  return request('/guest-reviews', {
    method: 'POST',
    body: JSON.stringify(data),
    cache: 'no-store',
  });
}
