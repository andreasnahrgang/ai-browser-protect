/**
 * Primitive shape guards shared by protocol validators.
 *
 * Each validator needs the same two checks before it can read a field, and
 * four copies of them had drifted apart. Keeping one definition means a
 * validator cannot accept a shape another one rejects.
 */

/** True for any non-null object, arrays included. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** True for `0, 1, 2, …`; fractional, negative, `NaN`, and `Infinity` fail. */
export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
