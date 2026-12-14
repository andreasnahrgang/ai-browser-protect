import assert from 'node:assert/strict';
import test from 'node:test';

import { API_ROUTES, fetchSession, logout } from '../src/lib/api.js';
import { CSRF_HEADER, csrfHeaders, isValidCsrfToken } from '../src/lib/csrf.js';

const CSRF = 'B'.repeat(43);
const SESSION_BODY = { actor: 'operator@example.test', roles: ['viewer'], csrfToken: CSRF };

/** Minimal fetch double that records the request. */
function recordingFetch(status, body) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { impl, calls };
}

test('fetchSession returns the validated session on 200', async () => {
  const { impl, calls } = recordingFetch(200, SESSION_BODY);
  const result = await fetchSession(impl, 5_000);
  assert.equal(result.ok, true);
  assert.equal(result.session.actor, SESSION_BODY.actor);
  assert.deepEqual(result.session.roles, ['viewer']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, API_ROUTES.session);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'same-origin');
});

test('fetchSession treats 401 as "not logged in"', async () => {
  const { impl } = recordingFetch(401, { error: 'unauthenticated' });
  const result = await fetchSession(impl);
  assert.deepEqual(result, { ok: false, status: 401, reason: 'unauthenticated' });
});

test('fetchSession rejects an invalid body and a network failure without echoing it', async () => {
  const invalid = await fetchSession(recordingFetch(200, { actor: 'x' }).impl);
  assert.deepEqual(invalid, { ok: false, status: 200, reason: 'invalid-session' });

  const offline = await fetchSession(async () => {
    throw new TypeError('offline');
  });
  assert.deepEqual(offline, { ok: false, status: 0, reason: 'network-error' });
});

test('csrfHeaders only sends a well-formed token', () => {
  assert.deepEqual(csrfHeaders(CSRF), { [CSRF_HEADER]: CSRF });
  for (const token of [undefined, null, '', 'short', 42, `${'A'.repeat(42)}!`]) {
    assert.equal(isValidCsrfToken(token), false);
    assert.deepEqual(csrfHeaders(token), {});
  }
});

test('logout posts the CSRF header and same-origin credentials', async () => {
  const { impl, calls } = recordingFetch(200, { revoked: true });
  const result = await logout(CSRF, impl);
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, API_ROUTES.logout);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.equal(calls[0].init.headers[CSRF_HEADER], CSRF);
});

test('logout without a token sends no CSRF header and reports failure', async () => {
  const { impl, calls } = recordingFetch(403, { error: 'csrf-invalid' });
  const result = await logout(undefined, impl);
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(calls[0].init.headers[CSRF_HEADER], undefined);
});
