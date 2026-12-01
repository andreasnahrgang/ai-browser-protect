import {
  MAX_COMPANY_RULES,
  MAX_COMPANY_RULE_PATTERN_LENGTH,
  MAX_COMPANY_SPANS,
  MAX_MATCHES_PER_RULE,
} from '../../src/shared/regex-safety';
import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';
import { nerThresholdForEntityType } from '../../src/offscreen/ner/labels';
import type { CompanySecretRule } from '../../src/shared/company-secrets';
import type { EntityType, NerModelKey } from '../../src/shared/message-types';

/**
 * Cross-language contract goldens.
 *
 * The company-rule limits and entity-type list are maintained by hand in
 * three places — TypeScript (src/shared/regex-safety.ts,
 * src/shared/company-rule-bundle.ts), Go (native-messaging-host/rules/
 * validation.go), and Rust (crate/src/regex_recognizers.rs) — and are
 * documented in docs/security/regex-safety.md. Nothing else fails when they
 * drift apart; these tests do, by pinning every side to the documented
 * literals. The Rust side mirrors the same values in
 * company_contract_golden_matches_documented_limits and
 * ner_min_confidence_golden_matches_typescript_labels; the Go side mirrors
 * them in native-messaging-host/rules/contract_golden_test.go.
 */

function rule(overrides: Partial<CompanySecretRule> = {}): CompanySecretRule {
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    pattern: 'PRJ-[A-Z]{3}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: 'ANON_PROJECT',
    priority: 150,
    enabled: true,
    source: 'intune',
    lastSynced: 1,
    version: 1,
    ...overrides,
  };
}

describe('cross-language rule contract goldens', () => {
  test('pins the documented bundle limits shared with Go and Rust', () => {
    // docs/security/regex-safety.md: rules per bundle 5,000; pattern length
    // 2,048; matches per rule 1,000; spans per paste 10,000.
    expect(MAX_COMPANY_RULES).toBe(5_000);
    expect(MAX_COMPANY_RULE_PATTERN_LENGTH).toBe(2_048);
    expect(MAX_MATCHES_PER_RULE).toBe(1_000);
    expect(MAX_COMPANY_SPANS).toBe(10_000);
  });

  test('accepts exactly the four company-rule entity types at the TS authoring gate', () => {
    // The Go gate pins the same list in
    // TestCompanyEntityTypesGoldenMatchesContract (rules/validation.go).
    const companyEntityTypes = [
      'PROJECT_CODE',
      'TICKET_ID',
      'INTERNAL_REF',
      'CUSTOM_SECRET',
    ] as const;

    for (const entityType of companyEntityTypes) {
      const result = validateCompanyRuleBundle([rule({ id: `rule-${entityType}`, entityType })]);
      expect(result.valid).toBe(true);
      expect(result.appliedRuleIds).toEqual([`rule-${entityType}`]);
    }

    // 'PERSON' is a built-in detection type, not a company-rule type; the
    // cast is deliberate — the gate is tested against out-of-contract input.
    const rejected = validateCompanyRuleBundle([
      rule({ id: 'rule-person', entityType: 'PERSON' as CompanySecretRule['entityType'] }),
    ]);
    expect(rejected.valid).toBe(false);
    expect(rejected.errors).toContain('rules[0].entityType is invalid.');
  });

  test('caps the replacement template at 256 characters like the Go gate', () => {
    // MAX_REPLACEMENT_LENGTH is module-private in company-rule-bundle.ts,
    // so the cap is pinned through the observable rejection.
    const atLimit = validateCompanyRuleBundle([rule({ replacementTemplate: 'A'.repeat(256) })]);
    expect(atLimit.valid).toBe(true);

    const overLimit = validateCompanyRuleBundle([rule({ replacementTemplate: 'A'.repeat(257) })]);
    expect(overLimit.valid).toBe(false);
    expect(overLimit.errors).toContain('rules[0].replacementTemplate is invalid.');
  });
});

describe('NER threshold goldens shared with the Rust pipeline', () => {
  // crate/src/pipeline.rs::ner_min_confidence is the authoritative final
  // filter; the TS model profiles must stay at or above it (labels.ts: "no
  // stricter"). Both sides are pinned to literals so a unilateral change on
  // either side fails a test.
  const RUST_NER_MIN_CONFIDENCE: Readonly<Record<EntityType, number>> = {
    PERSON: 0.55,
    ORGANIZATION: 0.50,
    LOCATION: 0.55,
    ADDRESS: 0.55,
    URL: 0.60,
    USERNAME: 0.60,
    PASSWORD: 0.60,
    BANK_ACCOUNT: 0.50,
    EMAIL: 0.80,
    PHONE: 0.80,
    CREDIT_CARD: 0.80,
    SSN: 0.80,
    IBAN: 0.80,
    IP_ADDRESS: 0.80,
    DATE: 0.80,
    PROJECT_CODE: 0.99,
    TICKET_ID: 0.99,
    INTERNAL_REF: 0.99,
    CUSTOM_SECRET: 0.99,
    MISC: 0.70,
  };

  const MODELS: NerModelKey[] = ['ai4privacy', 'bardsai', 'hikmaai'];
  const ENTITY_TYPES = Object.keys(RUST_NER_MIN_CONFIDENCE) as EntityType[];

  test('every TS model gate stays at or above the Rust authoritative filter', () => {
    for (const modelKey of MODELS) {
      for (const entityType of ENTITY_TYPES) {
        expect(nerThresholdForEntityType(entityType, modelKey)).toBeGreaterThanOrEqual(
          RUST_NER_MIN_CONFIDENCE[entityType],
        );
      }
    }
  });

  test('keeps the deliberate MISC difference between the model profiles', () => {
    // BardsAI maps explicit sensitive-data labels to MISC, so its gate is
    // lower than ai4privacy's; the Rust filter stays permissive (0.70) for
    // both profiles.
    expect(nerThresholdForEntityType('MISC', 'ai4privacy')).toBe(0.90);
    expect(nerThresholdForEntityType('MISC', 'bardsai')).toBe(0.70);
    expect(nerThresholdForEntityType('MISC', 'hikmaai')).toBe(0.90);
  });
});
