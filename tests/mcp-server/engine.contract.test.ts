/**
 * Engine contract tests against the real WASM build (schemas/engine.contract.md).
 * Skipped when crate/pkg has not been built yet (npm run build:wasm).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { defaultConfig, detectPii, updateCompanyRules } from '../../mcp-server/src/engine';
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import type { WasmCompanyRule } from '../../src/shared/message-types';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const EMAIL = 'max.mustermann@example.com';

const INTERNAL_REF_RULE: WasmCompanyRule = {
  id: 'test-internal-ref-1',
  pattern: 'Wobble-Niner-[0-9]+',
  entity_type: 'INTERNAL_REF',
  replacement: '[INTERNAL_REF]',
  priority: 150,
  source: 'company-secret',
};

const RULE_SAMPLE = 'Ticket Wobble-Niner-88441177 geschlossen.';

describeWasm('engine contract (real WASM)', () => {
  afterEach(async () => {
    await updateCompanyRules([]);
  });

  test('detect_pii returns PiiSpan whose byte offsets map back to the matched text', async () => {
    const text = `Contact ${EMAIL} for details.`;
    const spans = await detectPii(text);
    const email = spans.find((span) => span.entity_type === 'EMAIL');
    expect(email).toBeDefined();
    expect(email!.text).toBe(EMAIL);
    expect(email!.source).toBe('regex');
    expect(email!.score).toBeGreaterThanOrEqual(0);
    expect(email!.score).toBeLessThanOrEqual(1);
    const at = byteSpansToUtf16(text, spans)[spans.indexOf(email!)];
    expect(text.slice(at.start, at.end)).toBe(EMAIL);
  });

  test('byte offsets hold for multibyte text (umlauts and emoji)', async () => {
    const text = `Vorauszahlung 😊 von Klaus Müller an ${EMAIL} vermerken.`;
    const spans = await detectPii(text);
    const email = spans.find((span) => span.entity_type === 'EMAIL');
    expect(email).toBeDefined();
    const at = byteSpansToUtf16(text, spans)[spans.indexOf(email!)];
    expect(text.slice(at.start, at.end)).toBe(EMAIL);
    // After multibyte characters the byte offset runs ahead of the UTF-16
    // offset; the conversion must compensate for that.
    expect(email!.start).toBeGreaterThan(at.start);
  });

  test('default_config documents the contract defaults', async () => {
    const config = await defaultConfig();
    expect(config.min_confidence).toBe(0.5);
    expect(config.context_boost).toBe(0.15);
    expect(config.context_window).toBe(5);
    expect(config.ner_enabled).toBe(false);
  });

  test('update_company_rules applies valid rules and rejects invalid patterns', async () => {
    const before = await detectPii(RULE_SAMPLE);
    expect(before.filter((span) => span.entity_type === 'INTERNAL_REF')).toHaveLength(0);

    const applied = await updateCompanyRules([INTERNAL_REF_RULE]);
    expect(applied).toBeGreaterThanOrEqual(1);

    const after = await detectPii(RULE_SAMPLE);
    const hits = after.filter((span) => span.entity_type === 'INTERNAL_REF');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].text).toBe('Wobble-Niner-88441177');

    await expect(
      updateCompanyRules([{ ...INTERNAL_REF_RULE, pattern: '(' }])
    ).rejects.toThrow(/rejected/i);

    const cleared = await updateCompanyRules([]);
    expect(cleared).toBe(0);
    const cleanup = await detectPii(RULE_SAMPLE);
    expect(cleanup.filter((span) => span.entity_type === 'INTERNAL_REF')).toHaveLength(0);
  });
});
