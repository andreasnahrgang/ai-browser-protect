/**
 * Authentication boundary of the console API (ADR 0022 §2): an injected
 * authenticator turns a verified OIDC claim object into a console session.
 *
 * There is deliberately no OIDC client here. The caller injects an
 * `Authenticator` that owns the Authorization Code + PKCE flow, signature
 * checking, and the exact `iss`/`aud` match; it returns a session or null.
 * Tests use a header-driven double. Roles come only from the verified group
 * claim and are filtered against the authz role list — an unknown group grants
 * nothing, so the request body can never widen the actor.
 *
 * The session carries a random per-session CSRF token and a short expiry. The
 * token is returned by this module and never derived from the subject, so two
 * sessions for the same person differ.
 */
import { randomBytes } from 'node:crypto';
import type * as http from 'node:http';

import { AUTHZ_ROLES, type AuthzActor, type AuthzRole } from '../console-core/authz';

export const CONSOLE_SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_GROUPS = 32;
const ROLE_SET: ReadonlySet<string> = new Set(AUTHZ_ROLES);

/**
 * Same pattern the lifecycle ledger uses for actors: an OIDC subject that does
 * not match is rejected instead of stored, so ledger and authz stay aligned.
 */
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/;

/** Server-side session. The cookie carries only the ID; these fields stay here. */
export interface ConsoleSession {
  actor: AuthzActor;
  csrfToken: string;
  expiresAt: number;
}

export interface Authenticator {
  /**
   * Resolve the session for a request: verify the OIDC login/cookie and return
   * the stored session. Null means unauthenticated.
   */
  authenticate(req: http.IncomingMessage): ConsoleSession | null | Promise<ConsoleSession | null>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function rolesFromGroups(groups: unknown): AuthzRole[] {
  if (!Array.isArray(groups)) return [];
  const roles: AuthzRole[] = [];
  for (const group of groups.slice(0, MAX_GROUPS)) {
    if (typeof group === 'string' && ROLE_SET.has(group) && !roles.includes(group as AuthzRole)) {
      roles.push(group as AuthzRole);
    }
  }
  return roles;
}

/**
 * Map a verified OIDC claim object to a session. Returns null when the subject
 * is missing or malformed; a session without a known role is still returned,
 * because "authenticated but unauthorized" is a 403, not a 401.
 */
export function sessionFromClaims(claims: unknown, now = Date.now()): ConsoleSession | null {
  if (!isRecord(claims)) return null;
  const sub = claims.sub;
  if (typeof sub !== 'string' || !ACTOR_PATTERN.test(sub)) return null;
  return {
    actor: { id: sub, roles: rolesFromGroups(claims.groups) },
    csrfToken: randomBytes(32).toString('base64url'),
    expiresAt: now + CONSOLE_SESSION_TTL_MS,
  };
}

/** Fail closed: a missing or non-numeric expiry counts as expired. */
export function isSessionExpired(session: ConsoleSession, now = Date.now()): boolean {
  return !Number.isFinite(session.expiresAt) || session.expiresAt <= now;
}
