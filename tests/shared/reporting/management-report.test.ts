import {
  buildManagementReport,
  renderManagementReport,
} from '../../../src/shared/reporting/management-report';

const fixed = (value: number) => () => value;

describe('management report', () => {
  test('suppresses small cells and complements the group', () => {
    const report = buildManagementReport(
      [
        { metricId: 'installations_active', variant: 'browser', value: 10 },
        { metricId: 'installations_active', variant: 'mcp', value: 100 },
        { metricId: 'protected_values', variant: 'browser', value: 100 },
      ],
      { random: fixed(0.5) },
    );

    expect(report.cells[0]).toEqual({
      metricId: 'installations_active',
      variant: 'browser',
      value: null,
      noisy: true,
    });
    expect(report.cells[1]?.value).toBeNull();
    expect(report.cells[2]?.value).toBe(100);
    expect(report.suppressedCells).toBe(2);
  });

  test('carries earlier suppressions forward', () => {
    const report = buildManagementReport(
      [{ metricId: 'installations_active', variant: 'browser', value: 100 }],
      { random: fixed(0.5), previousSuppressed: ['installations_active:browser'] },
    );

    expect(report.cells[0]?.value).toBeNull();
  });

  test('never lowers the k threshold below the hard minimum', () => {
    expect(buildManagementReport([], { minCellSize: 1 }).minCellSize).toBe(5);
  });

  test('adds Laplace noise and buckets the value', () => {
    const report = buildManagementReport(
      [{ metricId: 'protected_values', variant: 'browser', value: 1234 }],
      { random: fixed(0.75) },
    );
    const cell = report.cells[0];

    expect(cell?.noisy).toBe(true);
    expect(cell?.value).not.toBe(1234);
    expect((cell?.value ?? 0) % 10).toBe(0);
  });

  test('rejects unknown metrics, uncovered variants and negative values', () => {
    expect(() =>
      buildManagementReport([{ metricId: 'nope', variant: 'browser', value: 1 }]),
    ).toThrow('Unknown management metric: nope');
    expect(() =>
      buildManagementReport([{ metricId: 'ai_blocker_effect', variant: 'browser', value: 1 }]),
    ).toThrow('does not cover variant browser');
    expect(() =>
      buildManagementReport([{ metricId: 'installations_active', variant: 'browser', value: -1 }]),
    ).toThrow('non-negative');
  });

  test('suppresses ratio cells by their denominator', () => {
    const below = buildManagementReport(
      [{ metricId: 'activation_rate', variant: 'browser', value: 4, denominator: 10 }],
      { random: fixed(0.5) },
    );
    expect(below.cells[0]?.value).toBeNull();

    const above = buildManagementReport(
      [{ metricId: 'activation_rate', variant: 'browser', value: 40, denominator: 100 }],
      { random: fixed(0.5) },
    );
    expect(above.cells[0]?.value).toBeCloseTo(0.4);
  });

  test('charges each metric once per report', () => {
    const report = buildManagementReport(
      [
        { metricId: 'installations_active', variant: 'browser', value: 100 },
        { metricId: 'installations_active', variant: 'mcp', value: 100 },
        { metricId: 'protected_values', variant: 'browser', value: 100 },
      ],
      { random: fixed(0.5) },
    );

    expect(report.epsilonSpent).toBeCloseTo(0.2);
  });

  test('renders a dashboard fragment with suppression markers', () => {
    const report = buildManagementReport(
      [{ metricId: 'installations_active', variant: 'browser', value: 3 }],
      { random: fixed(0.5) },
    );
    const html = renderManagementReport(report);

    expect(html).toContain('&lt;k');
    expect(html).toContain('ε 0.10');
    expect(html).toContain('k = 20');
    expect(html).toContain('Aktive Installationen');
    expect(html).toContain('<h2>Privacy Guardrail</h2>');
  });

  test('uses the Enterprise display name in the report heading', () => {
    (globalThis as any).__ENTERPRISE__ = true;
    jest.resetModules();
    try {
      const enterprise = require('../../../src/shared/reporting/management-report');
      const report = enterprise.buildManagementReport(
        [{ metricId: 'installations_active', variant: 'browser', value: 3 }],
        { random: fixed(0.5) },
      );
      expect(enterprise.renderManagementReport(report)).toContain('<h2>ai browser protect</h2>');
    } finally {
      delete (globalThis as any).__ENTERPRISE__;
      jest.resetModules();
    }
  });
});
