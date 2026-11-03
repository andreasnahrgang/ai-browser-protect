/**
 * @jest-environment jsdom
 */

import type { ComposerMatchState, PiiSpan } from '../../../src/shared/protocol/message-types';
import type { FeedbackEntry, Settings } from '../../../src/shared/protocol/settings-types';
import type {
  PasteInterceptor,
  PasteInterceptorCallbacks,
  PasteInterceptorOptions,
} from '../../../src/content/interception/paste-interceptor';
import type { ClipboardInterceptorOptions } from '../../../src/content/interception/clipboard-interceptor';
import type {
  ConversationSessionManager,
  ConversationSessionManagerDeps,
} from '../../../src/content/conversation/conversation-session-manager';
import type { ResponseObserverCallbacks } from '../../../src/content/session/response-observer';
import type {
  StatusCoordinator,
  StatusCoordinatorDeps,
} from '../../../src/content/session/status-coordinator';
import type { ReviewOverlayHostOptions } from '../../../src/content/ui/overlay/review-overlay-host';

import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { EntityMap } from '../../../src/shared/detection/placeholder/entity-map';

/**
 * Content script entry wiring: adapter selection, state restoration, storage
 * re-application, caller authorization, and the paste/review/clipboard
 * callbacks the page-side collaborators invoke.
 *
 * The module starts one session on import, so these tests boot it and drive
 * that session through the collaborators it constructs. Captured configs and
 * mocks are typed against the production collaborator contracts, so a renamed
 * member or changed callback shape breaks compilation here instead of drifting
 * past the wiring assertions.
 */

type PasteInterceptorInstance = jest.Mocked<
  Pick<
    PasteInterceptor,
    'start' | 'setEnabled' | 'insertIntoComposer' | 'discardPendingPaste' | 'cancelActiveDetection'
  >
> & {
  adapter: unknown;
  callbacks: PasteInterceptorCallbacks;
  config: PasteInterceptorOptions;
};

type StatusSurface = jest.Mocked<
  Pick<
    StatusCoordinator,
    | 'readSystemStatus'
    | 'maybeShowCriticalLocalAiModal'
    | 'refreshSystemStatus'
    | 'startActivityHeartbeat'
    | 'reportSupportedPageVisibility'
    | 'reportCurrentDocumentVisibility'
    | 'reportComposerLookup'
    | 'handleSystemStatusRecord'
    | 'getComposerMatch'
  >
>;

type ScopeSurface = jest.Mocked<
  Pick<
    ConversationSessionManager,
    | 'initializeScope'
    | 'watchConversationUrl'
    | 'watchTranscript'
    | 'reloadVaultAndScope'
    | 'adoptVaultFromStorage'
    | 'attachBanner'
    | 'resolveClipboard'
    | 'hasKnownSynthetic'
    | 'getVaultSnapshot'
    | 'getEntityMap'
    | 'anonymizePasteWithEntityMap'
    | 'noteEmittedReplacements'
    | 'rebuildAndSyncBanners'
    | 'persistEmittedReplacements'
    | 'anonymizePasteWithVault'
    | 'getScopeSize'
    | 'getVaultRecordCount'
  >
>;

const mockSelectSiteAdapter = jest.fn((_hostname: string) => ({ name: 'Generic' }));

jest.mock('../../../src/content/site-adapters/selector-adapter', () => ({
  selectSiteAdapter: (hostname: string) => mockSelectSiteAdapter(hostname),
}));

const mockPasteInstances: PasteInterceptorInstance[] = [];

jest.mock('../../../src/content/interception/paste-interceptor', () => ({
  PasteInterceptor: jest.fn().mockImplementation((adapter, callbacks, config) => {
    const instance = {
      adapter,
      callbacks,
      config,
      start: jest.fn(),
      setEnabled: jest.fn(),
      insertIntoComposer: jest.fn(),
      discardPendingPaste: jest.fn(),
      cancelActiveDetection: jest.fn(),
    };
    mockPasteInstances.push(instance);
    return instance;
  }),
}));

const mockOverlayConfigs: ReviewOverlayHostOptions[] = [];
jest.mock('../../../src/content/ui/overlay/review-overlay-host', () => ({
  ReviewOverlayHost: jest.fn().mockImplementation((config: ReviewOverlayHostOptions) => {
    mockOverlayConfigs.push(config);
    return { show: jest.fn() };
  }),
}));

const mockScanningIndicatorConstructor = jest.fn();
jest.mock('../../../src/content/ui/scanning-indicator', () => ({
  ScanningIndicator: jest.fn().mockImplementation((theme: string, onCancel: () => void) => {
    const instance = { theme, onCancel, start: jest.fn(), dispose: jest.fn() };
    mockScanningIndicatorConstructor(instance);
    return instance;
  }),
}));

const mockCancelShow = jest.fn();
const mockCancelDialogConstructor = jest.fn();
jest.mock('../../../src/content/ui/cancel-decision-dialog', () => ({
  CancelDecisionDialog: jest.fn().mockImplementation((theme: string) => {
    mockCancelDialogConstructor(theme);
    return { show: mockCancelShow };
  }),
}));

