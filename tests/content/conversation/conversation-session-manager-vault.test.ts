import { ConversationSessionManager } from '../../../src/content/conversation/conversation-session-manager';
import type { SiteAdapter } from '../../../src/content/site-adapters/site-adapter';
import {
  VAULT_STORAGE_KEY,
  type IdentityVaultData,
} from '../../../src/shared/persistence/identity-vault';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';
import type { Settings } from '../../../src/shared/protocol/settings-types';

function span(start: number, text: string, type: PiiSpan['entity_type'] = 'PERSON'): PiiSpan {
  return { start, end: start + text.length, entity_type: type, score: 0.9, text, source: 'regex' };
}

function vaultWith(id: string): IdentityVaultData {
  return {
    records: [
      {
        id,
        originalText: 'Alice',
        normalizedKey: 'alice',
        entityType: 'PERSON',
        placeholder: '[PERSON_1]',
        syntheticValue: '',
        replacementMode: 'placeholder',
        pinned: false,
        createdAt: 1,
        updatedAt: 1,
        lastSeenAt: 1,
        usageCount: 1,
      },
    ],
    counters: {},
    version: 1,
  };
}

function vaultWithSynthetic(id: string, syntheticValue: string): IdentityVaultData {
  const vault = vaultWith(id);
  vault.records[0] = { ...vault.records[0], syntheticValue, replacementMode: 'synthetic' };
  return vault;
}

async function flushAsyncWork(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}

describe('ConversationSessionManager vault ownership', () => {
  const adapter: SiteAdapter = {
    name: 'test',
    getInputElement: () => null,
    getResponseElements: () => [],
    observeResponses: jest.fn() as unknown as SiteAdapter['observeResponses'],
  };

  let store: Record<string, unknown>;
  let setMock: jest.Mock;

  function makeManager(settings: Settings = DEFAULT_SETTINGS): ConversationSessionManager {
    return new ConversationSessionManager({ adapter, getSettings: () => settings });
  }

  beforeEach(() => {
    store = {};
    setMock = jest.fn(async (update: Record<string, unknown>) => {
      Object.assign(store, update);
    });
    // The manager reads the page URL on construction; nothing else touches
    // the DOM on the paths under test.
    (globalThis as any).window = { location: { href: 'https://chat.example/c/1' } };
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async (key: string) => ({ [key]: store[key] })),
          set: setMock,
        },
      },
    };
  });

  test('persists the records a vault pass touched without a caller save', async () => {
    const manager = makeManager();

    const result = manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    await flushAsyncWork();

    expect(result.text).toBe('Hi [PERSON_1]');
    expect(manager.getVaultSnapshot().records).toHaveLength(1);
    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({
        [VAULT_STORAGE_KEY]: expect.objectContaining({
          records: [expect.objectContaining({ originalText: 'Alice', entityType: 'PERSON' })],
        }),
      }),
    );
  });

  test('hands out a snapshot that cannot mutate the managed vault', () => {
    const manager = makeManager();
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');

    const snapshot = manager.getVaultSnapshot();
    snapshot.records.length = 0;
    snapshot.counters.PERSON = 99;

    const fresh = manager.getVaultSnapshot();
    expect(fresh.records).toHaveLength(1);
    expect(fresh.counters.PERSON).not.toBe(99);
  });

  test('copies the records themselves so a caller cannot edit vault state', () => {
    const manager = makeManager();
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');

    const snapshot = manager.getVaultSnapshot();
    snapshot.records[0].originalText = 'Tampered';
    snapshot.records[0].usageCount = 42;

    const fresh = manager.getVaultSnapshot();
    expect(fresh.records[0].originalText).toBe('Alice');
    expect(fresh.records[0].usageCount).toBe(1);
  });

  test('answers synthetic presence from the vault instead of handing out a copy', () => {
    const manager = makeManager({ ...DEFAULT_SETTINGS, identityVaultEnabled: true });
    manager.adoptVaultFromStorage({ newValue: vaultWithSynthetic('s1', 'Jordan Park') });

    expect(manager.hasKnownSynthetic('Ask Jordan Park about it')).toBe(true);
    expect(manager.hasKnownSynthetic('Ask Ada about it')).toBe(false);
  });

  test('never matches an empty synthetic value', () => {
    const manager = makeManager({ ...DEFAULT_SETTINGS, identityVaultEnabled: true });
    manager.adoptVaultFromStorage({ newValue: vaultWith('p1') });

    expect(manager.hasKnownSynthetic('anything at all')).toBe(false);
  });

  test('reports no known synthetic while the identity vault is disabled', () => {
    const manager = makeManager({ ...DEFAULT_SETTINGS, identityVaultEnabled: false });
    manager.adoptVaultFromStorage({ newValue: vaultWithSynthetic('s1', 'Jordan Park') });

    expect(manager.hasKnownSynthetic('Ask Jordan Park about it')).toBe(false);
  });

  test('keeps a vault adopted while the initial read was in flight', async () => {
    const manager = makeManager({ ...DEFAULT_SETTINGS, identityVaultEnabled: true });
    let releaseVault: (value: unknown) => void = () => undefined;
    const vaultRead = new Promise((resolve) => {
      releaseVault = resolve;
    });
    const getMock = (globalThis as any).chrome.storage.local.get as jest.Mock;
    getMock.mockImplementation((key: string) =>
      key === VAULT_STORAGE_KEY ? vaultRead : Promise.resolve({}),
    );

    const initializing = manager.initializeScope();
    manager.adoptVaultFromStorage({ newValue: vaultWith('newer') });
    releaseVault({ [VAULT_STORAGE_KEY]: vaultWith('older') });
    await initializing;

    expect(manager.getVaultSnapshot().records.map((record) => record.id)).toEqual(['newer']);
  });
});
