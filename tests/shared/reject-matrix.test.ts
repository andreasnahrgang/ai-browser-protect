import fs from 'fs';
import path from 'path';

import type { CompanySecretRule } from '../../src/shared/company-secrets';
import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';

interface RejectCase {
  name: string;
  rules: Array<Record<string, unknown>>;
}

// Shared with the Go test native-messaging-host/packs/reject_matrix_test.go.
// Every rule here is one the extension rejects; the host must reject it too,
// or it serves a pack that the extension drops without a PACK_ code.
const MATRIX = path.join(__dirname, '../../packs/fixtures/reject-cases.json');

const { cases } = JSON.parse(fs.readFileSync(MATRIX, 'utf8')) as { cases: RejectCase[] };

describe('reject matrix', () => {
  test('has cases', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const testCase of cases) {
    test(`${testCase.name} is rejected by the extension`, () => {
      // The host serves pack rules through ToBundle, which adds source and
      // version. Mirror that so the consumer sees the runtime shape.
      const served = testCase.rules.map((rule) => ({
        ...rule,
        source: 'pack',
        version: 1,
      })) as unknown as CompanySecretRule[];

      const result = validateCompanyRuleBundle(served);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  }
});
