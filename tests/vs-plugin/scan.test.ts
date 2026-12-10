import type { McpFinding } from '../../mcp-server/src/findings';
import {
  MAX_FILE_BYTES,
  buildSummary,
  isExcludedPath,
  looksBinary,
  scanDecision,
} from '../../vs-plugin/src/scan';

function doc(fsPath: string, text: string, scheme = 'file') {
  return { uri: { scheme, fsPath }, getText: () => text };
}

describe('scan caps', () => {
  test('accepts a normal source file inside the size cap', () => {
    expect(scanDecision(doc('/repo/src/app.ts', 'const email = "x";'))).toEqual({ scan: true });
  });

  test('skips paths under node_modules/.git/out/dist', () => {
    for (const path of ['/repo/node_modules/x/a.js', '/repo/.git/config', '/repo/out/a.js', '/repo/dist/a.js']) {
      expect(scanDecision(doc(path, 'text'))).toEqual({ scan: false, reason: 'excluded-path' });
    }
    expect(isExcludedPath('/repo/src/node_modules-guard/a.ts')).toBe(false);
  });

  test('skips documents above the 1 MiB cap', () => {
    expect(scanDecision(doc('/repo/a.ts', 'a'.repeat(MAX_FILE_BYTES)))).toEqual({ scan: true });
    expect(scanDecision(doc('/repo/a.ts', 'a'.repeat(MAX_FILE_BYTES + 1)))).toEqual({
      scan: false,
      reason: 'size',
    });
  });

  test('skips non-file schemes and binary-ish text', () => {
    expect(scanDecision(doc('/repo/a.ts', 'x', 'untitled'))).toEqual({
      scan: false,
      reason: 'scheme',
    });
    expect(looksBinary('ab\u0000cd')).toBe(true);
    expect(scanDecision(doc('/repo/a.png', 'ab\u0000cd'))).toEqual({
      scan: false,
      reason: 'binary',
    });
  });
});

const FINDINGS: McpFinding[] = [
  { type: 'EMAIL', start: 0, end: 5, score: 0.95, source: 'regex' },
  { type: 'EMAIL', start: 10, end: 15, score: 0.9, source: 'regex' },
  { type: 'IBAN', start: 20, end: 30, score: 0.8, source: 'regex', severity: 'high' },
];

describe('workspace summary', () => {
  test('aggregates counts, types and max severity', () => {
    expect(buildSummary(FINDINGS, { files: 2, skipped: 1, partial: false })).toEqual({
      files: 2,
      findings: 3,
      by_type: { EMAIL: 2, IBAN: 1 },
      maxSeverity: 'high',
      partial: false,
      skipped: 1,
    });
  });

  test('reports partial scans and empty results', () => {
    expect(buildSummary([], { files: 0, skipped: 0, partial: true })).toEqual({
      files: 0,
      findings: 0,
      by_type: {},
      maxSeverity: null,
      partial: true,
      skipped: 0,
    });
  });
});
