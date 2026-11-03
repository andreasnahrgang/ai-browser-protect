import {
  emptyVaultData,
  normalizeKey,
  upsertEntity,
  findRecord,
  applyRecordPatch,
  applyRecordDelete,
  recordsByRecency,
  activeReplacement,
  removeVaultRecord,
  removeVaultRecordsFromStorage,
  loadIdentityVault,
  mergeImportedVaultRecords,
  parseIdentityVault,
  recordVaultUsage,
  saveIdentityVault,
  type IdentityVaultData,
  type IdentityRecord,
} from '../../../src/shared/persistence/identity-vault';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';
import type { EntityType } from '../../../src/shared/protocol/entity-types';

function makeSpan(entityType: string, text: string): PiiSpan {
  return {
    start: 0,
    end: text.length,
    entity_type: entityType as any,
    score: 0.9,
    text,
    source: 'regex',
  };
}

describe('identity-vault', () => {
  describe('normalizeKey', () => {
    test('lowercases and collapses whitespace', () => {
      expect(normalizeKey('John  Doe')).toBe('john doe');
      expect(normalizeKey('  John Doe  ')).toBe('john doe');
      expect(normalizeKey('JOHN DOE')).toBe('john doe');
    });

    test('handles unicode', () => {
      expect(normalizeKey('Anna Müller')).toBe('anna müller');
    });
  });

  describe('emptyVaultData', () => {
    test('returns a fresh, empty vault', () => {
      const v = emptyVaultData();
      expect(v.records).toEqual([]);
      expect(v.counters).toEqual({});
      expect(v.version).toBe(1);
    });
  });

  describe('upsertEntity', () => {
    test('creates a new record on first insertion', () => {
      const data = emptyVaultData();
      const result = upsertEntity(data, makeSpan('PERSON', 'Alice'));
      expect(result.created).toBe(true);
      expect(result.record.originalText).toBe('Alice');
      expect(result.record.entityType).toBe('PERSON');
      expect(result.record.placeholder).toBe('[PERSON_1]');
      expect(result.record.replacementMode).toBe('placeholder');
      expect(result.record.usageCount).toBe(1);
      expect(data.records).toHaveLength(1);
    });

    test('reuses existing record for same text + type', () => {
      const data = emptyVaultData();
      const r1 = upsertEntity(data, makeSpan('PERSON', 'Alice'));
      const r2 = upsertEntity(data, makeSpan('PERSON', 'Alice'));
      expect(r2.created).toBe(false);
      expect(r2.record.id).toBe(r1.record.id);
      expect(r2.record.usageCount).toBe(2);
      expect(data.records).toHaveLength(1);
    });

    test('reuses existing record for case/whitespace variants', () => {
      const data = emptyVaultData();
      const r1 = upsertEntity(data, makeSpan('PERSON', 'Alice'));
      const r2 = upsertEntity(data, makeSpan('PERSON', '  ALICE '));
      expect(r2.created).toBe(false);
      expect(r2.record.id).toBe(r1.record.id);
    });

    test('treats same text different type as separate records', () => {
      const data = emptyVaultData();
      // "Berlin" could be LOCATION or ORGANIZATION (e.g. Berlin TU)
      const loc = upsertEntity(data, makeSpan('LOCATION', 'Berlin'));
      const org = upsertEntity(data, makeSpan('ORGANIZATION', 'Berlin'));
      expect(loc.record.id).not.toBe(org.record.id);
      expect(data.records).toHaveLength(2);
    });

    test('placeholder counter advances per type independently', () => {
      const data = emptyVaultData();
      const p1 = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      const p2 = upsertEntity(data, makeSpan('PERSON', 'Bob')).record;
      const e1 = upsertEntity(data, makeSpan('EMAIL', 'a@b.com')).record;
      expect(p1.placeholder).toBe('[PERSON_1]');
      expect(p2.placeholder).toBe('[PERSON_2]');
      expect(e1.placeholder).toBe('[EMAIL_1]');
    });

    test('synthetic value is pre-generated for capable types', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      expect(r.syntheticValue).toBeTruthy();
      expect(r.syntheticValue).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+/);
    });

    test('synthetic value is empty string for opt-out types', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PASSWORD', 'hunter2')).record;
      expect(r.syntheticValue).toBe('');
    });

    test('records lastSeenAt and usageCount on reuse', () => {
      const data = emptyVaultData();
      upsertEntity(data, makeSpan('PERSON', 'Alice'), undefined, 1000);
      const r2 = upsertEntity(data, makeSpan('PERSON', 'Alice'), undefined, 5000);
      expect(r2.record.usageCount).toBe(2);
      expect(r2.record.lastSeenAt).toBe(5000);
      expect(r2.record.createdAt).toBe(1000);
    });

    test('default mode seeds new records', () => {
      const data = emptyVaultData();
      const synthetic = upsertEntity(data, makeSpan('PERSON', 'Alice'), 'synthetic', 0);
      const placeholder = upsertEntity(data, makeSpan('PERSON', 'Bob'), 'placeholder', 0);
      expect(synthetic.record.replacementMode).toBe('synthetic');
      expect(placeholder.record.replacementMode).toBe('placeholder');
    });

    test('default mode never rewrites an existing record', () => {
      const data = emptyVaultData();
      const first = upsertEntity(data, makeSpan('PERSON', 'Alice'), 'placeholder', 0);
      const second = upsertEntity(data, makeSpan('PERSON', 'Alice'), 'synthetic', 1);
      expect(second.created).toBe(false);
      expect(second.record.replacementMode).toBe('placeholder');
      expect(second.record.syntheticValue).toBe(first.record.syntheticValue);
    });

    test('default synthetic falls back to placeholder for opt-out types', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PASSWORD', 'hunter2'), 'synthetic', 0);
      expect(r.record.replacementMode).toBe('placeholder');
    });
  });

  describe('findRecord', () => {
    test('returns undefined for missing entry', () => {
      const data = emptyVaultData();
      expect(findRecord(data, 'Nobody', 'PERSON')).toBeUndefined();
    });

    test('finds by normalized key', () => {
      const data = emptyVaultData();
      upsertEntity(data, makeSpan('PERSON', 'John Doe'));
      expect(findRecord(data, 'JOHN DOE', 'PERSON')).toBeDefined();
      expect(findRecord(data, '  john   doe  ', 'PERSON')).toBeDefined();
    });

    test('does not cross types', () => {
      const data = emptyVaultData();
      upsertEntity(data, makeSpan('PERSON', 'Alice'));
      expect(findRecord(data, 'Alice', 'EMAIL')).toBeUndefined();
    });
  });

  describe('applyRecordPatch', () => {
    test('updates replacement mode', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      const updated = applyRecordPatch(data, r.id, { replacementMode: 'synthetic' });
      expect(updated?.replacementMode).toBe('synthetic');
    });

    test('forces placeholder mode when no synthetic available', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PASSWORD', 'hunter2')).record;
      const updated = applyRecordPatch(data, r.id, { replacementMode: 'synthetic' });
      // syntheticValue is empty for PASSWORD, so synthetic should be coerced back.
      expect(updated?.replacementMode).toBe('placeholder');
    });

    test('updates synthetic value', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      const updated = applyRecordPatch(data, r.id, { syntheticValue: 'Custom Name' });
      expect(updated?.syntheticValue).toBe('Custom Name');
    });

    test('toggles pinned flag', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      expect(r.pinned).toBe(false);
      const updated = applyRecordPatch(data, r.id, { pinned: true });
      expect(updated?.pinned).toBe(true);
    });

    test('returns undefined for missing id', () => {
      const data = emptyVaultData();
      expect(applyRecordPatch(data, 'nonexistent', { pinned: true })).toBeUndefined();
    });
  });

  describe('applyRecordDelete', () => {
    test('removes by id', () => {
      const data = emptyVaultData();
      const r = upsertEntity(data, makeSpan('PERSON', 'Alice')).record;
      expect(applyRecordDelete(data, r.id)).toBe(true);
      expect(data.records).toHaveLength(0);
    });

    test('returns false for missing id', () => {
      const data = emptyVaultData();
      expect(applyRecordDelete(data, 'nonexistent')).toBe(false);
    });
  });

  describe('recordsByRecency', () => {
    test('sorts by lastSeenAt descending', () => {
      const data = emptyVaultData();
      upsertEntity(data, makeSpan('PERSON', 'Alice'), undefined, 1000);
      upsertEntity(data, makeSpan('PERSON', 'Bob'), undefined, 3000);
      upsertEntity(data, makeSpan('PERSON', 'Carol'), undefined, 2000);
      const sorted = recordsByRecency(data);
      expect(sorted.map((r) => r.originalText)).toEqual(['Bob', 'Carol', 'Alice']);
    });
  });

  describe('activeReplacement', () => {
    test('returns the placeholder for a placeholder-mode record', () => {
      const r: IdentityRecord = {
        id: 'x',
        originalText: 'Alice',
        normalizedKey: 'alice',
        entityType: 'PERSON',
        placeholder: '[PERSON_1]',
        syntheticValue: 'Jordan Park',
        replacementMode: 'placeholder',
        pinned: false,
        createdAt: 0,
        updatedAt: 0,
        lastSeenAt: 0,
        usageCount: 1,
      };
      expect(activeReplacement(r)).toBe('[PERSON_1]');
    });

    test('returns synthetic when record opts in', () => {
      const r: IdentityRecord = {
        id: 'x',
        originalText: 'Alice',
        normalizedKey: 'alice',
        entityType: 'PERSON',
        placeholder: '[PERSON_1]',
        syntheticValue: 'Jordan Park',
        replacementMode: 'synthetic',
        pinned: false,
        createdAt: 0,
        updatedAt: 0,
        lastSeenAt: 0,
        usageCount: 1,
      };
      expect(activeReplacement(r)).toBe('Jordan Park');
    });

    test('falls back to placeholder when synthetic empty', () => {
      const r: IdentityRecord = {
        id: 'x',
        originalText: 'pwd',
        normalizedKey: 'pwd',
        entityType: 'PASSWORD',
        placeholder: '[PASSWORD_1]',
        syntheticValue: '',
        replacementMode: 'synthetic',
        pinned: false,
        createdAt: 0,
        updatedAt: 0,
        lastSeenAt: 0,
        usageCount: 1,
      };
      expect(activeReplacement(r)).toBe('[PASSWORD_1]');
    });
  });

  describe('storage round-trip', () => {
    let storageBacking: Record<string, unknown> = {};
    let savedSetCalls: any[];

    beforeEach(() => {
      storageBacking = {};
      savedSetCalls = [];
      (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
        const result: Record<string, unknown> = {};
        if (typeof key === 'string' && key in storageBacking) {
          result[key] = storageBacking[key];
        }
        return result;
      });
      (chrome.storage.local.set as jest.Mock).mockImplementation(
        async (data: Record<string, unknown>) => {
          savedSetCalls.push(data);
          Object.assign(storageBacking, data);
        },
      );
      (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
        delete storageBacking[key];
      });
    });

    test('save then load returns the same data', async () => {
      const data = emptyVaultData();
      upsertEntity(data, makeSpan('PERSON', 'Alice'));
      upsertEntity(data, makeSpan('EMAIL', 'a@b.com'));

      await saveIdentityVault(data);
      const loaded = await loadIdentityVault();

      expect(loaded.records).toHaveLength(2);
      expect(loaded.records[0].originalText).toBe('Alice');
      expect(loaded.records[1].originalText).toBe('a@b.com');
    });

    test('load returns empty vault when storage empty', async () => {
      const loaded = await loadIdentityVault();
      expect(loaded.records).toEqual([]);
    });

    test('load falls back to an empty vault when the storage read rejects', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(
        new Error('Extension context invalidated'),
      );

      await expect(loadIdentityVault()).resolves.toEqual(emptyVaultData());
      expect(warn).toHaveBeenCalledWith(
        '[PG:vault] vault load failed; continuing with an empty vault',
        expect.any(Error),
      );
      warn.mockRestore();
    });

    test('a failed merge-base read aborts saveIdentityVault without writing', async () => {
      const stored = emptyVaultData();
      upsertEntity(stored, makeSpan('PERSON', 'Alice'));
      storageBacking['pg_identity_vault'] = stored;
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(new Error('read failed'));

      await expect(saveIdentityVault(emptyVaultData())).rejects.toThrow('read failed');

      expect(savedSetCalls).toHaveLength(0);
      expect(storageBacking['pg_identity_vault']).toEqual(stored);
    });

    test('a failed merge-base read aborts recordVaultUsage without writing', async () => {
      const stored = emptyVaultData();
      upsertEntity(stored, makeSpan('PERSON', 'Alice'));
      storageBacking['pg_identity_vault'] = stored;
      const touched = emptyVaultData();
      const bob = upsertEntity(touched, makeSpan('PERSON', 'Bob')).record;
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(new Error('read failed'));

      await expect(recordVaultUsage([bob], { PERSON: 2 })).rejects.toThrow('read failed');

      expect(savedSetCalls).toHaveLength(0);
      expect(storageBacking['pg_identity_vault']).toEqual(stored);
    });

    test('a failed merge-base read aborts removeVaultRecordsFromStorage without writing', async () => {
      const stored = emptyVaultData();
      const alice = upsertEntity(stored, makeSpan('PERSON', 'Alice')).record;
      storageBacking['pg_identity_vault'] = stored;
      (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(new Error('read failed'));

      await expect(removeVaultRecordsFromStorage([alice.id])).rejects.toThrow('read failed');

      expect(savedSetCalls).toHaveLength(0);
      expect(storageBacking['pg_identity_vault']).toEqual(stored);
    });

    test('drops malformed records during load', async () => {
      storageBacking['pg_identity_vault'] = {
        records: [
          { invalid: true }, // missing required fields
          {
            id: 'good',
            originalText: 'Alice',
            normalizedKey: 'alice',
            entityType: 'PERSON',
            placeholder: '[PERSON_1]',
            syntheticValue: 'Jordan Park',
            replacementMode: 'placeholder',
            pinned: false,
            createdAt: 0,
            updatedAt: 0,
            lastSeenAt: 0,
            usageCount: 1,
          },
        ],
        counters: { PERSON: 1 },
        version: 1,
      };
      const loaded = await loadIdentityVault();
      expect(loaded.records).toHaveLength(1);
      expect(loaded.records[0].id).toBe('good');
    });

    test('drops records and counters whose entity type left the taxonomy', async () => {
      storageBacking['pg_identity_vault'] = {
        records: [
          {
            id: 'retired',
            originalText: 'Alice',
            normalizedKey: 'alice',
            entityType: 'RETIRED_TYPE',
            placeholder: '[PERSON_1]',
            syntheticValue: '',
            replacementMode: 'placeholder',
            pinned: false,
            createdAt: 0,
            updatedAt: 0,
            lastSeenAt: 0,
            usageCount: 1,
          },
        ],
        counters: { PERSON: 3, RETIRED_TYPE: 9 },
        version: 1,
      };
      const loaded = await loadIdentityVault();
      expect(loaded.records).toEqual([]);
      expect(loaded.counters).toEqual({ PERSON: 3 });
    });

    test('parseIdentityVault returns an empty vault for missing or non-object values', () => {
      expect(parseIdentityVault(undefined)).toEqual(emptyVaultData());
      expect(parseIdentityVault('garbage')).toEqual(emptyVaultData());
      expect(parseIdentityVault({ records: 'not-an-array', counters: [] })).toEqual(
        emptyVaultData(),
      );
    });

    test('drops records whose optional notes value is not a string', () => {
      const parsed = parseIdentityVault({
        records: [makeRecord({ id: 'pg-kept', notes: 'keep me' }), { ...makeRecord(), notes: 42 }],
        counters: {},
        version: 1,
      });

      expect(parsed.records).toHaveLength(1);
      expect(parsed.records[0]).toMatchObject({ id: 'pg-kept', notes: 'keep me' });
    });
  });

  describe('cross-session consistency scenario', () => {
    test('same identity pasted twice gets the same placeholder', () => {
      // Simulate: paste once in ChatGPT (vault is empty initially).
      const vault = emptyVaultData();
      const first = upsertEntity(vault, makeSpan('PERSON', 'John Doe'));

      // Now simulate later: same vault loaded in Claude. Same paste.
      const second = upsertEntity(vault, makeSpan('PERSON', 'John Doe'));

      // Same record, same placeholder, no counter advancement.
      expect(second.record.id).toBe(first.record.id);
      expect(second.record.placeholder).toBe('[PERSON_1]');
      expect(vault.counters.PERSON).toBe(1);
    });

    test('two different identities get different placeholders even cross-session', () => {
      const vault = emptyVaultData();
      const a = upsertEntity(vault, makeSpan('PERSON', 'John Doe'));
      // Imagine save/load round-trip happens here in the real flow.
      const b = upsertEntity(vault, makeSpan('PERSON', 'Jane Smith'));
      expect(a.record.placeholder).toBe('[PERSON_1]');
      expect(b.record.placeholder).toBe('[PERSON_2]');
    });
  });
});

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

