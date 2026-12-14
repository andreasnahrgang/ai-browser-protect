/**
 * Fixed error texts (ADR 0022 §5/§8).
 *
 * A status code and — at most — a reason token from the API are mapped onto
 * this table. Response bodies, header values, and request content are never
 * echoed into the UI, so an error can never render caller-controlled text.
 */

/** Reason tokens from console-api or from this client, mapped to a UI token. */
const REASON_TOKENS = Object.freeze({
  unauthenticated: 'nicht-angemeldet',
  'session-expired': 'sitzung-abgelaufen',
  'invalid-session': 'sitzung-ungueltig',
  'csrf-invalid': 'sicherheitstoken-ungueltig',
  'origin-rejected': 'herkunft-abgelehnt',
  forbidden: 'keine-berechtigung',
  'network-error': 'netzwerk-fehler',
  'http-error': 'server-fehler',
  'signed-out': 'abgemeldet',
});

/** Fallback per HTTP status. */
const STATUS_TOKENS = Object.freeze({
  0: 'netzwerk-fehler',
  400: 'anfrage-ungueltig',
  401: 'sitzung-abgelaufen',
  403: 'keine-berechtigung',
  404: 'nicht-gefunden',
  405: 'methode-nicht-erlaubt',
  413: 'anfrage-zu-gross',
  415: 'medientyp-nicht-unterstuetzt',
  429: 'zu-viele-anfragen',
  500: 'server-fehler',
});

const FALLBACK_TOKEN = 'unbekannter-fehler';

/** The only strings that reach the DOM. */
export const ERROR_MESSAGES = Object.freeze({
  'nicht-angemeldet': 'Die Sitzung ist nicht angemeldet. Bitte erneut anmelden.',
  'sitzung-abgelaufen': 'Die Sitzung ist abgelaufen. Bitte erneut anmelden.',
  'sitzung-ungueltig': 'Die Sitzungsantwort war ungültig. Bitte erneut anmelden.',
  'sicherheitstoken-ungueltig': 'Das Sicherheitstoken fehlt oder ist ungültig. Bitte die Seite neu laden.',
  'herkunft-abgelehnt': 'Die Anfrage kam von einer nicht freigegebenen Herkunft.',
  'keine-berechtigung': 'Die Rolle dieses Kontos erlaubt die Aktion nicht.',
  'netzwerk-fehler': 'Die Konsole ist nicht erreichbar. Bitte Verbindung prüfen.',
  'server-fehler': 'Die Konsole hat die Anfrage nicht verarbeitet.',
  'anfrage-ungueltig': 'Die Anfrage wurde abgelehnt.',
  'nicht-gefunden': 'Der Endpunkt ist nicht verfügbar.',
  'methode-nicht-erlaubt': 'Die Methode ist für diesen Endpunkt nicht erlaubt.',
  'anfrage-zu-gross': 'Die Anfrage war zu groß.',
  'medientyp-nicht-unterstuetzt': 'Der Inhaltstyp wird nicht unterstützt.',
  'zu-viele-anfragen': 'Zu viele Anfragen. Bitte kurz warten.',
  abgemeldet: 'Die Sitzung wurde beendet.',
  'unbekannter-fehler': 'Unbekannter Fehler.',
});

function has(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key);
}

/**
 * @param {number} status
 * @param {unknown} [reason]
 * @returns {{ token: string, message: string }}
 */
export function mapError(status, reason) {
  let token = FALLBACK_TOKEN;
  if (typeof reason === 'string' && has(REASON_TOKENS, reason)) token = REASON_TOKENS[reason];
  else if (has(STATUS_TOKENS, status)) token = STATUS_TOKENS[status];
  return { token, message: ERROR_MESSAGES[token] };
}
