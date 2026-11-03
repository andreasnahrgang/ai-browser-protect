import type {
  IdentityRecord,
  IdentityVaultData,
} from '../../src/shared/persistence/identity-vault';
import { mergeImportedVaultRecords } from '../../src/shared/persistence/identity-vault';
import { parseVaultFile, serializeVaultFile, vaultFileName } from '../../src/options/vault-file';

function makeRecord(overrides: Partial<IdentityRecord> = {}): IdentityRecord {
  return {
    id: 'pg-record',
    originalText: 'Alice',
    normalizedKey: 'alice',
    entityType: 'PERSON',
    placeholder: '[PERSON_1]',
    syntheticValue: 'Jordan Park',
    replacementMode: 'placeholder',
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastSeenAt: 1,
    usageCount: 1,
    ...overrides,
  };
}

function makeVault(
  records: IdentityRecord[],
  counters: IdentityVaultData['counters'] = {},
): IdentityVaultData {
  return { records, counters, version: 1 };
}

describe('vault file codec', () => {
  test('round-trips a serialized vault', () => {
    const vault = makeVault([makeRecord()], { PERSON: 1 });
    expect(parseVaultFile(serializeVaultFile(vault))).toEqual({
      ok: true,
      value: { records: vault.records, counters: vault.counters },
    });
  });

  test('reports unparseable text with the import prefix', () => {
    expect(parseVaultFile('{ not json')).toEqual({
      ok: false,
      error: expect.stringMatching(/^Failed to import vault: /),
    });
  });

  test('rejects a document without a records array', () => {
    expect(parseVaultFile(JSON.stringify({ records: 'nope' }))).toEqual({
      ok: false,
      error: 'Invalid vault file: missing records array.',
    });
  });

  test('merges only identities the vault does not already know', () => {
    const vault = makeVault([makeRecord({ id: 'pg-kept' })], { PERSON: 1 });
    const parsed = parseVaultFile(
      JSON.stringify({
        records: [
          makeRecord({ id: 'pg-kept' }),
          makeRecord({ id: 'pg-new', originalText: 'Bob', normalizedKey: 'bob' }),
        ],
        counters: { PERSON: 4 },
      }),
    );
    if (!parsed.ok) throw new Error('fixture did not parse');

    expect(mergeImportedVaultRecords(vault, parsed.value.records, parsed.value.counters)).toBe(1);
    expect(vault.records.map((record) => record.id).sort()).toEqual(['pg-kept', 'pg-new']);
    expect(vault.counters.PERSON).toBe(4);
  });

  test('names exports by the UTC date of the export', () => {
    expect(vaultFileName(new Date('2026-11-02T23:30:00Z'))).toBe(
      'privacy-guardrail-vault-2026-11-02.json',
    );
  });
});
