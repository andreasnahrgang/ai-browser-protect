import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type { SystemCompatibilityStatus } from '../../src/shared/protocol/message-types';
import type { Settings } from '../../src/shared/protocol/settings-types';

import { DEBUG_SCENARIOS, type DebugSystemCheckScenario } from '../../src/options/debug-scenarios';
import { allowlistConflictMessage } from '../../src/shared/detection/list-conflicts';
import type {
  IdentityRecord,
  IdentityVaultData,
} from '../../src/shared/persistence/identity-vault';

const SETTINGS_KEY = 'pg_settings';
const VAULT_KEY = 'pg_identity_vault';
const SYSTEM_CHECK_KEY = 'pg_system_check';

type OptionsModel = ReturnType<typeof import('../../src/options/options-model').createOptionsModel>;

type SendMessageHandler = (message: any) => unknown;

type StorageChangedListener = (
  changes: Record<string, { newValue?: unknown }>,
  areaName: string,
) => void;

interface Harness {
  store: Record<string, unknown>;
  sendMessage: jest.Mock;
  confirm: jest.Mock;
  changedListeners: StorageChangedListener[];
  /** Number of `chrome.storage.local.set` calls so far. */
  writes: () => number;
}

const clone = <T>(value: T): T => structuredClone(value);

function okStatus(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    checkedAt: 0,
    browserMemoryGb: 32,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'not-loaded',
    criticalModal: 'none',
    lowMemoryOverride: false,
    ...overrides,
  };
}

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

function makeVault(records: IdentityRecord[], counters: IdentityVaultData['counters'] = {}) {
  return { records, counters, version: 1 };
}

/** Confirmation the next model is constructed with; set by `setupHarness`. */
let confirmAction: jest.Mock = jest.fn(async () => false);

function setupHarness(
  opts: {
    settings?: Partial<Settings>;
    vault?: IdentityVaultData;
    status?: SystemCompatibilityStatus;
    handle?: SendMessageHandler;
  } = {},
): Harness {
  jest.resetModules();
  const status = opts.status ?? okStatus();
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: clone({ ...DEFAULT_SETTINGS, ...opts.settings }),
  };
  if (opts.vault) store[VAULT_KEY] = clone(opts.vault);

  const set = jest.fn(async (value: Record<string, unknown>) => {
    Object.assign(store, clone(value));
  });

  const sendMessage = jest.fn(async (message: any) => {
    const handled = opts.handle?.(message);
    if (handled !== undefined) return handled;
    switch (message?.type) {
      case 'GET_SYSTEM_COMPATIBILITY_STATUS':
        return { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: status };
      case 'SET_LOCAL_AI_DETECTION': {
        // The background persists the provider change; mirror that so the
        // reload the model performs afterwards observes it.
        const current = store[SETTINGS_KEY] as Settings;
        store[SETTINGS_KEY] = {
          ...current,
          nerProvider: message.payload.enabled ? 'transformers' : 'off',
        };
        return { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: status };
      }
      case 'WARM_UP_LOCAL_AI':
        return { type: 'NER_STATUS', payload: { mode: 'transformers', state: 'ready' } };
      default:
        return { ok: true };
    }
  });

  const confirm = jest.fn(async () => false);
  confirmAction = confirm;
  const changedListeners: StorageChangedListener[] = [];

  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => (key in store ? { [key]: clone(store[key]) } : {})),
        set,
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
      onChanged: {
        addListener: jest.fn((listener: StorageChangedListener) => {
          changedListeners.push(listener);
        }),
      },
    },
    runtime: { sendMessage },
  };

  return { store, sendMessage, confirm, changedListeners, writes: () => set.mock.calls.length };
}

/** Instantiate the model without letting its module-level init finish. */
function createModel(): OptionsModel {
  const { createOptionsModel } = jest.requireActual<
    typeof import('../../src/options/options-model')
  >('../../src/options/options-model.ts');
  return createOptionsModel((request) => confirmAction(request));
}

async function loadModel(): Promise<OptionsModel> {
  const model = createModel();
  await model.ready;
  return model;
}

function makeFile(content: unknown): File {
  return { text: async () => JSON.stringify(content) } as unknown as File;
}

function makeTextFile(content: string): File {
  return { text: async () => content } as unknown as File;
}

