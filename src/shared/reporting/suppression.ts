/** Consistent suppression so totals cannot be differenced back to a small cell. */

export interface SuppressibleCell {
  readonly metricId: string;
  readonly variant: string;
  readonly value: number | null;
}

export function cellKey(cell: Pick<SuppressibleCell, 'metricId' | 'variant'>): string {
  return `${cell.metricId}:${cell.variant}`;
}

/**
 * Complementary suppression: when one cell of a metric is hidden, hide the
 * smallest remaining cell too, so the hidden value cannot be derived from a
 * published total.
 */
export function applyComplementarySuppression<T extends SuppressibleCell>(
  cells: readonly T[],
): T[] {
  const groups = new Map<string, T[]>();
  for (const cell of cells) {
    const group = groups.get(cell.metricId);
    if (group) group.push(cell);
    else groups.set(cell.metricId, [cell]);
  }

  const suppress = new Set<string>();
  for (const group of groups.values()) {
    if (group.length < 2 || !group.some((cell) => cell.value === null)) continue;
    const candidates = group.filter((cell) => cell.value !== null);
    if (candidates.length === 0) continue;
    const smallest = candidates.reduce((left, right) =>
      (left.value ?? 0) <= (right.value ?? 0) ? left : right,
    );
    suppress.add(cellKey(smallest));
  }

  return cells.map((cell) => (suppress.has(cellKey(cell)) ? ({ ...cell, value: null } as T) : cell));
}

/** Keep cells suppressed across periods so a later report cannot reveal an earlier one. */
export function carryForwardSuppression<T extends SuppressibleCell>(
  cells: readonly T[],
  previousSuppressed: readonly string[],
): T[] {
  const previous = new Set(previousSuppressed);
  return cells.map((cell) =>
    previous.has(cellKey(cell)) ? ({ ...cell, value: null } as T) : cell,
  );
}

export function suppressedKeys(cells: readonly SuppressibleCell[]): string[] {
  return cells.filter((cell) => cell.value === null).map(cellKey);
}
