import * as fs from 'node:fs';
import * as path from 'node:path';

import type { PiiSpan } from '../../src/shared/message-types';
import { buildSummary, toFindings } from '../../vs-plugin/src/scan';
import { findingMessage } from '../../vs-plugin/src/severity';

/** GA1-style core proof: no extension output may carry a matched value. */
const LITERALS = [
  'max.mustermann@example.com',
  'DE89 3704 0044 0532 0130 00',
  '+49 30 901820',
];

const SPANS: PiiSpan[] = [
  { start: 0, end: 25, entity_type: 'EMAIL', score: 0.95, text: LITERALS[0]!, source: 'regex' },
  { start: 30, end: 60, entity_type: 'IBAN', score: 0.9, text: LITERALS[1]!, source: 'regex' },
  { start: 65, end: 78, entity_type: 'PHONE', score: 0.8, text: LITERALS[2]!, source: 'regex' },
];

function assertNoLiteral(payload: unknown, label: string): void {
  const serialized = JSON.stringify(payload);
  for (const literal of LITERALS) {
    expect(`${label}: ${serialized.includes(literal) ? 'leaked' : 'clean'}`).toBe(`${label}: clean`);
  }
}

describe('metadata-only extension output', () => {
  test('diagnostics input (findings) never contains the matched values', () => {
    const findings = toFindings(SPANS, [
      { start: 0, end: 25 },
      { start: 30, end: 60 },
      { start: 65, end: 78 },
    ]);
    expect(findings).toHaveLength(3);
    expect(findings[0]).toEqual({
      type: 'EMAIL',
      start: 0,
      end: 25,
      score: 0.95,
      source: 'regex',
    });
    assertNoLiteral(findings, 'findings');
  });

  test('diagnostic messages and the workspace summary stay metadata-only', () => {
    const messages = SPANS.map((span) => findingMessage(span.entity_type, span.score));
    assertNoLiteral(messages, 'messages');
    assertNoLiteral(
      buildSummary(toFindings(SPANS, SPANS.map((s) => ({ start: s.start, end: s.end }))), {
        files: 1,
        skipped: 0,
        partial: false,
      }),
      'summary'
    );
  });

  test('original values are referenced in exactly one source module', () => {
    const dir = path.resolve(__dirname, '../../vs-plugin/src');
    // Comments are stripped first: several modules explain where `span.text` is dropped.
    const code = (file: string) =>
      fs
        .readFileSync(path.join(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
    const offenders = fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => file !== 'placeholders.ts')
      .filter((file) => /span\.text\b/.test(code(file)));
    expect(offenders).toEqual([]);
  });
});
