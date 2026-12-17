import {
  aggregateContributions,
  aggregateShares,
  buildContribution,
  splitIntoShares,
} from '../../../src/shared/reporting/secure-aggregation';

const sequence = (...values: number[]) => {
  let index = 0;
  return () => values[index++] ?? 0;
};

describe('secure aggregation', () => {
  test('splits a count into shares that sum back to the value', () => {
    const shares = splitIntoShares(42, 3, sequence(0.1, 0.2));

    expect(shares).toEqual([100, 200, -258]);
    expect(aggregateShares([shares])).toBe(42);
  });

  test('handles zero and negative contributions', () => {
    expect(aggregateShares([splitIntoShares(0, 2, sequence(0.5))])).toBe(0);
    expect(aggregateShares([splitIntoShares(-7, 2, sequence(0.5))])).toBe(-7);
  });

  test('rejects too few parties and non-integer counts', () => {
    expect(() => splitIntoShares(1, 1, sequence(0.5))).toThrow('At least two aggregation parties are required.');
    expect(() => splitIntoShares(1.5, 2, sequence(0.5))).toThrow('Only integer counts can be shared.');
  });

  test('aggregates contributions per key without exposing a single contribution', () => {
    const contributions = [
      buildContribution('protected_values', 'browser', '2026-12-15', 30, 2, sequence(0.1)),
      buildContribution('protected_values', 'browser', '2026-12-15', 12, 2, sequence(0.2)),
      buildContribution('protected_values', 'mcp', '2026-12-15', 5, 2, sequence(0.3)),
    ];

    const totals = aggregateContributions(contributions, 2);

    expect(totals.get('protected_values:browser:2026-12-15')).toBe(42);
    expect(totals.get('protected_values:mcp:2026-12-15')).toBe(5);
  });

  test('rejects contributions with the wrong number of shares', () => {
    const contribution = buildContribution('protected_values', 'browser', '2026-12-15', 3, 2, sequence(0.1));

    expect(() => aggregateContributions([contribution], 3)).toThrow('needs 3 shares');
  });
});
