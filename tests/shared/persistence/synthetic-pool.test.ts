import {
  generateSyntheticValue,
  supportsSynthetic,
  poolSize,
  SYNTHETIC_CAPABLE_TYPES,
} from '../../../src/shared/persistence/synthetic-pool';
import { ENTITY_TYPES, type EntityType } from '../../../src/shared/protocol/entity-types';

describe('synthetic-pool', () => {
  describe('supportsSynthetic', () => {
    test('returns true for unstructured PII types', () => {
      expect(supportsSynthetic('PERSON')).toBe(true);
      expect(supportsSynthetic('LOCATION')).toBe(true);
      expect(supportsSynthetic('ORGANIZATION')).toBe(true);
      expect(supportsSynthetic('EMAIL')).toBe(true);
      expect(supportsSynthetic('ADDRESS')).toBe(true);
    });

    test('returns true for structured types with reserved test ranges', () => {
      expect(supportsSynthetic('CREDIT_CARD')).toBe(true);
      expect(supportsSynthetic('SSN')).toBe(true);
      expect(supportsSynthetic('IBAN')).toBe(true);
      expect(supportsSynthetic('IP_ADDRESS')).toBe(true);
      expect(supportsSynthetic('PHONE')).toBe(true);
      expect(supportsSynthetic('BANK_ACCOUNT')).toBe(true);
    });

    test('returns false for opt-out types', () => {
      expect(supportsSynthetic('PASSWORD')).toBe(false);
      expect(supportsSynthetic('URL')).toBe(false);
      expect(supportsSynthetic('DATE')).toBe(false);
      expect(supportsSynthetic('PROJECT_CODE')).toBe(false);
      expect(supportsSynthetic('TICKET_ID')).toBe(false);
      expect(supportsSynthetic('INTERNAL_REF')).toBe(false);
      expect(supportsSynthetic('CUSTOM_SECRET')).toBe(false);
    });

    test('SYNTHETIC_CAPABLE_TYPES matches supportsSynthetic for every entity type', () => {
      for (const type of ENTITY_TYPES) {
        expect(SYNTHETIC_CAPABLE_TYPES.has(type)).toBe(supportsSynthetic(type));
      }
    });
  });

  describe('generateSyntheticValue', () => {
    test('PERSON returns realistic name', () => {
      const v = generateSyntheticValue('PERSON', 0);
      expect(v).toBeTruthy();
      expect(typeof v).toBe('string');
      expect(v).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+/);
    });

    test('LOCATION returns place name', () => {
      const v = generateSyntheticValue('LOCATION', 0);
      expect(v).toBeTruthy();
    });

    test('EMAIL embeds person name with example.com domain', () => {
      const v = generateSyntheticValue('EMAIL', 0);
      expect(v).toMatch(/@example\.(com|org|net)$/);
    });

    test('EMAIL with personSeed reuses the seed', () => {
      const v = generateSyntheticValue('EMAIL', 0, { personSeed: 'Casey Morrow' });
      expect(v).toMatch(/^casey\.morrow@/);
    });

    test('PHONE returns NANP 555-01xx test number', () => {
      const v = generateSyntheticValue('PHONE', 0);
      expect(v).toMatch(/\+1 \(555\) 010-/);
    });

    test('CREDIT_CARD returns a known test number', () => {
      const v = generateSyntheticValue('CREDIT_CARD', 0);
      // First Visa test card
      expect(v).toBe('4111 1111 1111 1111');
    });

    test('SSN uses 900-92 reserved range', () => {
      const v = generateSyntheticValue('SSN', 0);
      expect(v).toMatch(/^900-92-/);
    });

    test('IP_ADDRESS uses RFC 5737 documentation ranges', () => {
      const v = generateSyntheticValue('IP_ADDRESS', 0);
      expect(v).toMatch(/^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/);
    });

    test('PASSWORD returns null (no synthetic available)', () => {
      expect(generateSyntheticValue('PASSWORD', 0)).toBeNull();
    });

    test('URL returns null', () => {
      expect(generateSyntheticValue('URL', 0)).toBeNull();
    });

    test('DATE returns null', () => {
      expect(generateSyntheticValue('DATE', 0)).toBeNull();
    });

    test('every entity type resolves to a recipe', () => {
      for (const type of ENTITY_TYPES) {
        const size = poolSize(type);
        const value = generateSyntheticValue(type, 0);
        if (size > 0) {
          expect(value).toBeTruthy();
        } else {
          expect(value).toBeNull();
        }
      }
    });

    test('different indices yield different values within pool size', () => {
      const v0 = generateSyntheticValue('PERSON', 0);
      const v1 = generateSyntheticValue('PERSON', 1);
      const v2 = generateSyntheticValue('PERSON', 2);
      expect(v0).not.toBe(v1);
      expect(v1).not.toBe(v2);
    });

    test('structured pool exhaustion returns null instead of an invalid value', () => {
      const structured: EntityType[] = [
        'PHONE',
        'CREDIT_CARD',
        'SSN',
        'IBAN',
        'IP_ADDRESS',
        'BANK_ACCOUNT',
      ];
      for (const type of structured) {
        const size = poolSize(type);
        expect(generateSyntheticValue(type, size - 1)).toBeTruthy();
        // Appending a suffix would produce `192.0.2.10 2` or `900-92-0001 2`,
        // which are no longer the kind of value the type promises. The caller
        // falls back to the typed placeholder instead.
        expect(generateSyntheticValue(type, size)).toBeNull();
        expect(generateSyntheticValue(type, size * 3 + 2)).toBeNull();
      }
    });

    test.each([
      ['PHONE', /^\+1 \(555\) 010-\d{4}$/],
      ['CREDIT_CARD', /^\d{4}(?: \d{4,6}){2,3}$/],
      ['SSN', /^\d{3}-\d{2}-\d{4}$/],
      ['IBAN', /^[A-Z]{2}\d{2}( [A-Z0-9]+)+$/],
      ['IP_ADDRESS', /^(\d{1,3}\.){3}\d{1,3}$/],
      ['BANK_ACCOUNT', /^\d{4}( \d{4})+$/],
    ] as const)('every %s pool value keeps its format', (type, pattern) => {
      for (let index = 0; index < poolSize(type); index += 1) {
        expect(generateSyntheticValue(type, index)).toMatch(pattern);
      }
    });

    test('PERSON pool exhaustion appends numeric suffix', () => {
      const size = poolSize('PERSON');
      const cycle1 = generateSyntheticValue('PERSON', 0);
      const cycle2 = generateSyntheticValue('PERSON', size);
      expect(cycle1).not.toBe(cycle2);
      expect(cycle2).toMatch(/ \d+$/);
    });

    test.each(['PERSON', 'LOCATION', 'ORGANIZATION', 'ADDRESS', 'USERNAME', 'MISC'] as const)(
      '%s pool yields unique values across cycles',
      (type) => {
        const size = poolSize(type);
        const first = generateSyntheticValue(type, 0);
        const cycle1 = generateSyntheticValue(type, size);
        const cycle2 = generateSyntheticValue(type, size * 2);
        expect(cycle1).toMatch(/ \d+$/);
        expect(cycle1).not.toBe(first);
        expect(cycle2).not.toBe(cycle1);
      },
    );

    test('EMAIL stays unique and well-formed past its pool size', () => {
      const size = poolSize('EMAIL');
      const cycled = generateSyntheticValue('EMAIL', size);
      expect(cycled).toMatch(/@example\.(com|org|net)$/);
      expect(cycled).not.toBe(generateSyntheticValue('EMAIL', 0));
    });
  });

  describe('poolSize', () => {
    test('returns positive sizes for synthetic-capable types', () => {
      expect(poolSize('PERSON')).toBeGreaterThan(0);
      expect(poolSize('LOCATION')).toBeGreaterThan(0);
      expect(poolSize('ORGANIZATION')).toBeGreaterThan(0);
    });

    test('returns 0 for unsupported types', () => {
      expect(poolSize('PASSWORD')).toBe(0);
      expect(poolSize('URL')).toBe(0);
      expect(poolSize('DATE')).toBe(0);
      expect(poolSize('PROJECT_CODE')).toBe(0);
      expect(poolSize('TICKET_ID')).toBe(0);
      expect(poolSize('INTERNAL_REF')).toBe(0);
      expect(poolSize('CUSTOM_SECRET')).toBe(0);
    });
  });
});