// Content scripts (one per tab) and the options page all persist the vault.
// These tests pin the read-merge-write contract that keeps them from
// clobbering each other's records, usage counts, and placeholder counters.
describe('identity-vault concurrent persistence', () => {
  let storageBacking: Record<string, unknown>;

  beforeEach(() => {
    storageBacking = {};
    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (typeof key === 'string' && key in storageBacking) {
        result[key] = storageBacking[key];
      }
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(
      async (data: Record<string, unknown>) => {
        Object.assign(storageBacking, data);
      },
    );
  });

  function storeVault(data: IdentityVaultData): void {
    storageBacking['pg_identity_vault'] = data;
  }

  test('a stale options snapshot keeps identities another context created', async () => {
    const createdElsewhere = makeRecord({
      id: 'pg-new',
      originalText: 'Bob',
      normalizedKey: 'bob',
      placeholder: '[PERSON_1]',
    });
    storeVault({ records: [createdElsewhere], counters: { PERSON: 1 }, version: 1 });

    const staleSnapshot = emptyVaultData();
    upsertEntity(staleSnapshot, makeSpan('EMAIL', 'a@b.com'));
    await saveIdentityVault(staleSnapshot);

    const loaded = await loadIdentityVault();
    expect(loaded.records.map((record) => record.id)).toEqual(
      expect.arrayContaining(['pg-new', staleSnapshot.records[0].id]),
    );
  });

  test('counters only move forward', async () => {
    storeVault({ records: [], counters: { PERSON: 5 }, version: 1 });

    const snapshot = emptyVaultData();
    snapshot.counters.PERSON = 3;
    snapshot.counters.EMAIL = 2;
    await saveIdentityVault(snapshot);

    const loaded = await loadIdentityVault();
    expect(loaded.counters).toEqual({ PERSON: 5, EMAIL: 2 });
  });

  test('a conflict keeps the explicit writer content but never loses usage', async () => {
    storeVault({
      records: [
        makeRecord({
          usageCount: 4,
          lastSeenAt: 200,
          updatedAt: 50,
          pinned: true,
          notes: 'keep me',
        }),
      ],
      counters: {},
      version: 1,
    });

    const snapshot = emptyVaultData();
    snapshot.records = [
      makeRecord({ usageCount: 2, lastSeenAt: 100, updatedAt: 10, pinned: false }),
    ];
    await saveIdentityVault(snapshot);

    const [record] = (await loadIdentityVault()).records;
    expect(record.usageCount).toBe(4);
    expect(record.lastSeenAt).toBe(200);
    expect(record.updatedAt).toBe(50);
    expect(record.pinned).toBe(false);
    expect(record.notes).toBeUndefined();
  });

  test('usage writes leave user-owned fields from storage untouched', async () => {
    storeVault({
      records: [
        makeRecord({
          usageCount: 1,
          lastSeenAt: 10,
          pinned: true,
          notes: 'keep me',
          replacementMode: 'synthetic',
        }),
      ],
      counters: { PERSON: 1 },
      version: 1,
    });

    const staleCopy = makeRecord({
      usageCount: 3,
      lastSeenAt: 30,
      pinned: false,
      replacementMode: 'placeholder',
    });
    await recordVaultUsage([staleCopy], { PERSON: 1 });

    const [record] = (await loadIdentityVault()).records;
    expect(record.usageCount).toBe(3);
    expect(record.lastSeenAt).toBe(30);
    expect(record.pinned).toBe(true);
    expect(record.notes).toBe('keep me');
    expect(record.replacementMode).toBe('synthetic');
  });

  test('usage writes append new identities and advance counters', async () => {
    storeVault(emptyVaultData());

    const fresh = makeRecord({
      id: 'pg-fresh',
      originalText: 'Carol',
      normalizedKey: 'carol',
    });
    await recordVaultUsage([fresh], { PERSON: 2 });

    const loaded = await loadIdentityVault();
    expect(loaded.records.map((record) => record.id)).toEqual(['pg-fresh']);
    expect(loaded.counters.PERSON).toBe(2);
  });

  test('writes from one context are serialized', async () => {
    storeVault(emptyVaultData());

    await Promise.all([
      recordVaultUsage([makeRecord({ id: 'pg-a', placeholder: '[PERSON_1]' })], { PERSON: 1 }),
      recordVaultUsage([makeRecord({ id: 'pg-b', placeholder: '[PERSON_2]' })], { PERSON: 2 }),
    ]);

    const loaded = await loadIdentityVault();
    expect(loaded.records.map((record) => record.id).sort()).toEqual(['pg-a', 'pg-b']);
    expect(loaded.counters.PERSON).toBe(2);
  });

  test('removeVaultRecordsFromStorage removes only the requested ids', async () => {
    storeVault({
      records: [makeRecord({ id: 'pg-a' }), makeRecord({ id: 'pg-b' })],
      counters: {},
      version: 1,
    });

    await removeVaultRecordsFromStorage(['pg-a']);

    const loaded = await loadIdentityVault();
    expect(loaded.records.map((record) => record.id)).toEqual(['pg-b']);
  });

  test('removeVaultRecord removes a single id', async () => {
    storeVault({
      records: [makeRecord({ id: 'pg-a' }), makeRecord({ id: 'pg-b' })],
      counters: {},
      version: 1,
    });

    await removeVaultRecord('pg-a');

    const loaded = await loadIdentityVault();
    expect(loaded.records.map((record) => record.id)).toEqual(['pg-b']);
  });
});