describe('createOptionsModel — allowlist and blocklist', () => {
  test('refuses to allowlist a pattern that is already blocklisted', async () => {
    const harness = setupHarness({
      settings: {
        blocklist: [{ pattern: 'AcmeCorp', scope: 'any', addedAt: 1, source: 'manual' }],
      },
    });
    const model = await loadModel();
    const writesBefore = harness.writes();

    await expect(model.addAllowlistEntry('  acmecorp ')).resolves.toEqual({
      ok: false,
      error: allowlistConflictMessage('AcmeCorp'),
    });

    expect((get(model.settings) as Settings).allowlist).toEqual([]);
    expect(harness.writes()).toBe(writesBefore);
  });

  test('adds a trimmed allowlist entry', async () => {
    const harness = setupHarness();
    const model = await loadModel();

    await expect(model.addAllowlistEntry('  Alice Example ')).resolves.toEqual({
      ok: true,
      value: undefined,
    });

    const stored = harness.store[SETTINGS_KEY] as Settings;
    expect(stored.allowlist).toHaveLength(1);
    expect(stored.allowlist[0]).toMatchObject({
      pattern: 'Alice Example',
      scope: 'any',
      source: 'manual',
    });
  });

  test('refuses to blocklist a pattern that is already allowlisted', async () => {
    const harness = setupHarness({
      settings: {
        allowlist: [{ pattern: 'AcmeCorp', scope: 'any', addedAt: 1, source: 'manual' }],
      },
    });
    const model = await loadModel();
    const writesBefore = harness.writes();

    await expect(model.addBlocklistEntry('ACMECORP', 'PERSON')).resolves.toEqual({
      ok: false,
      error: expect.stringMatching(/already on the allowlist/),
    });
    expect((get(model.settings) as Settings).blocklist).toEqual([]);
    expect(harness.writes()).toBe(writesBefore);
  });

  test('adds a blocklist entry scoped to an entity type', async () => {
    const harness = setupHarness();
    const model = await loadModel();

    await expect(model.addBlocklistEntry('Project Bluebird', 'ORGANIZATION')).resolves.toEqual({
      ok: true,
      value: undefined,
    });

    const stored = harness.store[SETTINGS_KEY] as Settings;
    expect(stored.blocklist[0]).toMatchObject({
      pattern: 'Project Bluebird',
      scope: 'ORGANIZATION',
      source: 'manual',
    });
  });

  test('mutators stay inert until settings finish loading', async () => {
    const harness = setupHarness();

    const model = createModel();
    // Called synchronously: init has started but not resolved, so no settings
    // are loaded yet and both mutators must report a failure rather than throw.
    const allow = model.addAllowlistEntry('Alice');
    const block = model.addBlocklistEntry('Alice', 'PERSON');

    await expect(allow).resolves.toEqual({
      ok: false,
      error: 'Settings are still loading — try again.',
    });
    await expect(block).resolves.toEqual({
      ok: false,
      error: 'Settings are still loading — try again.',
    });
    expect(harness.writes()).toBe(0);

    await model.ready;
    await expect(model.addAllowlistEntry('Alice')).resolves.toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe('createOptionsModel — local AI confirmation', () => {
  test('declining the critical-tier confirmation sends nothing and changes nothing', async () => {
    const harness = setupHarness({ status: okStatus({ tier: 'critical' }) });
    const model = await loadModel();
    harness.confirm.mockResolvedValue(false);
    const writesBefore = harness.writes();

    await model.setLocalAiDetection(true);

    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).not.toContain(
      'SET_LOCAL_AI_DETECTION',
    );
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).not.toContain(
      'WARM_UP_LOCAL_AI',
    );
    expect((harness.store[SETTINGS_KEY] as Settings).nerProvider).toBe(
      DEFAULT_SETTINGS.nerProvider,
    );
    expect(harness.writes()).toBe(writesBefore);
    expect(get(model.localAiWarmupState)).toBe('idle');
  });

  test('accepting the critical-tier confirmation enables and warms up Local AI', async () => {
    const harness = setupHarness({ status: okStatus({ tier: 'critical' }) });
    const model = await loadModel();
    harness.confirm.mockResolvedValue(true);

    await model.setLocalAiDetection(true);

    expect(harness.confirm).toHaveBeenCalledTimes(1);
    const sent = harness.sendMessage.mock.calls.map(([message]) => message);
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'SET_LOCAL_AI_DETECTION',
          payload: { enabled: true },
        }),
        expect.objectContaining({ type: 'WARM_UP_LOCAL_AI' }),
      ]),
    );
    expect(get(model.localAiWarmupState)).toBe('ready');
    expect((get(model.settings) as Settings).nerProvider).toBe('transformers');
  });

  test('a non-critical tier enables Local AI without prompting', async () => {
    const harness = setupHarness({ status: okStatus({ tier: 'warning' }) });
    const model = await loadModel();

    await model.setLocalAiDetection(true);

    expect(harness.confirm).not.toHaveBeenCalled();
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).toContain(
      'SET_LOCAL_AI_DETECTION',
    );
  });

  test('rerun applies the critical recommendation the user confirms', async () => {
    const critical = okStatus({ tier: 'critical' });
    const harness = setupHarness({
      status: okStatus(),
      handle: (message) => {
        if (message?.type === 'RE_RUN_SYSTEM_CHECK') {
          return {
            type: 'SYSTEM_CHECK_RERUN_RESULT',
            payload: critical,
            pendingCriticalRecommendation: true,
          };
        }
        if (message?.type === 'APPLY_CRITICAL_RECOMMENDATION') {
          return { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: critical };
        }
        return undefined;
      },
    });
    const model = await loadModel();
    harness.confirm.mockResolvedValue(true);

    await model.rerunSystemCheck();

    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(harness.sendMessage).toHaveBeenCalledWith({
      type: 'APPLY_CRITICAL_RECOMMENDATION',
      payload: { accepted: true },
    });
    expect(get(model.systemCompatibility)).toEqual(critical);
  });
});

