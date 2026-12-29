'use strict';

const API_BASE = 'https://ai-code-reviewer-api-three.vercel.app/api';
const WEBSITE = 'https://ai-code-reviewer-beta-five.vercel.app';

class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
const errorMessages = {
  400: 'The request was not accepted. Check your input and try again.',
  401: 'Sign in again with your AI Code Reviewer account.',
  403: 'Access denied by the review service.',
  413: 'This code is too large. Review a smaller selection.',
  422: 'The review service could not recognize this source as the selected language. Check the editor language or select a smaller section.',
  429: 'The review service has reached its usage limit. Please try again later.',
  502: 'The AI service could not complete the review. Please try again.',
  503: 'The review service is temporarily unavailable.',
  504: 'The review timed out. Try reviewing a smaller selection.',
};

async function request(path, body, token, signal, fetcher = globalThis.fetch, timeoutMs = 210000) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  try {
    response = await fetcher(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
      redirect: 'error', // Never forward a password or JWT to another origin.
      signal: combined,
    });
    if (!response.ok) throw new ApiError(errorMessages[response.status] || 'The review service returned an error.', response.status);
    const json = await response.json();
    if (!json || json.success !== true || !json.data || typeof json.data !== 'object') {
      throw new ApiError('The review service returned an invalid response.');
    }
    return json.data;
  } catch (error) {
    if (signal?.aborted) throw new ApiError('Cancelled locally. An already submitted review may still finish on the server.', -1);
    if (timeout.aborted) throw new ApiError(errorMessages[504], 504);
    if (error instanceof ApiError) throw error;
    // Do not expose response bodies, credentials, code, or raw network errors.
    throw new ApiError('Could not reach AI Code Reviewer. Check your connection and try again.');
  }
}

function login(email, password, fetcher) {
  return request('/auth/login', { email, password }, null, null, fetcher, 30000);
}

function review(language, sourceCode, token, signal, fetcher) {
  return request('/reviews', { language, sourceCode }, token, signal, fetcher);
}

module.exports = { API_BASE, WEBSITE, ApiError, login, review };
