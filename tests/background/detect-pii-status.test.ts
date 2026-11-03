import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type { NerStatus } from '../../src/shared/protocol/message-types';

const SETTINGS_KEY = 'pg_settings';

const readyStatus: NerStatus = {
  mode: 'transformers',
  state: 'ready',
  model: 'bardsai',
  modelLabel: 'BardsAI eu-pii-anonimization',
  device: 'wasm',
  timings: { totalMs: 21 },
};

const mockPersistResolvedNerModel = jest.fn();
const mockWithDetectionOperation = jest.fn();

jest.mock('../../src/background/system-check-runtime', () => ({
  applyCriticalRecommendation: jest.fn(),
  dismissCriticalLocalAiModal: jest.fn(),
  ensureSystemCheckResult: jest.fn(),
  rerunSystemCheck: jest.fn(),
  setLocalAiDetection: jest.fn(),
}));

jest.mock('../../src/background/local-ai-runtime', () => ({
  persistResolvedNerModel: (...args: unknown[]) => mockPersistResolvedNerModel(...args),
  runLocalAiWarmup: jest.fn(),
}));

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  cancelDetectionBestEffort: jest.fn(),
  isDetectionDocumentOpen: jest.fn(),
  withDetectionOperation: (...args: unknown[]) => mockWithDetectionOperation(...args),
}));

jest.mock('../../src/background/company-secrets/company-secrets-runtime', () => ({
  initializeCompanySecretsWithin: jest.fn(async () => ({ settled: true })),
}));

interface FakeChromeOptions {
  sendMessage: jest.Mock;
}

function installChrome({ sendMessage }: FakeChromeOptions): void {
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async () => ({
          [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, nerProvider: 'transformers' },
        })),
      },
      session: {
        get: jest.fn(async () => ({})),
        set: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
      },
    },
    runtime: { id: 'test-extension-id', sendMessage },
  };
}

async function loadHandlers(): Promise<
  (typeof import('../../src/background/background-routes'))['BACKGROUND_HANDLERS']
> {
  jest.resetModules();
  const routes = await import('../../src/background/background-routes');
  return routes.BACKGROUND_HANDLERS;
}

function sender(): chrome.runtime.MessageSender {
  return { id: 'test-extension-id', tab: { id: 3 } } as chrome.runtime.MessageSender;
}

describe('DETECT_PII resolved model persistence', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockPersistResolvedNerModel.mockReset();
    mockWithDetectionOperation.mockReset();
    mockWithDetectionOperation.mockImplementation(async (operation: () => Promise<unknown>) =>
      operation(),
    );
  });

  test('persists the model from the detection reply without a status round trip', async () => {
    const result = {
      type: 'PII_RESULT',
      payload: { requestId: 'req-1', spans: [], nerStatus: readyStatus },
    };
    const sendMessage = jest.fn(async (_message: { type: string }) => result);
    installChrome({ sendMessage });
    const handlers = await loadHandlers();
    const sendResponse = jest.fn();

    await handlers.DETECT_PII(
      { type: 'DETECT_PII', payload: { text: 'Ada Lovelace', requestId: 'req-1' } },
      sender(),
      sendResponse,
    );

    expect(sendResponse).toHaveBeenCalledWith(result);
    expect(mockPersistResolvedNerModel).toHaveBeenCalledWith(
      readyStatus,
      expect.objectContaining({ ner_provider: 'transformers' }),
    );
    expect(sendMessage.mock.calls.map(([message]) => message.type)).toEqual(['DETECT_PII']);
  });

  test('hands the reply status to the persistence step even when it is absent', async () => {
    const result = { type: 'PII_RESULT', payload: { requestId: 'req-1', spans: [] } };
    installChrome({ sendMessage: jest.fn(async () => result) });
    const handlers = await loadHandlers();

    await handlers.DETECT_PII(
      { type: 'DETECT_PII', payload: { text: 'Ada Lovelace', requestId: 'req-1' } },
      sender(),
      jest.fn(),
    );

    expect(mockPersistResolvedNerModel).toHaveBeenCalledWith(undefined, expect.anything());
  });
});
