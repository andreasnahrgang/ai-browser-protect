/** Privacy primitives for anonymous management reporting. */

export type RandomSource = () => number;

/** Clamp a uniform sample into the open interval (0, 1). */
export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1 - Number.EPSILON, Math.max(Number.EPSILON, value));
}

/** Draw Laplace noise with the given scale from one uniform sample. */
export function laplaceSample(scale: number, random: RandomSource): number {
  if (scale <= 0) return 0;
  const u = clampUnit(random()) - 0.5;
  if (u === 0) return 0;
  return -scale * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
}

/** Round a value to the nearest multiple of the bucket size. */
export function roundToBucket(value: number, bucketSize: number): number {
  if (!(bucketSize > 0)) throw new Error('bucketSize must be positive.');
  return Math.round(value / bucketSize) * bucketSize;
}

/** Return null when a cell is too small to report. */
export function suppressBelowThreshold(value: number, minCellSize: number): number | null {
  return value < minCellSize ? null : value;
}

/** Sequential composition: the privacy budget is the sum of the queries. */
export function composeEpsilon(queries: readonly number[]): number {
  return queries.reduce((sum, epsilon) => sum + epsilon, 0);
}
