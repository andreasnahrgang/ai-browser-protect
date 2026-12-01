import fs from 'fs';
import path from 'path';

import { rejectionCodeFromError } from '../../src/background/company-secrets-sync';
import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';
import { normalizeCompanyRuleBundle } from '../../src/shared/company-rule-schema';

// Written by native-messaging-host/contract_golden_test.go. The Go test fails
// when the host changes a field the extension reads; this test fails when the
// extension stops accepting what the host sends.
const GOLDEN_DIR = path.join(__dirname, '../../packs/fixtures/contract');

const GOLDENS = ['get-rules-starter.json', 'get-rules-tenant.json', 'get-rules-legacy.json'];
const REJECTED_GOLDEN = 'get-rules-rejected.json';

function readGolden(name: string): { schemaVersion: number; rules: unknown[] } {
  return JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, name), 'utf8'));
}

describe('host reply contract goldens', () => {
  test.each(GOLDENS)('%s is a bundle the extension accepts', (name) => {
    const reply = readGolden(name);

    // A missing schemaVersion is read as legacy v1, which skips the v2 checks
    // instead of failing. The host must always send it.
    expect(typeof reply.schemaVersion).toBe('number');

    const bundle = normalizeCompanyRuleBundle({
      schemaVersion: reply.schemaVersion,
      rules: reply.rules,
    });

    expect(bundle.schemaVersion).toBe(2);
    expect(bundle.rules).toHaveLength(reply.rules.length);
    expect(validateCompanyRuleBundle(bundle.rules)).toEqual(
      expect.objectContaining({ valid: true }),
    );
  });

  test('a rejected pack carries the code the extension parses', () => {
    const reply = JSON.parse(
      fs.readFileSync(path.join(GOLDEN_DIR, REJECTED_GOLDEN), 'utf8'),
    ) as { success: boolean; error: string };

    expect(reply.success).toBe(false);
    // The host prefixes the stable code; the sync path reads it back with the
    // same parser, so a dropped prefix fails here.
    expect(rejectionCodeFromError(new Error(reply.error))).toBe('PACK_MALFORMED');
  });
});
