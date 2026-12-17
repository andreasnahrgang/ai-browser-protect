import {
  applyComplementarySuppression,
  carryForwardSuppression,
  cellKey,
  suppressedKeys,
} from '../../../src/shared/reporting/suppression';

const cells = [
  { metricId: 'installations_active', variant: 'browser', value: null },
  { metricId: 'installations_active', variant: 'mcp', value: 40 },
  { metricId: 'installations_active', variant: 'vscode', value: 15 },
  { metricId: 'protected_values', variant: 'browser', value: 90 },
];

describe('consistent suppression', () => {
  test('builds stable cell keys', () => {
    expect(cellKey({ metricId: 'retention', variant: 'gateway' })).toBe('retention:gateway');
  });

  test('hides the smallest remaining cell when one is already suppressed', () => {
    const result = applyComplementarySuppression(cells);

    expect(suppressedKeys(result)).toEqual(['installations_active:browser', 'installations_active:vscode']);
    expect(result[1]?.value).toBe(40);
    expect(result[3]?.value).toBe(90);
  });

  test('leaves groups without a suppressed cell untouched', () => {
    const open = [
      { metricId: 'retention', variant: 'browser', value: 10 },
      { metricId: 'retention', variant: 'mcp', value: 20 },
    ];

    expect(applyComplementarySuppression(open)).toEqual(open);
  });

  test('keeps earlier suppressions across periods', () => {
    const next = [
      { metricId: 'installations_active', variant: 'browser', value: 55 },
      { metricId: 'installations_active', variant: 'mcp', value: 60 },
    ];

    const result = carryForwardSuppression(next, ['installations_active:browser']);

    expect(result[0]?.value).toBeNull();
    expect(result[1]?.value).toBe(60);
  });
});
