import request from './api';

export function createReview(data) {
  return request('/reviews', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function getReviews() {
  return request('/reviews');
}

export function getReviewAnalytics(filters, signal) {
  return request('/reviews/analytics?' + new URLSearchParams(filters).toString(), { cache: 'no-store', signal });
}

export function getReviewById(id) {
  return request(`/reviews/${id}`);
}

export function deleteReview(id) {
  return request(`/reviews/${id}`, {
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
