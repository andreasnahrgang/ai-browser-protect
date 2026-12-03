// F7 (#75): a full 0.5.0 storage state loads into the current build with no
// data loss. The fixture mirrors tag v0.5.0 exactly: the 23-field settings
// object, a plaintext vault with schema version 1 (never 2 — that byte
// pattern reads as an encryption envelope), feedback entries, and
// conversation records. Keys introduced after 0.5.0 (signed policy, audit,
// vault data key, company secrets) are absent and must be tolerated.

import {
  isVaultEnvelope,
} from '../../src/shared/crypto/vault-crypto';
import { resetVaultKeyStoreForTests } from '../../src/shared/crypto/vault-key-store';
import {
  loadIdentityVaultState,
  setupIdentityVaultEncryption,
} from '../../src/shared/identity-vault';
import {
  getFeedbackLog,
  loadConversationRecord,
  loadSettingsWithManaged,
  saveSettings,
} from '../../src/shared/storage';

const PASSPHRASE = 'correct horse battery';
const ITERATIONS = 1_000;
const CONVERSATION_URL = 'https://chatgpt.com/c/123';

// The persisted 0.5.0 settings object: every field of the interface at that
// tag, with several values deliberately off-default to prove retention.
const V0_5_0_SETTINGS = {
  enabled: true,
  debug: false,
  minConfidence: 0.7,
  sensitivityMode: 'global',
  groupThresholds: {},
  contextBoost: 0.2,
  contextWindow: 5,
  curatedUrls: [
    'https://chatgpt.com',
    'https://chat.openai.com',
    'https://claude.ai',
    'https://gemini.google.com',
  ],
  allowlist: [],
  blocklist: [],
  nerProvider: 'transformers',
  nerModel: 'bardsai',
  nerWebGpuDtype: 'q4f16',
  groupsEnabled: {
    Identity: true,
    Contact: true,
    Financial: true,
    Network: true,
    Location: true,
    Password: true,
    Organization: true,
    'Low-signal': false,
  },
  defaultReplacementMode: 'placeholder',
  identityVaultEnabled: false,
  theme: 'dark',
  clipboardInterceptEnabled: false,
  skipCodeBlocks: true,
  cancelDetectionBehavior: 'ask',
  localAiUnloadTimeoutMs: 600000,
  keepLocalAiLoadedWhileActive: false,
  autoWarmLocalAiOnActiveSupportedPage: false,
};

// A plaintext 0.5.0 vault: schema version 1, records byte-identical to the
// current IdentityRecord contract.
const V0_5_0_VAULT = {
  records: [
    {
      id: 'rec-1',
      originalText: 'Alice Example',
      normalizedKey: 'alice example',
      entityType: 'PERSON',
      placeholder: 'PERSON_1',
      syntheticValue: 'Anna Becker',
      replacementMode: 'placeholder',
      pinned: false,
      createdAt: 1730000000000,
      updatedAt: 1730000000000,
      lastSeenAt: 1730000000000,
      usageCount: 3,
    },
    {
      id: 'rec-2',
      originalText: 'alice@example.com',
      normalizedKey: 'alice@example.com',
      entityType: 'EMAIL',
      placeholder: 'EMAIL_1',
      syntheticValue: 'anna@beispiel.de',
      replacementMode: 'synthetic',
      pinned: true,
      createdAt: 1730000001000,
      updatedAt: 1730000001000,
      lastSeenAt: 1730000001000,
      usageCount: 1,
    },
  ],
  counters: { PERSON: 1, EMAIL: 1 },
  version: 1,
};

const V0_5_0_FEEDBACK = [
  {
    text: 'Marta Musterfrau',
    detectedType: 'PERSON',
    correctedType: 'EMAIL',
    context: 'review-overlay',
    timestamp: 1730000002000,
  },
  {
    text: 'Kundennummer 4711',
    detectedType: 'CUSTOM_SECRET',
    correctedType: 'NOT_PII',
    context: 'rule-test',
    timestamp: 1730000003000,
  },
];

// 0.5.0 wrote token lists in local storage and token->original pairs in the
// session area for the same conversation.
const V0_5_0_CONVERSATION_TOKENS = ['PERSON_1', 'EMAIL_1'];
const V0_5_0_CONVERSATION_PAIRS = {
  PERSON_1: 'Alice Example',
  EMAIL_1: 'alice@example.com',
};

function seedV050State(
  localBacking: Record<string, unknown>,
  sessionBacking: Record<string, unknown>,
) {
  localBacking.pg_settings = { ...V0_5_0_SETTINGS, groupsEnabled: { ...V0_5_0_SETTINGS.groupsEnabled } };
  localBacking.pg_identity_vault = JSON.parse(JSON.stringify(V0_5_0_VAULT));
  localBacking.pg_feedback = JSON.parse(JSON.stringify(V0_5_0_FEEDBACK));
  localBacking.pg_conversation_records = { [CONVERSATION_URL]: [...V0_5_0_CONVERSATION_TOKENS] };
  sessionBacking.pg_conversation_records = { [CONVERSATION_URL]: { ...V0_5_0_CONVERSATION_PAIRS } };
  sessionBacking.pg_page_status_chip_minimized = true;
}