// Vault files are user-supplied. Import must be additive: a file can add
// identities, but it can never replace or unpin one already in the vault.
describe('mergeImportedVaultRecords', () => {
  test('appends valid records and recomputes their lookup key', () => {
    const target = emptyVaultData();

    const added = mergeImportedVaultRecords(
      target,
      [makeRecord({ id: 'pg-new', originalText: 'Carol  Smith', normalizedKey: 'stale' })],
      { PERSON: 4 },
    );

    expect(added).toBe(1);
    expect(target.records[0]).toMatchObject({ id: 'pg-new', normalizedKey: 'carol smith' });
    expect(target.counters).toEqual({ PERSON: 4 });
  });

  test('never overwrites an existing record by id or identity', () => {
    const target = emptyVaultData();
    target.records = [makeRecord({ id: 'pg-keep', pinned: true, notes: 'keep me', usageCount: 5 })];

    const added = mergeImportedVaultRecords(target, [
      makeRecord({
        id: 'pg-keep',
        originalText: 'Alice Clone',
        normalizedKey: 'alice clone',
        pinned: false,
        usageCount: 99,
      }),
      // Same identity as the existing record, different id.
      makeRecord({ id: 'pg-other', originalText: 'ALICE', normalizedKey: 'alice' }),
    ]);

    expect(added).toBe(0);
    expect(target.records).toHaveLength(1);
    expect(target.records[0]).toMatchObject({
      id: 'pg-keep',
      pinned: true,
      notes: 'keep me',
      usageCount: 5,
    });
  });

  test('skips malformed entries and non-array input', () => {
    const target = emptyVaultData();

    expect(mergeImportedVaultRecords(target, { records: 'nope' })).toBe(0);
    expect(mergeImportedVaultRecords(target, [{ id: 'broken' }, null, 7])).toBe(0);
    expect(
      mergeImportedVaultRecords(target, [
        makeRecord({ id: 'pg-retired', entityType: 'RETIRED_TYPE' as EntityType }),
      ]),
    ).toBe(0);
    expect(target.records).toEqual([]);
  });

  test('counters take the maximum and ignore unusable values', () => {
    const target = emptyVaultData();
    target.counters = { PERSON: 5, EMAIL: 1 };

    mergeImportedVaultRecords(target, [], {
      PERSON: 3,
      EMAIL: 7,
      LOCATION: -2,
      PHONE: Number.NaN,
      URL: 'not-a-number',
      RETIRED_TYPE: 9,
    });

    expect(target.counters).toEqual({ PERSON: 5, EMAIL: 7 });
  });

  test('skips duplicates inside the imported file too', () => {
    const target = emptyVaultData();

    const added = mergeImportedVaultRecords(target, [
      makeRecord({ id: 'pg-once' }),
      makeRecord({ id: 'pg-once' }),
    ]);

    expect(added).toBe(1);
    expect(target.records).toHaveLength(1);
  });
});
