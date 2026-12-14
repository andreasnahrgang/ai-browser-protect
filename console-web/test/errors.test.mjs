import assert from 'node:assert/strict';
import test from 'node:test';

import { ERROR_MESSAGES, mapError } from '../src/lib/errors.js';

test('mapError maps status codes onto fixed UI tokens', () => {
  assert.equal(mapError(401).token, 'sitzung-abgelaufen');
  assert.equal(mapError(403).token, 'keine-berechtigung');
  assert.equal(mapError(429).token, 'zu-viele-anfragen');
  assert.equal(mapError(500).token, 'server-fehler');
});

test('mapError prefers a known reason token over the status', () => {
  assert.equal(mapError(403, 'csrf-invalid').token, 'sicherheitstoken-ungueltig');
  assert.equal(mapError(400, 'session-expired').token, 'sitzung-abgelaufen');
  assert.equal(mapError(0, 'network-error').token, 'netzwerk-fehler');
  assert.equal(mapError(0, 'signed-out').token, 'abgemeldet');
});

test('mapError never echoes caller- or server-controlled text', () => {
  const payload = '<img src=x onerror=alert(1)>';
  const result = mapError(403, payload);
  // Unknown reason falls back to the status token, never to the payload.
  assert.equal(result.token, 'keine-berechtigung');
  assert.equal(result.message, ERROR_MESSAGES['keine-berechtigung']);
  assert.ok(!result.message.includes('onerror'));
  assert.equal(mapError(418, 42).token, 'unbekannter-fehler');
});

test('every UI token resolves to a non-empty fixed message', () => {
  const tokens = [
    'sitzung-abgelaufen',
    'sicherheitstoken-ungueltig',
    'netzwerk-fehler',
    'unbekannter-fehler',
  ];
  for (const token of tokens) {
    assert.equal(typeof ERROR_MESSAGES[token], 'string');
    assert.ok(ERROR_MESSAGES[token].length > 0);
    assert.ok(!ERROR_MESSAGES[token].includes('${'), 'no interpolation in fixed texts');
  }
});
