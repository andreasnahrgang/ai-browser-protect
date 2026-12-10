/**
 * Engine smoke for the extension's in-process path: same glue, same mcp-server
 * modules, same contract as tests/mcp-server/engine.contract.test.ts.
 * Skipped when crate/pkg has not been built yet (npm run build:wasm).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { detectPii } from '../../mcp-server/src/engine';
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import { toFindings } from '../../vs-plugin/src/scan';
import { offsetsToRange } from '../../vs-plugin/src/offsets';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const EMAIL = 'max.mustermann@example.com';
const TEXT = `Vorauszahlung 😊 von Klaus Müller an ${EMAIL} vermerken.`;

describeWasm('extension engine smoke (real WASM)', () => {
  test('detects PII and maps byte offsets to a VS Code range', async () => {
    const spans = await detectPii(TEXT, { ner_provider: 'off', ner_enabled: false });
    const email = spans.find((span) => span.entity_type === 'EMAIL');
    expect(email).toBeDefined();
    expect(email!.text).toBe(EMAIL);

    const units = byteSpansToUtf16(TEXT, spans);
    const at = units[spans.indexOf(email!)];
    expect(TEXT.slice(at!.start, at!.end)).toBe(EMAIL);

    const range = offsetsToRange(TEXT, at!);
    expect(range.start.line).toBe(0);
    expect(range.start.character).toBe(at!.start);
    expect(range.end.character).toBe(at!.end);
  });

  test('findings for the same text carry no matched value', async () => {
    const spans = await detectPii(TEXT, { ner_provider: 'off', ner_enabled: false });
    const findings = toFindings(spans, byteSpansToUtf16(TEXT, spans));
    expect(findings.length).toBeGreaterThan(0);
    expect(JSON.stringify(findings)).not.toContain(EMAIL);
    expect(JSON.stringify(findings)).not.toContain('Müller');
  });

  test('honours the configured confidence threshold', async () => {
    const spans = await detectPii('Mail an max.mustermann@example.com', {
      ner_provider: 'off',
      ner_enabled: false,
      min_confidence: 1,
    });
    expect(spans.every((span) => span.score >= 1)).toBe(true);
  });
});
