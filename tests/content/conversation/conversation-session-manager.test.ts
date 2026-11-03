/**
 * @jest-environment jsdom
 */

import type { ConversationSessionManager as ConversationSessionManagerType } from '../../../src/content/conversation/conversation-session-manager';
import type { SiteAdapter } from '../../../src/content/site-adapters/site-adapter';
import type * as StorageModule from '../../../src/shared/persistence/conversation-records';
import type { ConversationRecord } from '../../../src/shared/persistence/conversation-records';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';
import type { Settings } from '../../../src/shared/protocol/settings-types';

import { RESPONSE_DEBOUNCE_MS } from '../../../src/content/constants';
import { VAULT_STORAGE_KEY } from '../../../src/shared/persistence/identity-vault';

let ConversationSessionManager: typeof ConversationSessionManagerType;
let storage: typeof StorageModule;

beforeAll(async () => {
  ({ ConversationSessionManager } =
    await import('../../../src/content/conversation/conversation-session-manager'));
  storage = await import('../../../src/shared/persistence/conversation-records');
});

const CONVERSATION_RECORDS_KEY = 'pg_conversation_records';

function span(start: number, text: string, type: PiiSpan['entity_type'] = 'PERSON'): PiiSpan {
  return { start, end: start + text.length, entity_type: type, score: 0.9, text, source: 'regex' };
}

function makeAdapter(overrides: Partial<SiteAdapter> = {}): SiteAdapter {
  return {
    name: 'test',
    getInputElement: () => null,
    getResponseElements: () => [],
    observeResponses: jest.fn() as unknown as SiteAdapter['observeResponses'],
    ...overrides,
  };
}

const settings = {
  identityVaultEnabled: true,
  theme: 'dark',
  debug: false,
} as unknown as Settings;

let store: Record<string, unknown>;
let sessionStore: Record<string, unknown>;

function storageArea(target: Record<string, unknown>) {
  return {
    get: jest.fn(async (key: string) => ({ [key]: target[key] })),
    set: jest.fn(async (update: Record<string, unknown>) => {
      Object.assign(target, update);
    }),
    remove: jest.fn(async (key: string) => {
      delete target[key];
    }),
  };
}