const mockChipInstances: Array<{ setTheme: jest.Mock; update: jest.Mock }> = [];
jest.mock('../../../src/content/ui/page-status-chip/page-status-chip', () => ({
  PageStatusChip: jest.fn().mockImplementation(() => {
    const instance = { setTheme: jest.fn(), update: jest.fn() };
    mockChipInstances.push(instance);
    return instance;
  }),
}));

const mockShowTransientIndicator = jest.fn();
jest.mock('../../../src/content/ui/transient-indicator', () => ({
  showTransientIndicator: (...args: unknown[]) => mockShowTransientIndicator(...args),
}));

const mockStatusOptions: StatusCoordinatorDeps[] = [];
const mockGetComposerMatch = jest.fn((): ComposerMatchState | null => null);
const mockStatus: StatusSurface = {
  readSystemStatus: jest.fn(async () => ({
    ok: false as const,
    error: 'not read in wiring tests',
  })),
  maybeShowCriticalLocalAiModal: jest.fn(
    async (_read: Parameters<StatusCoordinator['maybeShowCriticalLocalAiModal']>[0]) => undefined,
  ),
  refreshSystemStatus: jest.fn(async () => undefined),
  startActivityHeartbeat: jest.fn(),
  reportSupportedPageVisibility: jest.fn(),
  reportCurrentDocumentVisibility: jest.fn(),
  reportComposerLookup: jest.fn(),
  handleSystemStatusRecord: jest.fn(),
  getComposerMatch: mockGetComposerMatch,
};
jest.mock('../../../src/content/session/status-coordinator', () => {
  const StatusCoordinator = jest.fn().mockImplementation((options: StatusCoordinatorDeps) => {
    mockStatusOptions.push(options);
    return mockStatus;
  });
  // The session reads this static to time the "review is off" notice.
  (
    StatusCoordinator as unknown as { INIT_FAILURE_INDICATOR_MS: number }
  ).INIT_FAILURE_INDICATOR_MS = 8000;
  return { StatusCoordinator };
});

const mockScopeOptions: ConversationSessionManagerDeps[] = [];
const mockScope: ScopeSurface = {
  initializeScope: jest.fn(async () => undefined),
  watchConversationUrl: jest.fn(),
  watchTranscript: jest.fn(),
  reloadVaultAndScope: jest.fn(async () => undefined),
  adoptVaultFromStorage: jest.fn(),
  attachBanner: jest.fn((_element: HTMLElement, _onMatchedTurn: boolean) => false),
  resolveClipboard: jest.fn((text: string) => ({ matches: [], deAnonText: `revealed:${text}` })),
  hasKnownSynthetic: jest.fn((_text: string) => false),
  getVaultSnapshot: jest.fn(() => ({ records: [], counters: {}, version: 1 })),
  getEntityMap: jest.fn(),
  anonymizePasteWithEntityMap: jest.fn(),
  noteEmittedReplacements: jest.fn(),
  rebuildAndSyncBanners: jest.fn(),
  persistEmittedReplacements: jest.fn(async () => undefined),
  anonymizePasteWithVault: jest.fn(),
  getScopeSize: jest.fn(() => 0),
  getVaultRecordCount: jest.fn(() => 0),
};
jest.mock('../../../src/content/conversation/conversation-session-manager', () => ({
  ConversationSessionManager: jest
    .fn()
    .mockImplementation((options: ConversationSessionManagerDeps) => {
      mockScopeOptions.push(options);
      return mockScope;
    }),
}));

const mockObserverConfigs: ResponseObserverCallbacks[] = [];
const mockObserverStart = jest.fn();
jest.mock('../../../src/content/session/response-observer', () => ({
  ResponseObserver: jest.fn().mockImplementation((_adapter, config: ResponseObserverCallbacks) => {
    mockObserverConfigs.push(config);
    return { start: mockObserverStart };
  }),
}));

const mockClipboardOptions: ClipboardInterceptorOptions[] = [];
const mockClipboard = {
  start: jest.fn(),
  setEnabled: jest.fn(),
  setTheme: jest.fn(),
};
jest.mock('../../../src/content/interception/clipboard-interceptor', () => ({
  ClipboardInterceptor: jest.fn().mockImplementation((options: ClipboardInterceptorOptions) => {
    mockClipboardOptions.push(options);
    return mockClipboard;
  }),
}));

const mockComputeAdaptiveThresholdAdjustments = jest.fn(async () => ({}));
jest.mock('../../../src/shared/detection/feedback', () => {
  const actual = jest.requireActual('../../../src/shared/detection/feedback');
  return {
    ...actual,
    computeAdaptiveThresholdAdjustments: mockComputeAdaptiveThresholdAdjustments,
  };
});

const mockLogFeedback = jest.fn(async () => undefined);
jest.mock('../../../src/shared/persistence/storage', () => {
  const actual = jest.requireActual('../../../src/shared/persistence/storage');
  return { ...actual, logFeedback: mockLogFeedback };
});

/**
 * Drain pending microtasks. A macrotask boundary runs only after the microtask
 * queue is empty, so this pump does not depend on how many awaits the boot or
 * listener paths happen to add.
 */
