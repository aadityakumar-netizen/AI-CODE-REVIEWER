const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

async function request(path, options = {}) {
  const token = localStorage.getItem('authToken');

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      redirect: 'error',
      cache: 'no-store',
      headers,
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 413 && !data?.message) {
      throw new Error('The request is too large. Try reviewing a smaller section.');
    }
    if (response.status === 504 && !data?.message) {
      throw new Error('The request timed out. Try again or review a smaller section.');
    }
    throw new Error(
      data?.message || `Request failed with status ${response.status}`
    );
  }

  return data;
}

export async function checkHealth({ signal } = {}) {
  const response = await fetch(`${API_BASE_URL}/health`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Service unavailable');
  const data = await response.json();
  if (data?.success !== true) throw new Error('Invalid health response');
  return data;
}

export default request;
