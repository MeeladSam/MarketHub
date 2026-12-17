const RAW_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';
const BASE_URL = String(RAW_BASE).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = network failure
  }
}

/** A malformed id (400) and an unknown resource (404) both mean "this page doesn't exist". */
export const isNotFoundError = (error) =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

/**
 * GET helper. Resolves with the API's `data` field.
 * Throws ApiError for HTTP errors, unexpected bodies and network failures.
 * AbortError is re-thrown untouched so callers can ignore cancelled requests.
 */
export async function apiGet(path, { params, signal } = {}) {
  const url = new URL(path, BASE_URL || window.location.origin);
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });

  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, 'Unable to reach the server. Check your connection and try again.');
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON body: handled below.
  }

  if (!response.ok || !body || body.success !== true) {
    throw new ApiError(response.status, body?.message ?? 'The server returned an unexpected response.');
  }
  return body.data;
}