/**
 * Shape validation for stored `AllowlistEntry` values.
 *
 * Runtime messages and the settings parser both accept allowlist entries from
 * outside the process. One predicate owns the field rules so an entry the
 * parser accepted cannot be rejected by message validation over the same
 * fields; each caller adds only what it alone knows, such as error rendering.
 */
import { isEntrySource, type AllowlistEntry } from './settings-types';

export function describeAllowlistEntryProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) {
    return 'allowlist entry must be an object';
  }
  const entry = value as Record<string, unknown>;
  if (typeof entry.pattern !== 'string') return 'pattern must be a string';
  if (entry.pattern.trim() === '') return 'pattern must not be empty';
  if (entry.scope !== 'any') return "scope must be 'any'";
  if (typeof entry.addedAt !== 'number') return 'addedAt must be a number';
  if (!isEntrySource(entry.source)) {
    return "source must be 'manual' or 'detection'";
  }
  return null;
}

export function isAllowlistEntry(value: unknown): value is AllowlistEntry {
  return describeAllowlistEntryProblem(value) === null;
}