function flushAsyncWork(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function setHostname(hostname: string): void {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { hostname, href: `https://${hostname}/`, pathname: '/', search: '', hash: '' },
  });
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, debug: false, ...overrides };
}

async function boot(
  hostname: string,
  overrides: Partial<Settings> = {},
  storageResult?: Record<string, unknown>,
): Promise<void> {
  setHostname(hostname);
  (chrome.storage.local.get as jest.Mock).mockResolvedValue(
    storageResult ?? { pg_settings: settings(overrides) },
  );
  await import('../../../src/content/session/content-session').then(({ startContentSession }) =>
    startContentSession(),
  );
  await flushAsyncWork();
}

function runtimeMessageListener(): (
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void,
) => void {
  return (chrome.runtime.onMessage.addListener as jest.Mock).mock.calls[0][0];
}

function storageListener(): (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void {
  return (chrome.storage.onChanged.addListener as jest.Mock).mock.calls[0][0];
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.resetModules();
  mockPasteInstances.length = 0;
  mockOverlayConfigs.length = 0;
  mockChipInstances.length = 0;
  mockStatusOptions.length = 0;
  mockScopeOptions.length = 0;
  mockObserverConfigs.length = 0;
  mockClipboardOptions.length = 0;
  mockSelectSiteAdapter.mockReset();
  mockSelectSiteAdapter.mockReturnValue({ name: 'Generic' });
  mockGetComposerMatch.mockReturnValue(null);
  // These scope methods carry per-test behavior, and clearAllMocks only wipes
  // call history. Reinstall the baseline explicitly so a test that stubs one
  // cannot leak its value into whichever test runs next.
  mockScope.getVaultSnapshot.mockReset();
  mockScope.getVaultSnapshot.mockReturnValue({ records: [], counters: {}, version: 1 });
  mockScope.getEntityMap.mockReset();
  mockScope.anonymizePasteWithVault.mockReset();
  mockScope.anonymizePasteWithEntityMap.mockReset();
  mockScope.hasKnownSynthetic.mockReturnValue(false);
  mockCancelShow.mockResolvedValue({ decision: 'drop', remember: false, dismissed: false });
  (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({ ok: true });
});

describe('adapter selection', () => {
  test.each(['chatgpt.com', 'claude.ai', 'uncurated.example'])(
    'resolves the adapter for %s through the site adapter registry',
    async (hostname) => {
      const adapter = { name: hostname };
      mockSelectSiteAdapter.mockReturnValue(adapter);

      await boot(hostname);

      expect(mockSelectSiteAdapter).toHaveBeenCalledWith(hostname);
      expect(mockPasteInstances[0].adapter).toBe(adapter);
    },
  );

  test('keeps the registry fallback for hosts it does not recognize', async () => {
    await boot('uncurated.example');

    expect(mockPasteInstances[0].adapter).toEqual({ name: 'Generic' });
  });
});

describe('startup and state restoration', () => {
  test('registers the paste interceptor and runtime listener before awaiting settings', async () => {
    setHostname('chatgpt.com');
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      pg_settings: settings({ enabled: false }),
    });

    await import('../../../src/content/session/content-session').then(({ startContentSession }) =>
      startContentSession(),
    );

    // Synchronous part of start(): guarded handoff registration happens before
    // the first await, so a page cannot paste (or copy) while state is restored.
    expect(mockPasteInstances[0].start).toHaveBeenCalledTimes(1);
    expect(mockClipboard.start).toHaveBeenCalledTimes(1);
    expect(chrome.runtime.onMessage.addListener).toHaveBeenCalledTimes(1);
    // Subscribed before the first settings read, so a write landing during
    // restoration still reaches this page.
    expect(chrome.storage.onChanged.addListener).toHaveBeenCalledTimes(1);
    expect(mockPasteInstances[0].setEnabled).not.toHaveBeenCalled();
    expect(mockClipboard.setEnabled).not.toHaveBeenCalled();

    await flushAsyncWork();

    expect(chrome.storage.local.get).toHaveBeenCalledWith('pg_settings');
    expect(mockPasteInstances[0].setEnabled).toHaveBeenCalledWith(false);
    // Disabled pages skip DOM activation but release the initial paste.
    expect(mockPasteInstances[0].config.waitForReady).toBeDefined();
    await expect(mockPasteInstances[0].config.waitForReady?.()).resolves.toBeUndefined();
    expect(mockChipInstances).toHaveLength(0);
  });

  test('a settings change adopted mid-read wins over the initial read', async () => {
    let releaseSettings: (value: unknown) => void = () => undefined;
    const settingsLoaded = new Promise((resolve) => {
      releaseSettings = resolve;
    });
    setHostname('claude.ai');
    (chrome.storage.local.get as jest.Mock).mockReturnValue(settingsLoaded);

    await import('../../../src/content/session/content-session').then(({ startContentSession }) =>
      startContentSession(),
    );

    // The stored record arrives from another context while the initial read is
    // still in flight; the page must not later restore the read's older copy.
    storageListener()({ pg_settings: { newValue: settings({ enabled: false }) } }, 'local');
    expect(mockPasteInstances[0].setEnabled).toHaveBeenLastCalledWith(false);

    releaseSettings({ pg_settings: settings({ enabled: true }) });
    await flushAsyncWork();

    expect(mockPasteInstances[0].setEnabled).not.toHaveBeenCalledWith(true);
    expect(mockChipInstances).toHaveLength(0);
  });

  test('activates the page when stored settings enable the extension', async () => {
    await boot('claude.ai');

    expect(mockChipInstances).toHaveLength(1);
    expect(mockScope.initializeScope).toHaveBeenCalledTimes(1);
    expect(mockObserverStart).toHaveBeenCalledTimes(1);
    expect(mockClipboard.start).toHaveBeenCalledTimes(1);
    expect(mockClipboard.setEnabled).toHaveBeenCalledWith(
      DEFAULT_SETTINGS.clipboardInterceptEnabled,
    );
    expect(mockStatus.startActivityHeartbeat).toHaveBeenCalledTimes(1);
    expect(mockScope.watchConversationUrl).toHaveBeenCalledTimes(1);
    expect(mockScope.watchTranscript).toHaveBeenCalledTimes(1);
    // Startup joins the session; it is not a settings change.
    expect(mockClipboard.setTheme).toHaveBeenCalledWith(DEFAULT_SETTINGS.theme);

    const statusOptions = mockStatusOptions[0];
    expect(statusOptions.getSettings()?.enabled).toBe(true);
    expect(statusOptions.getChip()).toBe(mockChipInstances[0]);
    statusOptions.showIndicator('notice', 25);
    expect(mockShowTransientIndicator).toHaveBeenCalledWith('notice', 25, DEFAULT_SETTINGS.theme);

    const scopeOptions = mockScopeOptions[0];
    expect(scopeOptions.getSettings()?.enabled).toBe(true);
  });

  test('reports initialization failure and keeps review off for the page', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockScope.initializeScope.mockRejectedValueOnce(new Error('vault unavailable'));

    await boot('claude.ai');

    expect(mockPasteInstances[0].setEnabled).toHaveBeenLastCalledWith(false);
    expect(mockClipboard.setEnabled).toHaveBeenLastCalledWith(false);
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('off for this page'),
      expect.any(Number),
      expect.any(String),
    );
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  test('waits for the document body before activating', async () => {
    const body = document.body;
    body.remove();

    setHostname('claude.ai');
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      pg_settings: settings(),
    });
    await import('../../../src/content/session/content-session').then(({ startContentSession }) =>
      startContentSession(),
    );
    await flushAsyncWork();
    expect(mockChipInstances).toHaveLength(0);

    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flushAsyncWork();
    expect(mockChipInstances).toHaveLength(1);

    document.documentElement.appendChild(document.createElement('body'));
  });

  test('does not retry a failed page activation on a later enable', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockScope.initializeScope.mockRejectedValueOnce(new Error('vault unavailable'));
    await boot('claude.ai', { enabled: false });
    const listener = storageListener();

    listener({ pg_settings: { newValue: settings({ enabled: true }) } }, 'local');
    await flushAsyncWork();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('Activation failed'),
      expect.any(Error),
    );

    listener({ pg_settings: { newValue: settings({ enabled: false }) } }, 'local');
    listener({ pg_settings: { newValue: settings({ enabled: true }) } }, 'local');
    await flushAsyncWork();

    // Activation is attempted once per page; a failed run is terminal until
    // the user reloads.
    expect(mockChipInstances).toHaveLength(1);
    expect(mockScope.initializeScope).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  test('debug mode logs activation and tolerates a failing vault reload', async () => {
    const log = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await boot('claude.ai', { debug: true, identityVaultEnabled: false });

    const joined = log.mock.calls.flat().map(String).join(' ');
    expect(joined).toContain('Privacy Guardrail active');
    const activationLog = log.mock.calls.find((call) =>
      String(call[0]).includes('Privacy Guardrail active'),
    );
    expect(activationLog?.[1]).toEqual({
      site: 'Generic',
      hostname: 'claude.ai',
      adaptiveAdjustmentTypes: expect.any(Number),
      conversationScopeSize: expect.any(Number),
      vaultRecords: expect.any(Number),
    });

    const callbacks = mockPasteInstances[0].callbacks;
    callbacks.onPiiDetected('Ask Ada now', [
      { start: 4, end: 7, entity_type: 'PERSON', score: 0.99, text: 'Ada', source: 'regex' },
    ]);
    void mockOverlayConfigs[0].callbacks.onFeedback({
      text: 'Ada',
      detectedType: 'PERSON',
      correctedType: 'NOT_PII',
      context: 'prompt',
      timestamp: 1,
    });
    mockCancelShow.mockResolvedValueOnce({ decision: 'drop', remember: false, dismissed: false });
    void mockOverlayConfigs[0].callbacks.onCancel();
    mockScope.attachBanner.mockReturnValueOnce(true);
    mockObserverConfigs[0].onResponseWithPlaceholders(document.createElement('div'), '');
    await flushAsyncWork();

    const debugOutput = log.mock.calls.flat().map(String).join(' ');
    expect(debugOutput).toContain('Feedback logged: NOT_PII 3 chars');
    // The feedback text is the original PII; only its type and length may log.
    const feedbackLog = log.mock.calls.find((args) => String(args[0]).includes('Feedback logged:'));
    expect(feedbackLog).toEqual(['[PG:content] Feedback logged:', 'NOT_PII', '3 chars']);
    expect(debugOutput).toContain('Overlay cancelled, nothing pasted');
    expect(debugOutput).toContain('De-anonymization banner attached to response');

    mockScope.reloadVaultAndScope.mockRejectedValueOnce(new Error('scope unavailable'));
    const listener = storageListener();
    listener(
      { pg_settings: { newValue: settings({ debug: true, identityVaultEnabled: true }) } },
      'local',
    );
    await flushAsyncWork();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('vault/scope reload failed'),
      expect.any(Error),
    );

    // Settings carries the allow/blocklists, so the debug line reports counts
    // rather than dumping the record.
    const reloadLog = log.mock.calls.find((call) =>
      String(call[0]).includes('Settings reloaded from storage event'),
    );
    expect(reloadLog?.[1]).toEqual({
      enabled: true,
      nerProvider: DEFAULT_SETTINGS.nerProvider,
      allowlistEntries: 0,
      blocklistEntries: 0,
    });

    listener(
      { pg_identity_vault: { newValue: { records: [], counters: {}, version: 1 } } },
      'local',
    );
    expect(log.mock.calls.flat().map(String).join(' ')).toContain(
      'Vault reloaded from storage event',
    );

    log.mockRestore();
    warn.mockRestore();
  });

  test('debug mode logs when a disabled page is not activated', async () => {
    const log = jest.spyOn(console, 'debug').mockImplementation(() => undefined);

    await boot('claude.ai', { enabled: false, debug: true });

    expect(log.mock.calls.flat().map(String).join(' ')).toContain('Extension disabled');
    log.mockRestore();
  });
});

