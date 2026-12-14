/**
 * Session state of console-web (ADR 0022 §2/§8).
 *
 * In-memory only: the HttpOnly `__Host-` cookie is not readable from JS, and no
 * token is written to localStorage, sessionStorage, IndexedDB, or a URL. A
 * reload therefore starts at `GET /api/session` again, which is the only
 * authoritative source for actor, roles, and the CSRF token.
 *
 * The client TTL only decides when the gate re-checks; the server expires.
 */

/** Mirrors CONSOLE_SESSION_TTL_MS in src/console-api/auth.ts. */
export const SESSION_TTL_MS = 15 * 60 * 1000;

/** Same role list the API authorizes against (ADR 0022 §2). */
export const AUTHZ_ROLES = Object.freeze([
  'viewer',
  'author',
  'reviewer',
  'approver',
  'publisher',
  'admin',
]);

const CSRF_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;

/**
 * Validate a `GET /api/session` body. Unknown roles are dropped instead of
 * trusted, so a tampered response cannot widen the UI's role list.
 *
 * @param {unknown} body
 * @param {number} [now]
 * @returns {{ actor: string, roles: string[], csrfToken: string, receivedAt: number, expiresAt: number } | null}
 */
export function parseSessionBody(body, now = Date.now()) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;
  const { actor, roles, csrfToken } = /** @type {Record<string, unknown>} */ (body);
  if (typeof actor !== 'string' || !ACTOR_PATTERN.test(actor)) return null;
  if (!Array.isArray(roles)) return null;
  if (typeof csrfToken !== 'string' || !CSRF_PATTERN.test(csrfToken)) return null;
  return {
    actor,
    roles: roles.filter(
      (role, index) => typeof role === 'string' && AUTHZ_ROLES.includes(role) && roles.indexOf(role) === index,
    ),
    csrfToken,
    receivedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
}

/**
 * Fail closed: a missing session or a non-numeric expiry counts as expired.
 *
 * @param {{ expiresAt?: unknown } | null | undefined} session
 * @param {number} [now]
 */
export function isSessionExpired(session, now = Date.now()) {
  const expiresAt = session?.expiresAt;
  return typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now;
}

/**
 * Closure-scoped holder: one instance per page, never serialized.
 *
 * @returns {{
 *   get: () => ReturnType<typeof parseSessionBody>,
 *   set: (session: ReturnType<typeof parseSessionBody>) => void,
 *   clear: () => void,
 *   csrfToken: () => string | null,
 *   expired: (now?: number) => boolean,
 * }}
 */
export function createSessionStore() {
  /** @type {ReturnType<typeof parseSessionBody>} */
  let current = null;
  return {
    get: () => current,
    set(session) {
      current = session;
    },
    clear() {
      current = null;
    },
    csrfToken: () => (current ? current.csrfToken : null),
    expired: (now = Date.now()) => current !== null && isSessionExpired(current, now),
  };
}