function backStorageArea(backing: Record<string, unknown>) {
  return {
    get: async (key?: string | string[] | null) => {
      const keys = key == null ? Object.keys(backing) : Array.isArray(key) ? key : [key];
      const result: Record<string, unknown> = {};
      for (const k of keys) {
        if (k in backing) {
          result[k] = backing[k];
        }
      }
      return result;
    },
    set: async (data: Record<string, unknown>) => {
      Object.assign(backing, data);
    },
    remove: async (key: string | string[]) => {
      for (const k of Array.isArray(key) ? key : [key]) {
        delete backing[k];
      }
    },
  };
}

describe('migration from 0.5.0 storage', () => {
  let localBacking: Record<string, unknown>;
  let sessionBacking: Record<string, unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    localBacking = {};
    sessionBacking = {};
    seedV050State(localBacking, sessionBacking);
    resetVaultKeyStoreForTests();

    (chrome.storage.local.get as jest.Mock).mockImplementation(backStorageArea(localBacking).get);
    (chrome.storage.local.set as jest.Mock).mockImplementation(backStorageArea(localBacking).set);
    (chrome.storage.local.remove as jest.Mock).mockImplementation(backStorageArea(localBacking).remove);
    (chrome.storage.session.get as jest.Mock).mockImplementation(backStorageArea(sessionBacking).get);
    (chrome.storage.session.set as jest.Mock).mockImplementation(backStorageArea(sessionBacking).set);
    (chrome.storage.session.remove as jest.Mock).mockImplementation(backStorageArea(sessionBacking).remove);
  });

  test('loads the 0.5.0 settings object with no field loss', async () => {
    const { settings, managed } = await loadSettingsWithManaged();

    expect(managed.active).toBeFalsy();
    expect(settings.minConfidence).toBe(0.7);
    expect(settings.contextBoost).toBe(0.2);
    expect(settings.debug).toBe(false);
    expect(settings.identityVaultEnabled).toBe(false);
    expect(settings.clipboardInterceptEnabled).toBe(false);
    expect(settings.skipCodeBlocks).toBe(true);
    expect(settings.keepLocalAiLoadedWhileActive).toBe(false);
    expect(settings.curatedUrls).toEqual(expect.arrayContaining(V0_5_0_SETTINGS.curatedUrls));

    // The current build is a strict superset: the enterprise fields exist.
    expect('failClosed' in settings).toBe(true);
    expect('auditEnabled' in settings).toBe(true);
  });

  test('saving after migration keeps every 0.5.0 value and touches nothing else', async () => {
    await saveSettings({ minConfidence: 0.9 });

    const { settings } = await loadSettingsWithManaged();
    expect(settings.minConfidence).toBe(0.9);
    expect(settings.contextBoost).toBe(0.2);
    expect(settings.skipCodeBlocks).toBe(true);
    expect(settings.identityVaultEnabled).toBe(false);

    // A settings write must not touch the other stores.
    expect(localBacking.pg_identity_vault).toEqual(V0_5_0_VAULT);
    expect(localBacking.pg_feedback).toEqual(V0_5_0_FEEDBACK);
  });

  test('reads the 0.5.0 plaintext vault, then migrates it without record loss', async () => {
    const plain = await loadIdentityVaultState();
    expect(plain.encrypted).toBe(false);
    expect(plain.locked).toBe(false);
    expect(plain.data.records).toHaveLength(2);
    expect(plain.data.records.map((r) => r.originalText)).toEqual(['Alice Example', 'alice@example.com']);

    await setupIdentityVaultEncryption(PASSPHRASE, { iterations: ITERATIONS });

    // The stored vault is now an envelope; no plaintext PII remains at rest.
    expect(isVaultEnvelope(localBacking.pg_identity_vault)).toBe(true);
    expect(JSON.stringify(localBacking.pg_identity_vault)).not.toContain('Alice Example');
    expect(sessionBacking.pg_vault_dek).toBeTruthy();

    // The migrated vault still carries both records, their metadata, and the
    // counters — the "without data loss" guarantee of the upgrade.
    const migrated = await loadIdentityVaultState();
    expect(migrated.encrypted).toBe(true);
    expect(migrated.locked).toBe(false);
    expect(migrated.data.records).toHaveLength(2);
    expect(migrated.data.records.map((r) => r.originalText)).toEqual(['Alice Example', 'alice@example.com']);
    expect(migrated.data.records[0].placeholder).toBe('PERSON_1');
    expect(migrated.data.records[1].syntheticValue).toBe('anna@beispiel.de');
    expect(migrated.data.counters.PERSON).toBe(1);
    expect(migrated.data.counters.EMAIL).toBe(1);
  });

  test('returns the 0.5.0 feedback entries verbatim', async () => {
    const log = await getFeedbackLog();
    expect(log).toEqual(V0_5_0_FEEDBACK);
  });

  test('keeps the 0.5.0 conversation records readable', async () => {
    const record = await loadConversationRecord(CONVERSATION_URL);
    const serialized = JSON.stringify(record);
    for (const token of V0_5_0_CONVERSATION_TOKENS) {
      expect(serialized).toContain(token);
    }
    expect(serialized).toContain('Alice Example');
  });
});
