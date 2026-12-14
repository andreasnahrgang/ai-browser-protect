import { CONSOLE_SESSION_TTL_MS } from '../../src/console-api/auth';
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  clearedSessionCookie,
  createSessionStore,
  readSessionCookie,
  sessionCookie,
} from '../../src/console-api/session';

const NOW = 1_800_000_000_000;
const SUBJECT = 'alice@example.com';

function claims(roles: string[] = ['viewer'], sub = SUBJECT) {
  return { sub, groups: roles };
}

function issue(store: ReturnType<typeof createSessionStore>, roles: string[] = ['viewer']) {
  const stored = store.issue(claims(roles), NOW);
  if (!stored) throw new Error('session could not be issued');
  return stored;
}

describe('console API cookie session store', () => {
  test('issues a random id and a per-session CSRF token', () => {
    const store = createSessionStore();
    const first = issue(store);
    const second = issue(store);

    expect(first.id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.id).not.toBe(second.id);
    expect(first.session.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.session.csrfToken).not.toBe(second.session.csrfToken);
    expect(first.session.actor).toEqual({ id: SUBJECT, roles: ['viewer'] });
    expect(first.session.expiresAt).toBe(NOW + CONSOLE_SESSION_TTL_MS);
    expect(store.size()).toBe(2);
  });

  test('rejects a malformed claim object instead of storing a session', () => {
    const store = createSessionStore();
    expect(store.issue({ sub: 'with space' }, NOW)).toBeNull();
    expect(store.issue(undefined, NOW)).toBeNull();
    expect(store.size()).toBe(0);
  });

  test('resolves a live session and drops it at the TTL', () => {
    const store = createSessionStore();
    const { id, session } = issue(store);

    expect(store.resolve(id, NOW)).toEqual({ id, session });
    expect(store.resolve(id, NOW + CONSOLE_SESSION_TTL_MS)).toBeNull();
    expect(store.size()).toBe(0);
    expect(store.resolve(id, NOW)).toBeNull();
  });

  test('ignores unknown, malformed, and missing ids', () => {
    const store = createSessionStore();
    expect(store.resolve(undefined, NOW)).toBeNull();
    expect(store.resolve('not-a-session-id', NOW)).toBeNull();
    expect(store.resolve('A'.repeat(43), NOW)).toBeNull();
    expect(store.rotate(undefined, claims(), NOW)).toBeNull();
    expect(() => store.revoke(undefined)).not.toThrow();
  });

  test('revokes one session on logout and leaves the others alone', () => {
    const store = createSessionStore();
    const first = issue(store);
    const second = issue(store);

    store.revoke(first.id);
    expect(store.resolve(first.id, NOW)).toBeNull();
    expect(store.resolve(second.id, NOW)).not.toBeNull();
    expect(store.size()).toBe(1);
  });

  test('keeps id and CSRF token when re-authentication has the same privileges', () => {
    const store = createSessionStore();
    const { id, session } = issue(store);

    const rotated = store.rotate(id, claims(['viewer']), NOW + 1000);
    expect(rotated?.id).toBe(id);
    expect(rotated?.session.csrfToken).toBe(session.csrfToken);
    expect(rotated?.session.expiresAt).toBe(NOW + 1000 + CONSOLE_SESSION_TTL_MS);
  });

  test('rotates id and CSRF token on a privilege change', () => {
    const store = createSessionStore();
    const { id, session } = issue(store);

    const rotated = store.rotate(id, claims(['viewer', 'approver']), NOW + 1000);
    expect(rotated).not.toBeNull();
    expect(rotated?.id).not.toBe(id);
    expect(rotated?.session.csrfToken).not.toBe(session.csrfToken);
    expect(rotated?.session.actor.roles).toEqual(['viewer', 'approver']);
    // The pre-change cookie and its token are dead.
    expect(store.resolve(id, NOW + 1000)).toBeNull();
    expect(store.resolve(rotated?.id, NOW + 1000)).not.toBeNull();
  });

  test('refuses to rotate into a different subject', () => {
    const store = createSessionStore();
    const { id } = issue(store);

    expect(store.rotate(id, claims(['viewer'], 'bob@example.com'), NOW)).toBeNull();
    expect(store.resolve(id, NOW)).not.toBeNull();
  });

  test('sets the hardened __Host- cookie attributes and no identity', () => {
    const store = createSessionStore();
    const { id } = issue(store);
    const cookie = sessionCookie(id);

    expect(cookie.startsWith(`${SESSION_COOKIE_NAME}=${id}`)).toBe(true);
    expect(SESSION_COOKIE_NAME.startsWith('__Host-')).toBe(true);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);
    expect(SESSION_MAX_AGE_SECONDS).toBe(15 * 60);
    // Data boundary: the cookie is the id and nothing else.
    expect(cookie).not.toContain(SUBJECT);
    expect(cookie).not.toContain('viewer');
    expect(cookie).not.toContain('csrf');
  });

  test('clears the cookie on logout', () => {
    const cleared = clearedSessionCookie();
    expect(cleared.startsWith(`${SESSION_COOKIE_NAME}=;`)).toBe(true);
    expect(cleared).toContain('HttpOnly');
    expect(cleared).toContain('Secure');
    expect(cleared).toContain('SameSite=Strict');
    expect(cleared).toContain('Max-Age=0');
  });

  test('reads only the exact session cookie of a Cookie header', () => {
    const store = createSessionStore();
    const { id } = issue(store);

    expect(readSessionCookie(undefined)).toBeUndefined();
    expect(readSessionCookie('other=1')).toBeUndefined();
    expect(readSessionCookie(`other=1; ${SESSION_COOKIE_NAME}=${id}; theme=dark`)).toBe(id);
    expect(readSessionCookie(`${SESSION_COOKIE_NAME}=short`)).toBeUndefined();
    expect(readSessionCookie(`${SESSION_COOKIE_NAME}=${id}%20trailing`)).toBeUndefined();
    expect(readSessionCookie(`__Host-pg_console_session_other=${id}`)).toBeUndefined();
  });
});