describe('runtime caller authorization', () => {
  test('answers GET_PAGE_PROTECTION_STATE only for extension pages', async () => {
    mockGetComposerMatch.mockReturnValue('adapter');
    await boot('claude.ai');
    const listener = runtimeMessageListener();
    const sendResponse = jest.fn();

    const extensionPage: chrome.runtime.MessageSender = {
      id: chrome.runtime.id,
      url: chrome.runtime.getURL('popup/popup.html'),
    };
    expect(listener({ type: 'GET_PAGE_PROTECTION_STATE' }, extensionPage, sendResponse)).toBe(
      undefined,
    );
    expect(sendResponse).toHaveBeenCalledWith({
      type: 'PAGE_PROTECTION_STATE',
      payload: { composerMatch: 'adapter' },
    });

    sendResponse.mockClear();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const siblingContentScript: chrome.runtime.MessageSender = {
      id: chrome.runtime.id,
      url: 'https://claude.ai/',
      tab: { id: 4 } as chrome.tabs.Tab,
    };
    listener({ type: 'GET_PAGE_PROTECTION_STATE' }, siblingContentScript, sendResponse);
    expect(sendResponse).toHaveBeenCalledWith({ ok: false, error: 'Unauthorized sender' });
    expect(warn).toHaveBeenCalledWith(
      '[PG:content] Rejected message from unauthorized caller',
      expect.objectContaining({ type: 'GET_PAGE_PROTECTION_STATE', tabId: 4 }),
    );
    warn.mockRestore();
  });

  test('ignores unknown and malformed messages', async () => {
    await boot('claude.ai');
    const listener = runtimeMessageListener();
    const sendResponse = jest.fn();
    const sender: chrome.runtime.MessageSender = {
      id: chrome.runtime.id,
      url: chrome.runtime.getURL('popup/popup.html'),
    };

    expect(listener({ type: 'NOT_A_REAL_MESSAGE' }, sender, sendResponse)).toBe(undefined);
    expect(listener(null, sender, sendResponse)).toBe(undefined);
    expect(sendResponse).not.toHaveBeenCalled();
  });
});

