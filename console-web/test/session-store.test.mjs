import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AUTHZ_ROLES,
  SESSION_TTL_MS,
  createSessionStore,
  isSessionExpired,
  parseSessionBody,
} from '../src/lib/session-store.js';

const CSRF = 'A'.repeat(43);
const VALID = { actor: 'operator@example.test', roles: ['viewer', 'reviewer'], csrfToken: CSRF };

test('parseSessionBody accepts the API payload and stamps the TTL', () => {
  const session = parseSessionBody(VALID, 1_000);
  assert.ok(session);
  assert.equal(session.actor, VALID.actor);
  assert.deepEqual(session.roles, ['viewer', 'reviewer']);
  assert.equal(session.csrfToken, CSRF);
  assert.equal(session.receivedAt, 1_000);
  assert.equal(session.expiresAt, 1_000 + SESSION_TTL_MS);
});

test('parseSessionBody rejects malformed payloads', () => {
  const cases = [
    null,
    undefined,
    'session',
    [],
    {},
    { actor: '', roles: [], csrfToken: CSRF },
    { actor: '-leading-dash', roles: [], csrfToken: CSRF },
    { actor: VALID.actor, roles: 'viewer', csrfToken: CSRF },
    { actor: VALID.actor, roles: [] },
    { actor: VALID.actor, roles: [], csrfToken: 'short' },
    { actor: VALID.actor, roles: [], csrfToken: 42 },
  ];
  for (const payload of cases) assert.equal(parseSessionBody(payload), null, JSON.stringify(payload));
});

test('parseSessionBody drops unknown roles instead of trusting them', () => {
  const session = parseSessionBody({ ...VALID, roles: ['admin', 'root', 'admin', 7] });
  assert.ok(session);
  assert.deepEqual(session.roles, ['admin']);
  assert.deepEqual(AUTHZ_ROLES, ['viewer', 'author', 'reviewer', 'approver', 'publisher', 'admin']);
});

test('createSessionStore holds the token in memory and forgets it on clear', () => {
  const store = createSessionStore();
  assert.equal(store.get(), null);
  assert.equal(store.csrfToken(), null);
  assert.equal(store.expired(), false);

  const session = parseSessionBody(VALID, 1_000);
  store.set(session);
  assert.equal(store.get(), session);
  assert.equal(store.csrfToken(), CSRF);
  assert.equal(store.expired(1_500), false);
  assert.equal(store.expired(1_000 + SESSION_TTL_MS), true);

  store.clear();
  assert.equal(store.get(), null);
  assert.equal(store.csrfToken(), null);
  assert.equal(store.expired(), false);
});

test('isSessionExpired fails closed on missing or non-numeric expiry', () => {
  const session = parseSessionBody(VALID, 1_000);
  assert.ok(session);
  assert.equal(isSessionExpired(null), true);
  assert.equal(isSessionExpired({}), true);
  assert.equal(isSessionExpired({ expiresAt: Number.NaN }), true);
  assert.equal(isSessionExpired(session, session.expiresAt - 1), false);
  assert.equal(isSessionExpired(session, session.expiresAt), true);
});
