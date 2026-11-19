import fs from 'fs';
import path from 'path';

import {
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_MAX_RULES,
} from '../../../src/shared/protocol/company-secrets';
import { validateCompanySecretsPack } from '../../../src/shared/company-secrets/pack-validation';

/**
 * The starter pack is the reference implementation of the v2 contract and the
 * only pack that ships in the repository. It must stay generic: no tenant
 * names, customer identifiers, or real credentials. `cargo test` compiles the
 * patterns and runs the examples; this test covers the structure and policy.
 */

const PACK_PATH = path.resolve(__dirname, '../../../packs/starter/company-secrets.json');

function readStarterPack(): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(PACK_PATH, 'utf8')) as Record<string, unknown>;
}

describe('starter pack', () => {
  const pack = readStarterPack();
  const rules = pack.rules as Array<Record<string, unknown>>;

  test('is a structurally valid v2 pack', () => {
    expect(validateCompanySecretsPack(pack)).toEqual({ ok: true, errors: [] });
    expect(pack.schemaVersion).toBe(2);
    expect(pack.minExtensionVersion).toBe('0.6.0');
    expect(pack.signatureState).toBeUndefined();
  });

  test('ships exactly ten enabled rules with unique ids', () => {
    expect(rules).toHaveLength(10);
    expect(rules.every((rule) => rule.enabled === true)).toBe(true);
    expect(new Set(rules.map((rule) => rule.id)).size).toBe(rules.length);
    expect(rules.length).toBeLessThanOrEqual(COMPANY_SECRET_MAX_RULES);
  });

  test('every rule stays within the pattern limit and carries display metadata', () => {
    for (const rule of rules) {
      expect(typeof rule.pattern).toBe('string');
      expect((rule.pattern as string).length).toBeLessThanOrEqual(
        COMPANY_SECRET_MAX_PATTERN_LENGTH,
      );
      expect(rule.displayLabel).toEqual(expect.any(String));
      expect(rule.replacementTemplate).toEqual(expect.any(String));
      expect(rule.description).toEqual(expect.any(String));
      expect(['high', 'medium', 'low']).toContain(rule.severity);
    }
  });

  test('every rule documents positive and negative examples', () => {
    for (const rule of rules) {
      const examples = rule.examples as { positive: string[]; negative: string[] };
      expect(examples.positive.length).toBeGreaterThanOrEqual(1);
      expect(examples.negative.length).toBeGreaterThanOrEqual(1);
      expect(examples.positive.every((value) => value.length > 0)).toBe(true);
      expect(examples.negative.every((value) => value.length > 0)).toBe(true);
    }
  });

  test('does not ship tenant-specific or placeholder-bearing content', () => {
    const text = JSON.stringify(pack);
    // Generic example domains only; no real organization names.
    expect(text).not.toMatch(/@[a-z0-9-]+\.(com|de|org)/i);
    expect(text).not.toContain('d-fine');
  });
});