describe('storage re-application', () => {
  test('applies settings, vault, and system-check records from local storage', async () => {
    await boot('claude.ai', { identityVaultEnabled: false });
    const listener = storageListener();

    listener(
      {
        pg_settings: {
          newValue: settings({
            enabled: false,
            theme: 'dark',
            identityVaultEnabled: true,
          }),
        },
      },
      'local',
    );

    expect(mockPasteInstances[0].setEnabled).toHaveBeenLastCalledWith(false);
    expect(mockClipboard.setEnabled).toHaveBeenLastCalledWith(false);
    expect(mockClipboard.setTheme).toHaveBeenLastCalledWith('dark');
    expect(mockChipInstances[0].setTheme).toHaveBeenCalledWith('dark');
    expect(mockStatus.reportSupportedPageVisibility).toHaveBeenCalledWith(false, true);
    expect(mockScope.reloadVaultAndScope).toHaveBeenCalledTimes(1);

    listener(
      { pg_identity_vault: { newValue: { records: [], counters: {}, version: 1 } } },
      'local',
    );
    expect(mockScope.adoptVaultFromStorage).toHaveBeenCalledTimes(1);
    expect(mockScope.adoptVaultFromStorage).toHaveBeenCalledWith({
      newValue: { records: [], counters: {}, version: 1 },
    });

    listener({ pg_system_check: { newValue: {} } }, 'local');
    expect(mockStatus.handleSystemStatusRecord).toHaveBeenCalledTimes(1);

    const setEnabledCalls = mockPasteInstances[0].setEnabled.mock.calls.length;
    listener(
      {
        pg_settings: {
          newValue: settings({ enabled: true }),
        },
      },
      'sync',
    );
    expect(mockPasteInstances[0].setEnabled).toHaveBeenCalledTimes(setEnabledCalls);
  });

  test('re-enabling a page that loaded disabled activates it exactly once', async () => {
    await boot('claude.ai', { enabled: false });
    expect(mockChipInstances).toHaveLength(0);

    const listener = storageListener();
    listener({ pg_settings: { newValue: settings({ enabled: true }) } }, 'local');
    await flushAsyncWork();

    expect(mockChipInstances).toHaveLength(1);
    expect(mockScope.initializeScope).toHaveBeenCalledTimes(1);
    expect(mockObserverStart).toHaveBeenCalledTimes(1);

    listener({ pg_settings: { newValue: settings({ enabled: false }) } }, 'local');
    listener({ pg_settings: { newValue: settings({ enabled: true }) } }, 'local');
    await flushAsyncWork();

    expect(mockChipInstances).toHaveLength(1);
    expect(mockScope.initializeScope).toHaveBeenCalledTimes(1);
  });
});

