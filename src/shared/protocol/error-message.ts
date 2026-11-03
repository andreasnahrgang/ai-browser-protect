/**
 * Human-readable text for a caught value.
 *
 * `String(new Error('boom'))` yields `Error: boom`; interpolating that into a
 * string that already carries a prefix produces `Error: Error: boom`. Every
 * error that reaches a log line or a user-facing string goes through here so
 * the conversion rule is the same everywhere.
 */
export function errorMessage(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  return String(value);
}
