import { CONSOLE_SESSION_TTL_MS, isSessionExpired, sessionFromClaims } from '../../src/console-api/auth';

describe('console API session mapping', () => {
  test('maps a verified claim object to an actor', () => {
    const session = sessionFromClaims({ sub: 'alice.smith@example.com', groups: ['reviewer'] });
    expect(session).toMatchObject({ actor: { id: 'alice.smith@example.com', roles: ['reviewer'] } });
  });

  test('drops unknown groups and duplicates, so a claim cannot widen the actor', () => {
    const session = sessionFromClaims({
      sub: 'alice',
      groups: ['wizard', 'viewer', 'viewer', 'approver', 42],
    });
    expect(session?.actor.roles).toEqual(['viewer', 'approver']);
  });

  test('rejects a missing or malformed subject', () => {
    expect(sessionFromClaims(undefined)).toBeNull();
    expect(sessionFromClaims({})).toBeNull();
    expect(sessionFromClaims({ sub: '' })).toBeNull();
    expect(sessionFromClaims({ sub: 'with space' })).toBeNull();
    expect(sessionFromClaims({ sub: 'a'.repeat(65) })).toBeNull();
    expect(sessionFromClaims({ sub: '-leading-dash' })).toBeNull();
  });

  test('issues a per-session CSRF token and a short expiry', () => {
    const now = 1_800_000_000_000;
    const first = sessionFromClaims({ sub: 'alice', groups: ['viewer'] }, now);
    const second = sessionFromClaims({ sub: 'alice', groups: ['viewer'] }, now);
    expect(first?.csrfToken).not.toBe(second?.csrfToken);
    expect(first?.csrfToken.length).toBeGreaterThanOrEqual(40);
    expect(first?.expiresAt).toBe(now + CONSOLE_SESSION_TTL_MS);
  });

  test('treats a missing or past expiry as expired', () => {
    const now = 1_800_000_000_000;
    expect(isSessionExpired({ actor: { id: 'alice', roles: [] }, csrfToken: 't', expiresAt: now }, now))
      .toBe(true);
    expect(isSessionExpired({ actor: { id: 'alice', roles: [] }, csrfToken: 't', expiresAt: now + 1 }, now))
      .toBe(false);
    expect(
      isSessionExpired({ actor: { id: 'alice', roles: [] }, csrfToken: 't', expiresAt: Number.NaN }, now),
    ).toBe(true);
  });
});