describe('paste and review wiring', () => {
  const originalText = 'Ask Ada now';
  const span: PiiSpan = {
    start: 4,
    end: 7,
    entity_type: 'PERSON',
    score: 0.99,
    text: 'Ada',
    source: 'regex',
  };

  async function bootAndDetect(): Promise<PasteInterceptorCallbacks> {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;
    callbacks.onPiiDetected(originalText, [span], { totalMs: 12 });
    expect(mockOverlayConfigs).toHaveLength(1);
    return callbacks;
  }

  test('routes detection outcomes to the right surface', async () => {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;

    callbacks.onAnalyzing();
    expect(mockScanningIndicatorConstructor).toHaveBeenCalledTimes(1);
    expect(mockScanningIndicatorConstructor.mock.calls[0][0].theme).toBe(DEFAULT_SETTINGS.theme);
    expect(mockScanningIndicatorConstructor.mock.calls[0][0].start).toHaveBeenCalledTimes(1);
    mockScanningIndicatorConstructor.mock.calls[0][0].onCancel();
    expect(mockPasteInstances[0].cancelActiveDetection).toHaveBeenCalledTimes(1);

    callbacks.onNoPii('plain text');
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith('plain text');
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('No personal data found'),
      expect.any(Number),
      expect.any(String),
    );

    callbacks.onError('detector crashed');
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('detector crashed'),
      expect.any(Number),
      expect.any(String),
    );

    callbacks.onCanceled(false);
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('Detection canceled'),
      expect.any(Number),
      expect.any(String),
    );
    const indicatorCalls = mockShowTransientIndicator.mock.calls.length;
    callbacks.onCanceled(true);
    expect(mockShowTransientIndicator).toHaveBeenCalledTimes(indicatorCalls);

    expect(callbacks.onPasteBlocked).toBeDefined();
    callbacks.onPasteBlocked?.();
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('Finish reviewing'),
      expect.any(Number),
      expect.any(String),
    );

    expect(callbacks.onComposerLookup).toBeDefined();
    callbacks.onComposerLookup?.('adapter');
    expect(mockStatus.reportComposerLookup).toHaveBeenCalledWith('adapter');
  });

  test('reports a pattern-only run instead of claiming the paste is clean', async () => {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;

    callbacks.onNoPii('plain text', { state: 'failed', message: 'model exploded' });
    expect(mockShowTransientIndicator).toHaveBeenLastCalledWith(
      expect.stringContaining('Local AI failed'),
      expect.any(Number),
      expect.any(String),
    );
    expect(mockShowTransientIndicator).not.toHaveBeenCalledWith(
      expect.stringContaining('No personal data found'),
      expect.any(Number),
      expect.any(String),
    );

    callbacks.onNoPii('more text', { state: 'unavailable', message: 'missing assets' });
    expect(mockShowTransientIndicator).toHaveBeenLastCalledWith(
      expect.stringContaining('Local AI unavailable'),
      expect.any(Number),
      expect.any(String),
    );
  });

  test('names the degraded scan when review filtering leaves nothing to review', async () => {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;

    callbacks.onPiiDetected(originalText, [], undefined, {
      state: 'failed',
      message: 'model exploded',
    });

    expect(mockShowTransientIndicator).toHaveBeenLastCalledWith(
      expect.stringContaining('Local AI failed'),
      expect.any(Number),
      expect.any(String),
    );
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith(originalText);
  });

  test('marks the review overlay when Local AI did not run', async () => {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;
    const nerFailure = { state: 'failed' as const, message: 'model exploded' };

    callbacks.onPiiDetected(originalText, [span], { totalMs: 12 }, nerFailure);

    expect(mockOverlayConfigs[0].nerFailure).toEqual(nerFailure);
  });

  test('opens the review overlay with live confidence and preview resolvers', async () => {
    await bootAndDetect();

    const config = mockOverlayConfigs[0];
    expect(config.originalText).toBe(originalText);
    expect(config.spans).toHaveLength(1);
    expect(config.timings).toEqual({ totalMs: 12 });
    expect(config.thresholdResolver(span)).toBeGreaterThanOrEqual(0);
    expect(config.previewResolverFactory()(span)).toBe('[PERSON_1]');
  });

  test('drops the overlay review when a confirmed selection produces no spans', async () => {
    await boot('claude.ai');
    const callbacks = mockPasteInstances[0].callbacks;
    // Below the category threshold, so prepareReviewSpans filters it out and
    // the original paste is released instead of opening a review.
    callbacks.onPiiDetected('Ask Ada now', [{ ...span, score: 0.01 }]);

    expect(mockOverlayConfigs).toHaveLength(0);
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith('Ask Ada now');
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('No actionable personal data'),
      expect.any(Number),
      expect.any(String),
    );
  });

  test('runs confirm through the vault path and refreshes the scope surface', async () => {
    mockScope.anonymizePasteWithVault.mockReturnValue({
      text: '[PERSON_1]',
      entityMap: new EntityMap(),
      replacements: ['[PERSON_1]'],
      vaultData: { records: [], counters: {}, version: 1 },
      recordsTouched: [],
    });
    await bootAndDetect();
    const config = mockOverlayConfigs[0];

    void config.callbacks.onConfirm([span]);
    await flushAsyncWork();

    expect(mockScope.anonymizePasteWithVault).toHaveBeenCalledWith(
      originalText,
      [span],
      DEFAULT_SETTINGS.defaultReplacementMode,
    );
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith('[PERSON_1]');
    expect(mockScope.noteEmittedReplacements).toHaveBeenCalledWith(['[PERSON_1]']);
    expect(mockScope.rebuildAndSyncBanners).toHaveBeenCalledTimes(1);
    expect(mockScope.persistEmittedReplacements).toHaveBeenCalledTimes(1);
  });

  test('reports a failed settings save after an allowlist addition', async () => {
    await bootAndDetect();
    const overlay = mockOverlayConfigs[0];
    (chrome.runtime.sendMessage as jest.Mock).mockRejectedValueOnce(new Error('channel closed'));

    void overlay.callbacks.onAddToAllowlist('Grace Hopper');
    await flushAsyncWork();

    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('Could not save allowlist entry'),
      expect.any(Number),
      expect.any(String),
    );
  });

  test('runs confirm through the conversation EntityMap when the vault is off', async () => {
    mockScope.anonymizePasteWithEntityMap.mockReturnValue({
      text: 'Hi [PERSON_1]!',
      entityMap: new EntityMap(),
      replacements: ['[PERSON_1]'],
    });
    await boot('claude.ai', { identityVaultEnabled: false });
    const callbacks = mockPasteInstances[0].callbacks;
    callbacks.onPiiDetected(originalText, [span]);
    const config = mockOverlayConfigs[0];

    void config.callbacks.onConfirm([span]);

    expect(mockScope.anonymizePasteWithVault).not.toHaveBeenCalled();
    expect(mockScope.anonymizePasteWithEntityMap).toHaveBeenCalledWith(originalText, [span]);
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith('Hi [PERSON_1]!');
    expect(mockScope.noteEmittedReplacements).toHaveBeenCalledWith(['[PERSON_1]']);

    void config.callbacks.onConfirm([]);
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith(originalText);
  });

  test('reports composer lookup activity and handles overlay confirm, paste-original, feedback, and edit details', async () => {
    await bootAndDetect();
    const config = mockOverlayConfigs[0];

    void config.callbacks.onPasteOriginal();
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith(originalText);

    const feedback: FeedbackEntry = {
      text: 'Ada',
      detectedType: 'PERSON',
      correctedType: 'NOT_PII',
      context: 'prompt',
      timestamp: 1,
    };
    void config.callbacks.onFeedback(feedback);
    await flushAsyncWork();
    expect(mockLogFeedback).toHaveBeenCalledWith(feedback);
    expect(mockComputeAdaptiveThresholdAdjustments).toHaveBeenCalledWith();

    void config.callbacks.onEditDetails('Ada Lovelace');
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'OPEN_OPTIONS_PAGE',
      payload: {
        url: chrome.runtime.getURL(
          `options/options.html?allowlist=${encodeURIComponent('Ada Lovelace')}`,
        ),
      },
    });
  });

  test('persists allowlist additions and reports conflicts, empty input, and save failures', async () => {
    mockShowTransientIndicator.mockClear();
    await boot('claude.ai', {
      blocklist: [
        {
          pattern: 'Blocked Name',
          scope: 'any',
          addedAt: 1,
          source: 'manual',
        },
      ],
    });
    const callbacks = mockPasteInstances[0].callbacks;

    callbacks.onPiiDetected(originalText, [span], undefined);
    const overlay = mockOverlayConfigs[0];

    void overlay.callbacks.onAddToAllowlist('Blocked Name');
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('already on the blocklist'),
      expect.any(Number),
      expect.any(String),
    );
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();

    void overlay.callbacks.onAddToAllowlist('   ');
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();

    void overlay.callbacks.onAddToAllowlist('Ada Lovelace');
    await flushAsyncWork();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'UPDATE_CONTENT_SETTINGS',
        payload: {
          allowlist: [expect.objectContaining({ pattern: 'Ada Lovelace', source: 'detection' })],
        },
      }),
    );
    expect(mockShowTransientIndicator).not.toHaveBeenCalledWith(
      expect.stringContaining('Could not save allowlist'),
      expect.any(Number),
      expect.any(String),
    );

    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValueOnce({
      ok: false,
      error: 'storage unavailable',
    });
    void overlay.callbacks.onAddToAllowlist('Grace Hopper');
    await flushAsyncWork();
    expect(mockShowTransientIndicator).toHaveBeenCalledWith(
      expect.stringContaining('Could not save allowlist entry'),
      expect.any(Number),
      expect.any(String),
    );
  });

  test('routes explicit cancel through the decision dialog', async () => {
    await bootAndDetect();
    const onCancel = mockOverlayConfigs[0].callbacks.onCancel;

    mockCancelShow.mockResolvedValueOnce({
      decision: 'paste-original',
      remember: false,
      dismissed: false,
    });
    void onCancel();
    await flushAsyncWork();
    expect(mockPasteInstances[0].insertIntoComposer).toHaveBeenCalledWith(originalText);

    mockCancelShow.mockResolvedValueOnce({ decision: 'drop', remember: false, dismissed: false });
    void onCancel();
    await flushAsyncWork();
    expect(mockPasteInstances[0].discardPendingPaste).toHaveBeenCalledTimes(1);

    mockCancelShow.mockResolvedValueOnce({ decision: 'drop', remember: true, dismissed: false });
    void onCancel();
    await flushAsyncWork();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'UPDATE_CONTENT_SETTINGS',
      payload: { cancelDetectionBehavior: 'drop' },
    });
  });

  test('exposes the cancel decision to the paste interceptor', async () => {
    mockCancelShow.mockResolvedValueOnce({ decision: 'drop', remember: false, dismissed: false });
    const callbacks = await bootAndDetect();

    expect(callbacks.onExplicitCancelDecision).toBeDefined();
    await expect(callbacks.onExplicitCancelDecision?.(originalText)).resolves.toBe('drop');
    expect(mockCancelDialogConstructor).toHaveBeenCalledWith(DEFAULT_SETTINGS.theme);
  });
});

