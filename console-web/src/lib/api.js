/**
 * HTTP boundary of console-web (ADR 0022 §2/§6).
 *
 * Same-origin only: the static build runs behind the reverse proxy next to
 * console-api, so every path is relative and no CORS or absolute API host is
 * needed. Every response is reduced to a fixed outcome — no body text, header,
 * or server message is passed on to the UI.
 */
import { csrfHeaders } from './csrf.js';
import { parseSessionBody } from './session-store.js';

export const API_ROUTES = Object.freeze({
  session: '/api/session',
  login: '/api/auth/login',
  logout: '/api/auth/logout',
});

/** Login is a full-page redirect into the OIDC flow; no JS token handling. */
export const LOGIN_URL = API_ROUTES.login;

const JSON_HEADERS = Object.freeze({ accept: 'application/json' });

/** @param {Response} response */
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Read the bootstrap view: actor, roles, and the in-memory CSRF token.
 *
 * @param {typeof fetch} [fetchImpl]
 * @param {number} [now]
 * @returns {Promise<{ ok: true, session: NonNullable<ReturnType<typeof parseSessionBody>> }
 *   | { ok: false, status: number, reason: string }>}
 */
export async function fetchSession(fetchImpl = fetch, now = Date.now()) {
  let response;
  try {
    response = await fetchImpl(API_ROUTES.session, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: JSON_HEADERS,
    });
  } catch {
    return { ok: false, status: 0, reason: 'network-error' };
  }
  // 401 is the normal "not logged in" answer, not an error case for the UI.
  if (response.status === 401) return { ok: false, status: 401, reason: 'unauthenticated' };
  if (!response.ok) return { ok: false, status: response.status, reason: 'http-error' };
  const session = parseSessionBody(await readJson(response), now);
  return session ? { ok: true, session } : { ok: false, status: response.status, reason: 'invalid-session' };
}

/**
 * Revoke the session. The cookie is cleared by the API; this client forgets the
 * CSRF token with it.
 *
 * @param {unknown} csrfToken
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ ok: boolean, status: number, reason?: string }>}
 */
export async function logout(csrfToken, fetchImpl = fetch) {
  const headers = { ...JSON_HEADERS, ...csrfHeaders(csrfToken) };
  try {
    // Body-less POST: the API's logout route reads no JSON.
    const response = await fetchImpl(API_ROUTES.logout, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
    });
    return response.ok
      ? { ok: true, status: response.status }
      : { ok: false, status: response.status, reason: 'http-error' };
  } catch {
    return { ok: false, status: 0, reason: 'network-error' };
  }
}
