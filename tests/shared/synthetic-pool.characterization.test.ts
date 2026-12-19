import {
  SYNTHETIC_CAPABLE_TYPES,
  generateSyntheticValue,
  poolSize,
  supportsSynthetic,
} from '../../src/shared/synthetic-pool';
import type { EntityType } from '../../src/shared/message-types';

describe('synthetic-pool characterization', () => {
  describe('pool coverage for every synthetic-capable type', () => {
    test('ORGANIZATION, ADDRESS, USERNAME and MISC draw from their pools', () => {
      expect(generateSyntheticValue('ORGANIZATION', 0)).toBe('Quantum Ridge Industries');
      expect(generateSyntheticValue('ORGANIZATION', 15)).toBe('Riftgate Holdings');
      expect(generateSyntheticValue('ORGANIZATION', 16)).toBe('Quantum Ridge Industries 2');

      expect(generateSyntheticValue('ADDRESS', 0)).toBe('742 Evergreen Ln');
      expect(generateSyntheticValue('ADDRESS', 12)).toBe('742 Evergreen Ln 2');

      expect(generateSyntheticValue('USERNAME', 0)).toBe('parkour_jordan');
      expect(generateSyntheticValue('USERNAME', 10)).toBe('parkour_jordan 2');

      expect(generateSyntheticValue('MISC', 0)).toBe('Project Bluebird');
      expect(generateSyntheticValue('MISC', 6)).toBe('Project Bluebird 2');
    });

    test('IBAN uses the reserved documentation pool in order', () => {
      expect(generateSyntheticValue('IBAN', 0)).toBe('GB82 WEST 1234 5698 7654 32');
      expect(generateSyntheticValue('IBAN', 1)).toBe('DE89 3704 0044 0532 0130 00');
      expect(generateSyntheticValue('IBAN', 2)).toBe('FR14 2004 1010 0505 0001 3M02 606');
      expect(generateSyntheticValue('IBAN', 3)).toBe('GB82 WEST 1234 5698 7654 32 2');
    });

    test('BANK_ACCOUNT pool exhaustion appends a numeric cycle suffix', () => {
      expect(generateSyntheticValue('BANK_ACCOUNT', 0)).toBe('9999 0001 2345 6701');
      expect(generateSyntheticValue('BANK_ACCOUNT', 3)).toBe('9999 0001 2345 6701-2');
    });

    test('unsupported EntityType values return null (default switch branch)', () => {
      expect(generateSyntheticValue('PROJECT_CODE', 0)).toBeNull();
      expect(generateSyntheticValue('TICKET_ID', 0)).toBeNull();
      expect(generateSyntheticValue('INTERNAL_REF', 0)).toBeNull();
      expect(generateSyntheticValue('CUSTOM_SECRET', 0)).toBeNull();
      expect(generateSyntheticValue('UNKNOWN' as EntityType, 0)).toBeNull();
    });
  });

  describe('EMAIL derivation', () => {
    test('without personSeed, local part comes from PERSON_POOL[index] and domain cycles', () => {
      expect(generateSyntheticValue('EMAIL', 0)).toBe('jordan.park@example.com');
      expect(generateSyntheticValue('EMAIL', 1)).toBe('casey.morrow@example.org');
      expect(generateSyntheticValue('EMAIL', 2)).toBe('avery.quinn@example.net');
      expect(generateSyntheticValue('EMAIL', 3)).toBe('riley.bennett@example.com');
    });

    test('empty or missing personSeed falls back to the person pool', () => {
      expect(generateSyntheticValue('EMAIL', 0, {})).toBe('jordan.park@example.com');
      expect(generateSyntheticValue('EMAIL', 0, { personSeed: '' })).toBe('jordan.park@example.com');
    });

    test('sanitizes personSeed into a dotted lowercase local part', () => {
      expect(generateSyntheticValue('EMAIL', 0, { personSeed: "  J.D. O'Neil  " }))
        .toBe('j.d.o.neil@example.com');
    });

    test('separator-only personSeed falls back to the pool person', () => {
      // Regression (fixed 2026-12-19): separator-only seeds used to yield the invalid address '@example.com'.
      expect(generateSyntheticValue('EMAIL', 0, { personSeed: '---' })).toBe('jordan.park@example.com');
      expect(generateSyntheticValue('EMAIL', 1, { personSeed: ' . ' })).toBe('casey.morrow@example.org');
    });
  });

  describe('pool exhaustion boundaries', () => {
    test('PERSON returns the last pool value, then cycles with incrementing suffixes', () => {
      expect(generateSyntheticValue('PERSON', 23)).toBe('Frankie Bowen');
      expect(generateSyntheticValue('PERSON', 24)).toBe('Jordan Park 2');
      expect(generateSyntheticValue('PERSON', 25)).toBe('Casey Morrow 2');
      expect(generateSyntheticValue('PERSON', 48)).toBe('Jordan Park 3');
    });

    test('numeric pools append a dash-cycle suffix after exhaustion', () => {
      expect(generateSyntheticValue('PHONE', 6)).toBe('+1 (555) 010-0123-2');
      expect(generateSyntheticValue('PHONE', 12)).toBe('+1 (555) 010-0123-3');
    });

    test('negative index returns null (declared opt-out contract)', () => {
      // Regression (fixed 2026-12-19): used to return undefined despite the string | null contract.
      expect(generateSyntheticValue('PERSON', -1)).toBeNull();
      expect(generateSyntheticValue('EMAIL', -1)).toBeNull();
    });
  });

  describe('poolSize exact values and defaults', () => {
    test('reports the curated pool size for every supported type', () => {
      expect(poolSize('PERSON')).toBe(24);
      expect(poolSize('LOCATION')).toBe(16);
      expect(poolSize('ORGANIZATION')).toBe(16);
      expect(poolSize('ADDRESS')).toBe(12);
      expect(poolSize('USERNAME')).toBe(10);
      expect(poolSize('MISC')).toBe(6);
      expect(poolSize('EMAIL')).toBe(72);
      expect(poolSize('PHONE')).toBe(6);
      expect(poolSize('CREDIT_CARD')).toBe(4);
      expect(poolSize('SSN')).toBe(5);
      expect(poolSize('IBAN')).toBe(3);
      expect(poolSize('IP_ADDRESS')).toBe(6);
      expect(poolSize('BANK_ACCOUNT')).toBe(3);
    });

    test('returns 0 for unknown and non-synthetic EntityType values', () => {
      expect(poolSize('PROJECT_CODE')).toBe(0);
      expect(poolSize('UNKNOWN' as EntityType)).toBe(0);
    });
  });

  describe('SYNTHETIC_CAPABLE_TYPES / supportsSynthetic', () => {
    test('contains exactly the 13 synthetic-capable types', () => {
      expect(SYNTHETIC_CAPABLE_TYPES.size).toBe(13);
      expect(SYNTHETIC_CAPABLE_TYPES.has('PROJECT_CODE' as EntityType)).toBe(false);
    });

    test('rejects company-rule and unknown entity types', () => {
      expect(supportsSynthetic('PROJECT_CODE')).toBe(false);
      expect(supportsSynthetic('TICKET_ID')).toBe(false);
      expect(supportsSynthetic('INTERNAL_REF')).toBe(false);
      expect(supportsSynthetic('CUSTOM_SECRET')).toBe(false);
      expect(supportsSynthetic('UNKNOWN' as EntityType)).toBe(false);
    });
  });
});