describe('createOptionsModel — vault import', () => {
  const pinned = makeRecord({
    id: 'pg-pinned',
    pinned: true,
    notes: 'keep me',
    usageCount: 5,
    lastSeenAt: 10,
  });

  test('merges only new identities and never displaces a pinned record', async () => {
    const harness = setupHarness({
      vault: makeVault([pinned], { PERSON: 5 }),
    });
    const model = await loadModel();

    const result = await model.importVault(
      makeFile({
        records: [
          // Same id as the pinned record: would overwrite its content if the
          // merge were keyed on id alone.
          makeRecord({
            id: 'pg-pinned',
            originalText: 'Alice Override',
            normalizedKey: 'alice override',
            pinned: false,
            notes: undefined,
            usageCount: 99,
          }),
          // Same identity under a different id.
          makeRecord({ id: 'pg-dup', originalText: 'ALICE', normalizedKey: 'stale-key' }),
          // A genuinely new identity, with a stale lookup key to be recomputed.
          makeRecord({
            id: 'pg-new',
            originalText: 'Carol  Smith',
            normalizedKey: 'stale',
            placeholder: '[PERSON_6]',
          }),
          { id: 'broken' },
        ],
        counters: { PERSON: 9, EMAIL: 2 },
        version: 1,
      }),
    );

    expect(result).toEqual({ ok: true, value: { imported: 1 } });

    const vault = harness.store[VAULT_KEY] as IdentityVaultData;
    expect(vault.records.map((record) => record.id).sort()).toEqual(['pg-new', 'pg-pinned']);
    const kept = vault.records.find((record) => record.id === 'pg-pinned');
    expect(kept).toMatchObject({
      originalText: 'Alice',
      pinned: true,
      notes: 'keep me',
      usageCount: 5,
    });
    const added = vault.records.find((record) => record.id === 'pg-new');
    expect(added?.normalizedKey).toBe('carol smith');
    expect(vault.counters).toEqual({ PERSON: 9, EMAIL: 2 });
    expect(
      get(model.vaultRecords)
        .map((record) => record.id)
        .sort(),
    ).toEqual(['pg-new', 'pg-pinned']);
  });

  test('rejects a file without a records array', async () => {
    setupHarness();
    const model = await loadModel();

    await expect(model.importVault(makeFile({ records: 'nope' }))).resolves.toEqual({
      ok: false,
      error: 'Invalid vault file: missing records array.',
    });
  });

  test('reports unparseable files instead of throwing', async () => {
    setupHarness();
    const model = await loadModel();

    await expect(model.importVault(makeTextFile('{ not json'))).resolves.toEqual({
      ok: false,
      error: expect.stringMatching(/^Failed to import vault: /),
    });
  });

  test('reports a file that cannot be read instead of rejecting the call', async () => {
    setupHarness();
    const model = await loadModel();
    const unreadable = {
      text: async () => {
        throw new Error('file handle closed');
      },
    } as unknown as File;

    await expect(model.importVault(unreadable)).resolves.toEqual({
      ok: false,
      error: 'Failed to import vault: file handle closed',
    });
  });

  test('an empty import reports zero records and writes nothing new', async () => {
    setupHarness();
    const model = await loadModel();

    await expect(model.importVault(makeFile({ records: [] }))).resolves.toEqual({
      ok: true,
      value: { imported: 0 },
    });
  });

  test('a failed write reports its own error and restores the previous vault', async () => {
    setupHarness({
      vault: makeVault([makeRecord({ id: 'pg-kept' })]),
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await expect(
      model.importVault(
        makeFile({ records: [makeRecord({ id: 'pg-new', originalText: 'Carol' })] }),
      ),
    ).resolves.toEqual({ ok: false, error: 'Failed to import vault: quota exceeded' });

    // The rejected merge must not survive in the in-memory snapshot: the next
    // operation still sees exactly the one record that was there before.
    expect(get(model.vaultRecords).map((record) => record.id)).toEqual(['pg-kept']);
    await expect(model.clearUnpinned()).resolves.toEqual({ ok: true, value: { removed: 1 } });
    error.mockRestore();
  });
});

describe('createOptionsModel — vault housekeeping', () => {
  test('clearUnpinned removes only unpinned records', async () => {
    const harness = setupHarness({
      vault: makeVault([
        makeRecord({ id: 'pg-pinned', pinned: true }),
        makeRecord({ id: 'pg-free-1', originalText: 'Bob', normalizedKey: 'bob' }),
        makeRecord({ id: 'pg-free-2', originalText: 'Carol', normalizedKey: 'carol' }),
      ]),
    });
    const model = await loadModel();

    await expect(model.clearUnpinned()).resolves.toEqual({ ok: true, value: { removed: 2 } });

    const vault = harness.store[VAULT_KEY] as IdentityVaultData;
    expect(vault.records.map((record) => record.id)).toEqual(['pg-pinned']);
    expect(get(model.vaultRecords).map((record) => record.id)).toEqual(['pg-pinned']);
    await expect(model.clearUnpinned()).resolves.toEqual({ ok: true, value: { removed: 0 } });
  });

  test('a failed cleanup restores the unpinned records and reports the error', async () => {
    const harness = setupHarness({
      vault: makeVault([
        makeRecord({ id: 'pg-pinned', pinned: true }),
        makeRecord({ id: 'pg-free', originalText: 'Bob', normalizedKey: 'bob' }),
      ]),
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await expect(model.clearUnpinned()).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });

    expect(
      get(model.vaultRecords)
        .map((record) => record.id)
        .sort(),
    ).toEqual(['pg-free', 'pg-pinned']);
    expect(harness.store[VAULT_KEY]).toMatchObject({
      records: expect.arrayContaining([expect.objectContaining({ id: 'pg-free' })]),
    });
    error.mockRestore();
  });

  test('edits and deletions persist through the read-merge-write', async () => {
    const harness = setupHarness({
      vault: makeVault([
        makeRecord({ id: 'pg-a' }),
        makeRecord({ id: 'pg-b', originalText: 'Bob', normalizedKey: 'bob' }),
      ]),
    });
    const model = await loadModel();

    await model.updateVaultRecord('pg-a', { pinned: true, notes: 'pinned' });
    let vault = harness.store[VAULT_KEY] as IdentityVaultData;
    expect(vault.records.find((record) => record.id === 'pg-a')).toMatchObject({
      pinned: true,
      notes: 'pinned',
    });

    await model.removeVaultRecord('pg-b');

    vault = harness.store[VAULT_KEY] as IdentityVaultData;
    expect(vault.records.map((record) => record.id)).toEqual(['pg-a']);
    expect(get(model.vaultRecords).map((record) => record.id)).toEqual(['pg-a']);
  });

  test('offers the vault as a downloadable JSON file', async () => {
    setupHarness({ vault: makeVault([makeRecord()]) });
    const model = await loadModel();

    const click = jest.fn();
    const anchor = { href: '', download: '', click };
    const createObjectURL = jest.fn(() => 'blob:vault');
    const revokeObjectURL = jest.fn();
    const previousUrl = globalThis.URL;
    const previousDocument = (globalThis as any).document;
    (globalThis as any).URL = { createObjectURL, revokeObjectURL };
    (globalThis as any).document = { createElement: jest.fn(() => anchor) };
    try {
      model.exportVault();
    } finally {
      (globalThis as any).URL = previousUrl;
      (globalThis as any).document = previousDocument;
    }

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchor.href).toBe('blob:vault');
    expect(anchor.download).toMatch(/^privacy-guardrail-vault-\d{4}-\d{2}-\d{2}\.json$/);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:vault');
  });
});

describe('createOptionsModel — list maintenance', () => {
  test('removes allowlist and blocklist entries by index', async () => {
    const harness = setupHarness({
      settings: {
        allowlist: [
          { pattern: 'A', scope: 'any', addedAt: 1, source: 'manual' },
          { pattern: 'B', scope: 'any', addedAt: 2, source: 'manual' },
        ],
        blocklist: [
          { pattern: 'C', scope: 'any', addedAt: 3, source: 'manual' },
          { pattern: 'D', scope: 'EMAIL', addedAt: 4, source: 'manual' },
        ],
      },
    });
    const model = await loadModel();

    await expect(model.removeAllowlistEntry(0)).resolves.toEqual({ ok: true, value: undefined });
    let settings = harness.store[SETTINGS_KEY] as Settings;
    expect(settings.allowlist.map((entry) => entry.pattern)).toEqual(['B']);

    await expect(model.removeBlocklistEntry(0)).resolves.toEqual({ ok: true, value: undefined });
    settings = harness.store[SETTINGS_KEY] as Settings;
    expect(settings.blocklist.map((entry) => entry.pattern)).toEqual(['D']);

    await expect(model.updateBlocklistCategory(0, 'PERSON')).resolves.toEqual({
      ok: true,
      value: undefined,
    });
    settings = harness.store[SETTINGS_KEY] as Settings;
    expect(settings.blocklist[0].scope).toBe('PERSON');
  });

  test('a failed list write comes back as a result error', async () => {
    setupHarness({
      settings: { allowlist: [{ pattern: 'A', scope: 'any', addedAt: 1, source: 'manual' }] },
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await expect(model.removeAllowlistEntry(0)).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });

    // List failures stay on their own channel; the settings banner is for
    // settings setters only.
    expect(get(model.saveError)).toBeNull();
    error.mockRestore();
  });
});

describe('createOptionsModel — settings mutators', () => {
  test('persists every toggle to storage', async () => {
    const harness = setupHarness();
    const model = await loadModel();

    await model.setLocalAiUnloadTimeoutMs(60_000);
    await model.setKeepLocalAiLoadedWhileActive(false);
    await model.setAutoWarmLocalAiOnActiveSupportedPage(false);
    await model.setSensitivityMode('individual');
    await model.setGlobalSensitivity(0.42);
    await model.setGroupSensitivity(model.groupNames[0], 0.7);
    await model.setCancelDetectionBehavior('drop');
    await model.setSkipCodeBlocks(true);
    await model.setDebug(false);
    await model.setVaultEnabled(false);
    await model.setDefaultReplacementMode('synthetic');

    const stored = harness.store[SETTINGS_KEY] as Settings;
    expect(stored).toMatchObject({
      localAiUnloadTimeoutMs: 60_000,
      keepLocalAiLoadedWhileActive: false,
      autoWarmLocalAiOnActiveSupportedPage: false,
      sensitivityMode: 'individual',
      globalSensitivityPosition: 0.42,
      cancelDetectionBehavior: 'drop',
      skipCodeBlocks: true,
      debug: false,
      identityVaultEnabled: false,
      defaultReplacementMode: 'synthetic',
    });
    expect(stored.groupSensitivityPositions[model.groupNames[0]]).toBe(0.7);
  });

  test('mutators keep their receiver when the page hands them to a component', async () => {
    const harness = setupHarness();
    const model = await loadModel();
    // The options page passes mutators as component props (`setDebug={model.setDebug}`),
    // so an extracted reference has to stay bound to the store.
    const { setDebug } = model;

    await setDebug(false);

    expect((harness.store[SETTINGS_KEY] as Settings).debug).toBe(false);
  });

  test('switching the NER artifact persists the model and warms it up', async () => {
    const harness = setupHarness();
    const model = await loadModel();

    await model.setNerModelChoice(DEFAULT_SETTINGS.nerModel);

    expect((harness.store[SETTINGS_KEY] as Settings).nerModel).toBe(DEFAULT_SETTINGS.nerModel);
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).toContain(
      'WARM_UP_LOCAL_AI',
    );
    expect(get(model.localAiWarmupState)).toBe('ready');
  });

  test('does not warm up a model whose selection failed to persist', async () => {
    const harness = setupHarness();
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await model.setNerModelChoice(DEFAULT_SETTINGS.nerModel);

    expect(get(model.saveError)).toBe('quota exceeded');
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).not.toContain(
      'WARM_UP_LOCAL_AI',
    );
    expect(get(model.localAiWarmupState)).toBe('idle');
    error.mockRestore();
  });

  test('adopts settings and vault changes written by other contexts', async () => {
    const harness = setupHarness();
    const model = await loadModel();
    const listener = harness.changedListeners[harness.changedListeners.length - 1];
    const base = get(model.settings) as Settings;

    listener(
      { [SETTINGS_KEY]: { newValue: { ...base, globalSensitivityPosition: 0.25 } } },
      'local',
    );
    expect((get(model.settings) as Settings).globalSensitivityPosition).toBe(0.25);

    listener(
      { [VAULT_KEY]: { newValue: makeVault([makeRecord({ id: 'pg-from-tab' })]) } },
      'local',
    );
    expect(get(model.vaultRecords).map((record) => record.id)).toEqual(['pg-from-tab']);

    // A malformed vault change is sanitized rather than crashing the page.
    listener({ [VAULT_KEY]: { newValue: { records: 'nope' } } }, 'local');
    expect(get(model.vaultRecords)).toEqual([]);

    // The system-check record written by the background reaches the open card.
    listener(
      { [SYSTEM_CHECK_KEY]: { newValue: { ...okStatus(), localAiState: 'off-user-choice' } } },
      'local',
    );
    expect(get(model.systemCompatibility)?.localAiState).toBe('off-user-choice');
    listener({ [SYSTEM_CHECK_KEY]: { newValue: { localAiState: 'enabled' } } }, 'local');
    expect(get(model.systemCompatibility)).toBeNull();

    // Other storage areas are not settings or vault traffic.
    listener({ [SETTINGS_KEY]: { newValue: { ...base, globalSensitivityPosition: 0.9 } } }, 'sync');
    expect((get(model.settings) as Settings).globalSensitivityPosition).toBe(0.25);

    // Malformed settings values are normalized, not trusted.
    listener(
      { [SETTINGS_KEY]: { newValue: { ...base, enabled: 'yes', globalSensitivityPosition: 2 } } },
      'local',
    );
    expect((get(model.settings) as Settings).enabled).toBe(DEFAULT_SETTINGS.enabled);
    expect((get(model.settings) as Settings).globalSensitivityPosition).toBe(
      DEFAULT_SETTINGS.globalSensitivityPosition,
    );
  });

  test('a failed warm-up leaves the retry path visible', async () => {
    const harness = setupHarness({
      handle: (message) => {
        if (message?.type === 'WARM_UP_LOCAL_AI') {
          return { type: 'NER_STATUS', payload: { mode: 'transformers', state: 'failed' } };
        }
        return undefined;
      },
    });
    const model = await loadModel();

    await model.retryLocalAi();

    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).toContain(
      'SET_LOCAL_AI_DETECTION',
    );
    expect(get(model.localAiWarmupState)).toBe('failed');
  });

  test('a rejecting warm-up call is reported rather than thrown', async () => {
    setupHarness({
      handle: (message) => {
        if (message?.type === 'WARM_UP_LOCAL_AI') throw new Error('offscreen document gone');
        return undefined;
      },
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await model.retryLocalAi();

    expect(get(model.localAiWarmupState)).toBe('failed');
    error.mockRestore();
  });
});

