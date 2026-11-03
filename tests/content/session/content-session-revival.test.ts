/**
 * @jest-environment jsdom
 */

/**
 * A content script injected while the extension is disabled must still react
 * to the enable toggle: the settings listener is registered before the enabled
 * gate so an already-open page can be revived without a reload.
 */

const mockPageStatusChipConstructor = jest.fn();
const mockInitializeScope = jest.fn(async () => undefined);
const mockStartActivityHeartbeat = jest.fn();
const mockResponseObserverStart = jest.fn();
const mockClipboardStart = jest.fn();
const mockComputeAdaptiveThresholdAdjustments = jest.fn(async () => ({}));

jest.mock('../../../src/content/ui/page-status-chip/page-status-chip', () => ({
  PageStatusChip: jest.fn().mockImplementation((theme: unknown) => {
    mockPageStatusChipConstructor(theme);
    return { setTheme: jest.fn(), update: jest.fn() };
  }),
}));

jest.mock('../../../src/content/session/status-coordinator', () => ({
  StatusCoordinator: jest.fn().mockImplementation(() => ({
    readSystemStatus: jest.fn(async () => ({ ok: false, error: 'not read in revival tests' })),
    maybeShowCriticalLocalAiModal: jest.fn(async () => undefined),
    refreshSystemStatus: jest.fn(async () => undefined),
    startActivityHeartbeat: mockStartActivityHeartbeat,
    reportSupportedPageVisibility: jest.fn(),
    reportCurrentDocumentVisibility: jest.fn(),
    reportComposerLookup: jest.fn(),
    handleSystemStatusRecord: jest.fn(),
    getComposerMatch: jest.fn(() => null),
  })),
}));

jest.mock('../../../src/content/conversation/conversation-session-manager', () => ({
  ConversationSessionManager: jest.fn().mockImplementation(() => ({
    initializeScope: mockInitializeScope,
    watchConversationUrl: jest.fn(),
    watchTranscript: jest.fn(),
    reloadVaultAndScope: jest.fn(async () => undefined),
    adoptVaultFromStorage: jest.fn(),
    attachBanner: jest.fn(() => false),
    resolveClipboard: jest.fn((text: string) => text),
    hasKnownSynthetic: jest.fn(() => false),
    getVaultSnapshot: jest.fn(() => ({ records: [] })),
    getEntityMap: jest.fn(),
    anonymizePasteWithEntityMap: jest.fn(),
    noteEmittedReplacements: jest.fn(),
    refreshScopeSurface: jest.fn(),
    persistEmittedReplacements: jest.fn(async () => undefined),
    anonymizePasteWithVault: jest.fn(),
    getScopeSize: jest.fn(() => 0),
    getVaultRecordCount: jest.fn(() => 0),
  })),
}));

jest.mock('../../../src/content/session/response-observer', () => ({
  ResponseObserver: jest.fn().mockImplementation(() => ({
    start: mockResponseObserverStart,
  })),
}));

jest.mock('../../../src/content/interception/clipboard-interceptor', () => ({
  ClipboardInterceptor: jest.fn().mockImplementation(() => ({
    start: mockClipboardStart,
    setEnabled: jest.fn(),
    setTheme: jest.fn(),
  })),
}));

jest.mock('../../../src/shared/detection/feedback', () => ({
  ...jest.requireActual('../../../src/shared/detection/feedback'),
  computeAdaptiveThresholdAdjustments: mockComputeAdaptiveThresholdAdjustments,
}));

async function flushAsyncWork(rounds = 50): Promise<void> {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}

type StorageListener = (
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
) => void;

describe('content session revival after enable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      pg_settings: { enabled: false, debug: false },
    });
  });

  test('enabling a page that loaded while disabled runs the page setup once', async () => {
    const { startContentSession } = await import('../../../src/content/session/content-session');
    startContentSession();
    await flushAsyncWork();

    const addListener = chrome.storage.onChanged.addListener as jest.Mock;
    expect(addListener).toHaveBeenCalledTimes(1);
    const listener = addListener.mock.calls[0][0] as StorageListener;
    expect(mockPageStatusChipConstructor).not.toHaveBeenCalled();

    listener({ pg_settings: { newValue: { enabled: true, debug: false } } }, 'local');
    await flushAsyncWork();

    expect(mockPageStatusChipConstructor).toHaveBeenCalledTimes(1);
    expect(mockInitializeScope).toHaveBeenCalledTimes(1);
    expect(mockStartActivityHeartbeat).toHaveBeenCalledTimes(1);
    expect(mockResponseObserverStart).toHaveBeenCalledTimes(1);
    expect(mockClipboardStart).toHaveBeenCalledTimes(1);

    // A later disable→enable cycle re-enables the interceptor but must not
    // build a second chip or replay scope/observer setup.
    listener({ pg_settings: { newValue: { enabled: false, debug: false } } }, 'local');
    listener({ pg_settings: { newValue: { enabled: true, debug: false } } }, 'local');
    await flushAsyncWork();

    expect(mockPageStatusChipConstructor).toHaveBeenCalledTimes(1);
    expect(mockInitializeScope).toHaveBeenCalledTimes(1);
    expect(mockResponseObserverStart).toHaveBeenCalledTimes(1);
  });
});
