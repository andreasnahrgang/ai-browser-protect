const path = require('path');
const { summarizeJest, buildReport } = require('../../scripts/generate-test-report');

const ROOT = path.resolve(__dirname, '../..');

describe('generate-test-report', () => {
  test('summarizes Jest JSON', () => {
    const summary = summarizeJest({
      numTotalTestSuites: 3,
      numTotalTests: 10,
      numPassedTests: 9,
      numFailedTests: 1,
      numPendingTests: 0,
      testResults: [
        { startTime: 0, endTime: 1000 },
        { startTime: 1000, endTime: 3000 },
        { startTime: 3000, endTime: 3500 },
      ],
    });

    expect(summary).toEqual({
      suites: 3,
      total: 10,
      passed: 9,
      failed: 1,
      pending: 0,
      durationMs: 3500,
    });
  });

  test('writes a generated report without manual or compliance sections', () => {
    const report = buildReport({
      jest: { suites: 1, total: 2, passed: 2, failed: 0, pending: 0, durationMs: 100 },
      rust: { passed: 3, failed: 0, ok: true },
      go: { passed: 4, failed: 0, ok: true },
      tsc: { ok: true, stderr: '' },
    });

    expect(report).toContain('<!-- generated:test-report -->');
    expect(report).toContain('| Jest | 2 | 0 | 2 |');
    expect(report).toContain('| Rust | 3 | 0 | pass |');
    expect(report).toContain('| Go native messaging host | 4 | 0 | pass |');
    expect(report).toContain('TypeScript (`tsc --noEmit`): pass');
    expect(report).toContain('docs/status/claim-matrix.md');
    for (const forbidden of [
      'Compliance Test Evidence',
      'Sign-off',
      'Coverage Summary',
      'Performance Benchmarks',
    ]) {
      expect(report).not.toContain(forbidden);
    }
  });

  test('marks an unavailable native toolchain instead of reporting a failure', () => {
    const report = buildReport({
      jest: { suites: 1, total: 1, passed: 1, failed: 0, pending: 0, durationMs: 10 },
      rust: { unavailable: true, passed: 0, failed: 0, ok: false },
      go: null,
      tsc: null,
    });

    expect(report).toContain('| Rust | not run | — | — |');
    expect(report).toContain('TypeScript: not run');
  });

  test('the committed report has the generated marker', () => {
    const fs = require('fs');
    const report = fs.readFileSync(path.join(ROOT, 'TEST_REPORT.md'), 'utf8');
    expect(report.startsWith('<!-- generated:test-report -->')).toBe(true);
  });
});