describe('createOptionsModel — system compatibility action failures', () => {
  test('a rejecting system-check read does not fail the initial load', async () => {
    setupHarness({
      handle: (message) => {
        if (message?.type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          throw new Error('service worker gone');
        }
        return undefined;
      },
    });
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const model = await loadModel();

    expect(get(model.loadError)).toBeNull();
    expect(get(model.systemCompatibility)).toBeNull();
    error.mockRestore();
  });

  test('a rejecting Local AI toggle reports instead of throwing', async () => {
    const harness = setupHarness({
      handle: (message) => {
        if (message?.type === 'SET_LOCAL_AI_DETECTION') throw new Error('service worker gone');
        return undefined;
      },
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(model.setLocalAiDetection(true)).resolves.toBeUndefined();

    expect(get(model.compatibilityError)).toMatch(/Could not reach the extension service/);
    expect(get(model.localAiWarmupState)).toBe('idle');
    expect(harness.sendMessage.mock.calls.map(([message]) => message.type)).not.toContain(
      'WARM_UP_LOCAL_AI',
    );
    error.mockRestore();
  });

  test('a refused Local AI toggle surfaces the background error', async () => {
    setupHarness({
      handle: (message) => {
        if (message?.type === 'SET_LOCAL_AI_DETECTION') {
          return { ok: false, error: 'Local AI cannot be enabled on this system.' };
        }
        return undefined;
      },
    });
    const model = await loadModel();

    await model.setLocalAiDetection(true);

    expect(get(model.compatibilityError)).toBe('Local AI cannot be enabled on this system.');
    expect(get(model.localAiWarmupState)).toBe('idle');
  });

  test('a rejecting rerun reports instead of throwing', async () => {
    setupHarness({
      handle: (message) => {
        if (message?.type === 'RE_RUN_SYSTEM_CHECK') throw new Error('service worker gone');
        return undefined;
      },
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(model.rerunSystemCheck()).resolves.toBeUndefined();

    expect(get(model.compatibilityError)).toMatch(/Could not reach the extension service/);
    expect(get(model.systemCompatibility)?.tier).toBe('ok');
    error.mockRestore();
  });

  test('a later successful rerun clears the reported failure', async () => {
    let rejectRerun = true;
    setupHarness({
      handle: (message) => {
        if (message?.type !== 'RE_RUN_SYSTEM_CHECK') return undefined;
        if (rejectRerun) throw new Error('service worker gone');
        return { type: 'SYSTEM_CHECK_RERUN_RESULT', payload: okStatus({ tier: 'warning' }) };
      },
    });
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await model.rerunSystemCheck();
    expect(get(model.compatibilityError)).not.toBeNull();

    rejectRerun = false;
    await model.rerunSystemCheck();

    expect(get(model.compatibilityError)).toBeNull();
    expect(get(model.systemCompatibility)?.tier).toBe('warning');
    error.mockRestore();
  });

  test('a rejecting critical recommendation is reported and the rerun result is kept', async () => {
    const critical = okStatus({ tier: 'critical' });
    const harness = setupHarness({
      handle: (message) => {
        if (message?.type === 'RE_RUN_SYSTEM_CHECK') {
          return {
            type: 'SYSTEM_CHECK_RERUN_RESULT',
            payload: critical,
            pendingCriticalRecommendation: true,
          };
        }
        if (message?.type === 'APPLY_CRITICAL_RECOMMENDATION') {
          throw new Error('service worker gone');
        }
        return undefined;
      },
    });
    const model = await loadModel();
    harness.confirm.mockResolvedValue(true);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(model.rerunSystemCheck()).resolves.toBeUndefined();

    expect(get(model.compatibilityError)).toMatch(/Could not reach the extension service/);
    expect(get(model.systemCompatibility)).toEqual(critical);
    error.mockRestore();
  });
});

describe('createOptionsModel — debug system-check scenarios', () => {
  const scenarios = Object.keys(DEBUG_SCENARIOS) as DebugSystemCheckScenario[];

  test('every scenario applies both its compatibility state and provider toggle', async () => {
    setupHarness();
    const model = await loadModel();

    for (const scenario of scenarios) {
      await model.applyDebugSystemCheckScenario(scenario);

      expect(get(model.systemCompatibility)?.localAiState).toBe(
        DEBUG_SCENARIOS[scenario].localAiState,
      );
      expect((get(model.settings) as Settings).nerProvider).toBe(
        DEBUG_SCENARIOS[scenario].nerProvider,
      );
    }
  });

  test('clearing the fixture restores the background-reported status', async () => {
    const harness = setupHarness();
    const model = await loadModel();
    await model.applyDebugSystemCheckScenario('critical-auto-disabled');
    expect(harness.store[SYSTEM_CHECK_KEY]).toBeDefined();

    await model.clearDebugSystemCheck();

    expect(harness.store[SYSTEM_CHECK_KEY]).toBeUndefined();
    expect(get(model.systemCompatibility)?.tier).toBe('ok');
  });
});

describe('createOptionsModel — Company Secrets', () => {
  const SECRETS_STATUS = {
    hostState: 'reachable',
    source: 'native',
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 1,
    rejectedRules: [],
    lastSyncAt: 1_700_000_000_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
  };
  const SECRETS_RULES = [
    { id: 'project', pattern: 'PRJ-[A-Z]{3}', entityType: 'PROJECT_CODE', priority: 10 },
  ];

  const reply = (status: unknown = SECRETS_STATUS, rules: unknown = SECRETS_RULES) => ({
    type: 'COMPANY_SECRETS_STATUS',
    payload: { status, rules },
  });

  test('loads the content-free status and the active rule summaries', async () => {
    setupHarness({
      status: okStatus(),
      handle: (message) => (message?.type === 'GET_COMPANY_SECRETS_STATUS' ? reply() : undefined),
    });
    const model = await loadModel();

    expect(get(model.companySecretsStatus)).toEqual(SECRETS_STATUS);
    expect(get(model.companySecretsRules)).toEqual(SECRETS_RULES);
    expect(get(model.companySecretsError)).toBeNull();
  });

  test('reports a background error instead of showing stale facts', async () => {
    setupHarness({
      status: okStatus(),
      handle: (message) =>
        message?.type === 'GET_COMPANY_SECRETS_STATUS'
          ? { ok: false, error: 'background unavailable' }
          : undefined,
    });
    const model = await loadModel();

    expect(get(model.companySecretsError)).toBe('background unavailable');
  });

  test('ignores a malformed status but keeps a valid rule list', async () => {
    setupHarness({
      status: okStatus(),
      handle: (message) =>
        message?.type === 'GET_COMPANY_SECRETS_STATUS'
          ? reply({ hostState: 'reachable' })
          : undefined,
    });
    const model = await loadModel();

    expect(get(model.companySecretsStatus)).toBeNull();
    expect(get(model.companySecretsRules)).toEqual(SECRETS_RULES);
  });

  test('adopts a stored status written by another context without a request', async () => {
    const harness = setupHarness({
      status: okStatus(),
      handle: (message) => (message?.type === 'GET_COMPANY_SECRETS_STATUS' ? reply() : undefined),
    });
    const model = await loadModel();
    const before = harness.sendMessage.mock.calls.length;

    harness.changedListeners[0](
      { companySecretsStatus: { newValue: { ...SECRETS_STATUS, source: 'cache' } } },
      'local',
    );

    expect(get(model.companySecretsStatus)).toEqual({ ...SECRETS_STATUS, source: 'cache' });
    expect(harness.sendMessage.mock.calls.length).toBe(before);
  });
});

describe('createOptionsModel — initial load failure', () => {
  test('records the failure on loadError instead of rejecting unhandled', async () => {
    setupHarness();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.get as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));

    const model = createModel();
    await model.ready;

    expect(get(model.loadError)).toBe('storage unavailable');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('createOptionsModel — initial storage race', () => {
  test('keeps settings and vault changes adopted while the first read was in flight', async () => {
    const harness = setupHarness({
      settings: { globalSensitivityPosition: 0.4 },
      vault: makeVault([makeRecord({ id: 'older' })]),
    });
    let releaseSettings: (value: unknown) => void = () => undefined;
    let releaseVault: (value: unknown) => void = () => undefined;
    const settingsRead = new Promise((resolve) => {
      releaseSettings = resolve;
    });
    const vaultRead = new Promise((resolve) => {
      releaseVault = resolve;
    });
    (chrome.storage.local.get as jest.Mock).mockImplementation((key: string) => {
      if (key === SETTINGS_KEY) return settingsRead;
      if (key === VAULT_KEY) return vaultRead;
      return Promise.resolve({});
    });

    const model = createModel();

    harness.changedListeners[0](
      {
        [SETTINGS_KEY]: { newValue: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.9 } },
        [VAULT_KEY]: { newValue: makeVault([makeRecord({ id: 'newer' })]) },
      },
      'local',
    );

    releaseSettings({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.4 } });
    releaseVault({ [VAULT_KEY]: makeVault([makeRecord({ id: 'older' })]) });
    await model.ready;

    expect(get(model.settings)?.globalSensitivityPosition).toBe(0.9);
    expect(get(model.vaultRecords).map((record) => record.id)).toEqual(['newer']);
  });

  test('keeps a system-check record adopted while the status read was in flight', async () => {
    const harness = setupHarness();
    let resolveRead: (value: unknown) => void = () => undefined;
    let readStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      readStarted = resolve;
    });
    const reply = new Promise((resolve) => {
      resolveRead = resolve;
    });
    harness.sendMessage.mockImplementation((message: { type?: string }) => {
      if (message?.type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
        readStarted();
        return reply;
      }
      return Promise.resolve({ ok: true });
    });

    const model = createModel();
    await started;
    harness.changedListeners[0](
      { [SYSTEM_CHECK_KEY]: { newValue: { ...okStatus(), localAiState: 'off-low-memory-auto' } } },
      'local',
    );
    resolveRead({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: okStatus() });
    await model.ready;

    expect(get(model.systemCompatibility)?.localAiState).toBe('off-low-memory-auto');
  });
});

describe('createOptionsModel — settings write failure', () => {
  test('surfaces a failed save and keeps the previously loaded value', async () => {
    setupHarness();
    const model = await loadModel();
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (chrome.storage.local.set as jest.Mock).mockRejectedValueOnce(new Error('quota exceeded'));

    await model.setGlobalSensitivity(0.8);

    expect(get(model.saveError)).toBe('quota exceeded');
    expect(get(model.settings)?.globalSensitivityPosition).toBe(
      DEFAULT_SETTINGS.globalSensitivityPosition,
    );

    await model.setGlobalSensitivity(0.8);

    expect(get(model.saveError)).toBeNull();
    expect(get(model.settings)?.globalSensitivityPosition).toBe(0.8);
    error.mockRestore();
  });
});
