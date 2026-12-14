/**
 * CSRF header for every state-changing request (ADR 0022 §8).
 *
 * The per-session token comes from `GET /api/session` and lives in memory. A
 * missing or malformed token produces no header at all: the request then fails
 * closed in the API instead of sending an empty credential.
 */

export const CSRF_HEADER = 'x-csrf-token';

const CSRF_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** @param {unknown} token */
export function isValidCsrfToken(token) {
  return typeof token === 'string' && CSRF_PATTERN.test(token);
}

/**
 * @param {unknown} token
 * @returns {Record<string, string>}
 */
export function csrfHeaders(token) {
  return isValidCsrfToken(token) ? { [CSRF_HEADER]: token } : {};
}