beforeEach(() => {
  store = {};
  sessionStore = {};
  window.history.replaceState({}, '', '/c/1');
  document.body.innerHTML = '';
  (globalThis as any).chrome = {
    storage: {
      local: storageArea(store),
      session: storageArea(sessionStore),
    },
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  document.body.innerHTML = '';
});

function makeManager(
  adapter: SiteAdapter = makeAdapter(),
  currentSettings: Settings = settings,
): ConversationSessionManagerType {
  return new ConversationSessionManager({
    adapter,
    getSettings: () => currentSettings,
  });
}

function conversationUrl(path: string): string {
  return `${window.location.origin}${path}`;
}

describe('conversation ledger', () => {
  test('noting emitted replacements is what puts them in scope', async () => {
    const manager = makeManager();
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    await manager.whenIdle();

    // The vault knows the token, but this session has not said it emitted it.
    expect(manager.resolveClipboard('Hi [PERSON_1]').matches).toHaveLength(0);

    manager.noteEmittedReplacements(['[PERSON_1]']);
    manager.rebuildAndSyncBanners();

    const resolved = manager.resolveClipboard('Hi [PERSON_1]');
    expect(resolved.matches).toHaveLength(1);
    expect(resolved.deAnonText).toBe('Hi Alice');
  });

  test('only the applied replacements join the ledger', async () => {
    const manager = makeManager();
    manager.anonymizePasteWithVault(
      'Alice and Bob',
      [span(0, 'Alice'), span(10, 'Bob')],
      'placeholder',
    );
    await manager.whenIdle();

    // [PERSON_2] is in the map, but this call says the pass applied only
    // [PERSON_1], so [PERSON_2] must not become resolvable on this page.
    manager.noteEmittedReplacements(['[PERSON_1]']);
    manager.rebuildAndSyncBanners();

    expect(manager.resolveClipboard('[PERSON_1]').matches).toHaveLength(1);
    expect(manager.resolveClipboard('[PERSON_2]').matches).toHaveLength(0);
  });

  test('a vault-off pass adopts its map, and noting is what puts the tokens in scope', () => {
    const manager = makeManager();

    const result = manager.anonymizePasteWithEntityMap('Hi Alice', [span(3, 'Alice')]);

    expect(result.text).toBe('Hi [PERSON_1]');
    expect(manager.getEntityMap().toStored()).toEqual({ '[PERSON_1]': 'Alice' });
    // The map holds the pair, but this session has not said it emitted it.
    expect(manager.resolveClipboard('Hi [PERSON_1]').matches).toHaveLength(0);

    manager.noteEmittedReplacements(result.replacements);
    manager.rebuildAndSyncBanners();

    expect(manager.resolveClipboard('Hi [PERSON_1]').matches).toHaveLength(1);
  });

  test('persisting files this session tokens under the conversation on screen', async () => {
    const manager = makeManager();
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    await manager.whenIdle();

    await manager.persistEmittedReplacements();

    expect(store[CONVERSATION_RECORDS_KEY]).toEqual({
      [conversationUrl('/c/1')]: ['[PERSON_1]'],
    });
  });
});

describe('conversation URL changes', () => {
  /**
   * Start URL watching with the poll interval suppressed, and return the
   * popstate handler the manager installed. Watching must poll because sites
   * also rename a conversation without a history event.
   */
  function watchUrl(manager: ConversationSessionManagerType): (event: Event) => void {
    const setIntervalSpy = jest
      .spyOn(window, 'setInterval')
      .mockReturnValue(0 as unknown as ReturnType<typeof window.setInterval>);
    const addListenerSpy = jest.spyOn(window, 'addEventListener');
    manager.watchConversationUrl();
    expect(setIntervalSpy).toHaveBeenCalled();
    const handler = addListenerSpy.mock.calls.find(([type]) => type === 'popstate')?.[1] as
      EventListener | undefined;
    expect(handler).toBeDefined();
    return handler as (event: Event) => void;
  }

  test('tokens visible at the new URL are moved there once', async () => {
    document.body.textContent = 'Hi [PERSON_1]';
    const manager = makeManager();

    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    await manager.whenIdle();
    await manager.persistEmittedReplacements();
    expect(store[CONVERSATION_RECORDS_KEY]).toEqual({
      [conversationUrl('/c/1')]: ['[PERSON_1]'],
    });

    const navigate = watchUrl(manager);

    const moveSpy = jest.spyOn(storage, 'moveConversationTokens');
    window.history.replaceState({}, '', '/c/2');
    navigate(new Event('popstate'));
    await manager.whenIdle();

    expect(moveSpy).toHaveBeenCalledTimes(1);
    expect(moveSpy).toHaveBeenCalledWith(conversationUrl('/c/1'), conversationUrl('/c/2'), [
      '[PERSON_1]',
    ]);
    expect(store[CONVERSATION_RECORDS_KEY]).toEqual({
      [conversationUrl('/c/2')]: ['[PERSON_1]'],
    });
  });

  test('a URL that is on record is a switch, so this session stops resolving what it emitted', async () => {
    // The key has been on screen as its own conversation before: the tokens
    // this session emitted belong to the conversation it is leaving, and
    // nothing else would ever take them out of scope.
    store[CONVERSATION_RECORDS_KEY] = { [conversationUrl('/c/2')]: ['[PERSON_9]'] };
    const manager = makeManager();
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    manager.rebuildAndSyncBanners();
    expect(manager.resolveClipboard('Hi [PERSON_1]').matches).toHaveLength(1);

    const navigate = watchUrl(manager);
    window.history.replaceState({}, '', '/c/2');
    navigate(new Event('popstate'));
    await manager.whenIdle();

    expect(manager.resolveClipboard('Hi [PERSON_1]').matches).toHaveLength(0);
  });

  test('a record read that finishes after the next switch is discarded', async () => {
    const manager = makeManager(makeAdapter(), {
      identityVaultEnabled: false,
      theme: 'dark',
      debug: false,
    } as Settings);
    const slowRecord = {
      tokens: ['[PERSON_2]'],
      originals: { '[PERSON_2]': 'Bob' },
    };
    const latestRecord = {
      tokens: ['[PERSON_3]'],
      originals: { '[PERSON_3]': 'Carol' },
    };
    let releaseSlowRead!: () => void;
    const slowRead = new Promise<ConversationRecord>((resolve) => {
      releaseSlowRead = () => resolve(slowRecord);
    });
    const load = jest
      .spyOn(storage, 'loadConversationRecord')
      .mockImplementation(async (url: string) =>
        url === conversationUrl('/c/2') ? slowRead : latestRecord,
      );
    const rebuild = jest.spyOn(manager, 'rebuildAndSyncBanners');

    const navigate = watchUrl(manager);
    window.history.replaceState({}, '', '/c/2');
    navigate(new Event('popstate'));
    // Move on only once /c/2's read is genuinely in flight; navigating earlier
    // would have the first adoption read /c/3 and prove nothing.
    for (let i = 0; i < 20 && load.mock.calls.length === 0; i += 1) {
      await Promise.resolve();
    }
    expect(load).toHaveBeenCalledWith(conversationUrl('/c/2'));

    window.history.replaceState({}, '', '/c/3');
    navigate(new Event('popstate'));
    releaseSlowRead();
    await manager.whenIdle();

    // The URL moved on while /c/2 was being read, so its record never reached
    // the scope; only the conversation the page settled on did.
    expect(rebuild).toHaveBeenCalledTimes(1);
    expect(manager.resolveClipboard('[PERSON_2]').matches).toHaveLength(0);
    expect(manager.resolveClipboard('[PERSON_3]').matches).toHaveLength(1);
    expect(manager.getEntityMap().toStored()).toEqual({ '[PERSON_3]': 'Carol' });
  });
});

describe('de-anonymization banners', () => {
  function replyWithToken(): HTMLElement {
    const reply = document.createElement('div');
    reply.textContent = 'Hi [PERSON_1]';
    document.body.appendChild(reply);
    return reply;
  }

  function scopedManager(adapter: SiteAdapter): ConversationSessionManagerType {
    const manager = makeManager(adapter);
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    manager.rebuildAndSyncBanners();
    return manager;
  }

  test('rebuilding the scope attaches a banner to every reply it can cover', () => {
    const reply = replyWithToken();
    const manager = makeManager(makeAdapter({ getResponseElements: () => [reply] }));
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);

    manager.rebuildAndSyncBanners();

    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(1);
  });

  test('a second attach is refused and does not duplicate the host', () => {
    const reply = replyWithToken();
    // The adapter reports no replies, so the scope rebuild attaches nothing;
    // the explicit attach below is the first one.
    const manager = scopedManager(makeAdapter());

    expect(manager.attachBanner(reply, true)).toBe(true);
    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(1);

    expect(manager.attachBanner(reply, true)).toBe(false);
    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(1);
  });

  test('growing the scope refreshes the existing banner instead of adding another', () => {
    const reply = replyWithToken();
    const manager = scopedManager(makeAdapter());
    manager.attachBanner(reply, true);

    manager.anonymizePasteWithVault('Bob', [span(0, 'Bob')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]', '[PERSON_2]']);
    manager.rebuildAndSyncBanners();

    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(1);
    expect(reply.dataset.pgBanner).toBe('attached');
  });

  test('the composer is never given a reveal banner', () => {
    const composer = document.createElement('div');
    const nested = document.createElement('div');
    nested.textContent = 'Hi [PERSON_1]';
    composer.appendChild(nested);
    document.body.appendChild(composer);

    const manager = makeManager(makeAdapter({ getInputElement: () => composer }));
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    manager.rebuildAndSyncBanners();

    expect(manager.attachBanner(nested, true)).toBe(false);
    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(0);
  });
});

describe('loose banner fallback', () => {
  function addTokenRegion(): HTMLElement {
    const region = document.createElement('div');
    region.textContent = 'Hi [PERSON_1]';
    document.body.appendChild(region);
    // The fallback refuses an ancestor that holds most of the page's text, so
    // the token must sit in a region smaller than that ceiling.
    const filler = document.createElement('div');
    filler.textContent = 'Some other text on the page, long enough to matter.';
    document.body.appendChild(filler);
    return region;
  }

  test('a token outside any matched reply gets a loose banner, removed once replies match', async () => {
    const region = addTokenRegion();
    let turns: HTMLElement[] = [];
    const manager = makeManager(makeAdapter({ getResponseElements: () => turns }), {
      identityVaultEnabled: false,
      theme: 'dark',
      debug: false,
    } as Settings);
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);

    await manager.reloadVaultAndScope();

    expect(region.dataset.pgBanner).toBe('attached');
    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(1);

    const turn = document.createElement('div');
    document.body.appendChild(turn);
    turns = [turn];
    await manager.reloadVaultAndScope();

    expect(region.dataset.pgBanner).toBeUndefined();
    expect(document.querySelectorAll('.pg-deanon-host')).toHaveLength(0);
  });
});