describe('response observer and clipboard wiring', () => {
  test('attaches de-anonymization banners and detects known synthetic values', async () => {
    await boot('claude.ai', { identityVaultEnabled: true });
    mockScope.hasKnownSynthetic.mockImplementation((text: string) => text.includes('Jordan Park'));

    const observer = mockObserverConfigs[0];
    expect(observer.hasKnownSynthetic).toBeDefined();
    expect(observer.hasKnownSynthetic?.('Ask Jordan Park')).toBe(true);
    expect(observer.hasKnownSynthetic?.('Ask Ada')).toBe(false);
    expect(mockScope.hasKnownSynthetic).toHaveBeenCalledWith('Ask Jordan Park');

    mockScope.attachBanner.mockReturnValueOnce(true);
    const element = document.createElement('div');
    observer.onResponseWithPlaceholders(element, '');
    expect(mockScope.attachBanner).toHaveBeenCalledWith(element, true);
  });

  test('resolves clipboard text through the conversation scope', async () => {
    await boot('claude.ai');

    const result = await mockClipboardOptions[0].resolve('hello');
    expect(mockScope.resolveClipboard).toHaveBeenCalledWith('hello');
    expect(result).toEqual({ matches: [], deAnonText: 'revealed:hello' });
  });

  test('holds a pre-activation copy until the ledger is ready', async () => {
    let releaseSettings: (value: unknown) => void = () => undefined;
    const settingsLoaded = new Promise((resolve) => {
      releaseSettings = resolve;
    });
    setHostname('claude.ai');
    (chrome.storage.local.get as jest.Mock).mockReturnValue(settingsLoaded);

    await import('../../../src/content/session/content-session').then(({ startContentSession }) =>
      startContentSession(),
    );

    const resolving = mockClipboardOptions[0].resolve('Hello [PERSON_1]');
    await flushAsyncWork();
    // The listener is registered at document_start, but the resolver waits for
    // the same readiness gate as paste so an early copy cannot resolve against
    // the empty pre-activation scope.
    expect(mockClipboard.start).toHaveBeenCalledTimes(1);
    expect(mockScope.resolveClipboard).not.toHaveBeenCalled();

    releaseSettings({ pg_settings: settings() });
    await expect(resolving).resolves.toEqual({
      matches: [],
      deAnonText: 'revealed:Hello [PERSON_1]',
    });
    expect(mockScope.resolveClipboard).toHaveBeenCalledWith('Hello [PERSON_1]');
  });
});
