/**
 * Cookie session store of the console API (ADR 0022 §2/§8): an in-memory map
 * from a random session ID to the server-side `ConsoleSession`.
 *
 * The cookie is `__Host-`-prefixed (browser-enforced `Path=/`, `Secure`, no
 * `Domain`), `HttpOnly`, `Secure`, and `SameSite=Strict`. It carries only the
 * 32-byte random ID; subject, roles, and the CSRF token stay in this process,
 * so nothing in the cookie is identity or content. Login always issues a new
 * ID; re-authentication with a different role set rotates the ID and the CSRF
 * token, so neither survives a privilege change. Logout and the TTL revoke.
 */
import { randomBytes } from 'node:crypto';

import {
  CONSOLE_SESSION_TTL_MS,
  isSessionExpired,
  sessionFromClaims,
  type ConsoleSession,
} from './auth';

export const SESSION_COOKIE_NAME = '__Host-pg_console_session';
export const SESSION_MAX_AGE_SECONDS = Math.floor(CONSOLE_SESSION_TTL_MS / 1000);

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_SESSIONS = 1000;
const COOKIE_ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Strict';

export interface StoredSession {
  /** Cookie value; only ever leaves the process in a Set-Cookie header. */
  id: string;
  session: ConsoleSession;
}

export interface SessionStore {
  /** Fresh login: always a new ID and CSRF token. */
  issue(claims: unknown, now?: number): StoredSession | null;
  /** Re-authentication of the same subject; a role change rotates ID and token. */
  rotate(id: string | undefined, claims: unknown, now?: number): StoredSession | null;
  /** Logout. */
  revoke(id: string | undefined): void;
  /** Live session for a cookie value, otherwise null. */
  resolve(id: string | undefined, now?: number): StoredSession | null;
  size(): number;
}

function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

/** Sets ignore order and duplicates; a role set is compared as a set. */
function sameRoles(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const expected = new Set(b);
  return a.every((role) => expected.has(role));
}

export function createSessionStore(): SessionStore {
  const sessions = new Map<string, ConsoleSession>();

  const dropExpired = (now: number): void => {
    for (const [id, session] of sessions) if (isSessionExpired(session, now)) sessions.delete(id);
  };

  const store = (session: ConsoleSession, now: number): StoredSession | null => {
    if (sessions.size >= MAX_SESSIONS) {
      dropExpired(now);
      // Bounded and fail closed: refuse a new login instead of evicting a live
      // session, so a login flood cannot log an operator out mid-review.
      if (sessions.size >= MAX_SESSIONS) return null;
    }
    const id = randomBytes(32).toString('base64url');
    sessions.set(id, session);
    return { id, session };
  };

  return {
    issue(claims, now = Date.now()) {
      const session = sessionFromClaims(claims, now);
      return session ? store(session, now) : null;
    },

    rotate(id, claims, now = Date.now()) {
      if (!isSessionId(id)) return null;
      const current = sessions.get(id);
      if (!current || isSessionExpired(current, now)) {
        sessions.delete(id);
        return null;
      }
      const next = sessionFromClaims(claims, now);
      if (!next || next.actor.id !== current.actor.id) return null;

      if (sameRoles(current.actor.roles, next.actor.roles)) {
        // Same privileges: keep ID and CSRF token, only extend the expiry.
        sessions.set(id, { ...current, expiresAt: next.expiresAt });
        return { id, session: sessions.get(id) as ConsoleSession };
      }

      // Privilege change: the old cookie and token must not survive it.
      sessions.delete(id);
      return store(next, now);
    },

    revoke(id) {
      if (isSessionId(id)) sessions.delete(id);
    },

    resolve(id, now = Date.now()) {
      if (!isSessionId(id)) return null;
      const session = sessions.get(id);
      if (!session) return null;
      if (isSessionExpired(session, now)) {
        sessions.delete(id);
        return null;
      }
      return { id, session };
    },

    size: () => sessions.size,
  };
}

/** First session cookie of a Cookie header; malformed values are dropped. */
export function readSessionCookie(cookieHeader: unknown): string | undefined {
  if (typeof cookieHeader !== 'string' || cookieHeader.length === 0) return undefined;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== SESSION_COOKIE_NAME) continue;
    const value = part.slice(separator + 1).trim();
    return isSessionId(value) ? value : undefined;
  }
  return undefined;
}

export function sessionCookie(id: string): string {
  return `${SESSION_COOKIE_NAME}=${id}; ${COOKIE_ATTRIBUTES}; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`;
}