describe('unresolvable placeholder breadcrumb', () => {
  async function scanPageWithAnUnknownToken(debug: boolean): Promise<jest.SpyInstance> {
    const manager = makeManager(makeAdapter(), {
      identityVaultEnabled: true,
      theme: 'dark',
      debug,
    } as Settings);
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);

    const region = document.createElement('div');
    region.textContent = 'Hi [PERSON_1] and [PERSON_9]';
    document.body.appendChild(region);

    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    await manager.reloadVaultAndScope();
    return debugSpy;
  }

  test('reaches the console only while the debug setting is on', async () => {
    const debugSpy = await scanPageWithAnUnknownToken(true);

    expect(debugSpy).toHaveBeenCalledWith(
      '[PG:content] Placeholders with no known original appeared on this page.',
    );
  });

  test('stays silent while the debug setting is off', async () => {
    const debugSpy = await scanPageWithAnUnknownToken(false);

    expect(debugSpy).not.toHaveBeenCalled();
  });
});

describe('persisting emitted replacements', () => {
  function managerWithMemory(identityVaultEnabled: boolean): ConversationSessionManagerType {
    return makeManager(makeAdapter(), {
      identityVaultEnabled,
      theme: 'dark',
      debug: false,
    } as Settings);
  }

  function emitAndNote(manager: ConversationSessionManagerType): void {
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
  }

  test('with cross-session memory off, pairs go to session storage only', async () => {
    const manager = managerWithMemory(false);
    emitAndNote(manager);
    await manager.whenIdle();

    await manager.persistEmittedReplacements();

    expect(sessionStore[CONVERSATION_RECORDS_KEY]).toEqual({
      [conversationUrl('/c/1')]: { '[PERSON_1]': 'Alice' },
    });
    expect(store[CONVERSATION_RECORDS_KEY]).toBeUndefined();
  });

  test('with cross-session memory on, only tokens go to durable storage', async () => {
    const manager = managerWithMemory(true);
    emitAndNote(manager);
    await manager.whenIdle();

    await manager.persistEmittedReplacements();

    expect(store[CONVERSATION_RECORDS_KEY]).toEqual({
      [conversationUrl('/c/1')]: ['[PERSON_1]'],
    });
    expect(sessionStore[CONVERSATION_RECORDS_KEY]).toBeUndefined();
  });
});

describe('reloading the vault', () => {
  test('enabling cross-session memory makes a filed token resolvable', async () => {
    store[CONVERSATION_RECORDS_KEY] = {
      [conversationUrl('/c/1')]: ['[PERSON_1]'],
    };
    store[VAULT_STORAGE_KEY] = {
      records: [
        {
          id: 'v1',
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
          usageCount: 0,
        },
      ],
      counters: { PERSON: 1 },
      version: 1,
    };
    const live = {
      identityVaultEnabled: false,
      theme: 'dark',
      debug: false,
    } as Settings;
    const manager = makeManager(makeAdapter(), live);

    // The record names the token, but with the vault off nothing holds its
    // original, so there is nothing to reveal.
    await manager.initializeScope();
    expect(manager.resolveClipboard('[PERSON_1]').matches).toHaveLength(0);

    live.identityVaultEnabled = true;
    await manager.reloadVaultAndScope();

    const resolved = manager.resolveClipboard('[PERSON_1]');
    expect(resolved.matches).toHaveLength(1);
    expect(resolved.deAnonText).toBe('Alice');
  });
});

describe('watching the transcript', () => {
  async function flushMutations(): Promise<void> {
    for (let i = 0; i < 3; i += 1) await Promise.resolve();
  }

  test('mutations collapse into one debounced scan', async () => {
    const getResponseElements = jest.fn(() => [] as HTMLElement[]);
    const manager = makeManager(makeAdapter({ getResponseElements }));
    manager.anonymizePasteWithVault('Hi Alice', [span(3, 'Alice')], 'placeholder');
    manager.noteEmittedReplacements(['[PERSON_1]']);
    await manager.whenIdle();
    getResponseElements.mockClear();

    jest.useFakeTimers();
    try {
      manager.watchTranscript();
      // watchTranscript schedules the first scan itself.
      expect(getResponseElements).not.toHaveBeenCalled();

      document.body.appendChild(document.createElement('div'));
      document.body.appendChild(document.createElement('div'));
      await flushMutations();

      expect(getResponseElements).not.toHaveBeenCalled();
      jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);
      expect(getResponseElements).toHaveBeenCalledTimes(1);

      document.body.appendChild(document.createElement('div'));
      await flushMutations();
      jest.advanceTimersByTime(RESPONSE_DEBOUNCE_MS);
      expect(getResponseElements).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
