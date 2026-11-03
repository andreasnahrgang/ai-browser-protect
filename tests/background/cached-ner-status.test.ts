import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type { NerStatus } from '../../src/shared/protocol/message-types';
import {
  notLoadedNerStatus,
  providerOffNerStatus,
} from '../../src/shared/detection/detection-config';

const SETTINGS_KEY = 'pg_settings';

const readyStatus: NerStatus = {
  mode: 'transformers',
  state: 'ready',
  model: 'bardsai',
  modelLabel: 'BardsAI eu-pii-anonimization',
  device: 'wasm',
  timings: { totalMs: 1200, loadMs: 900, inferenceMs: 28, chunkCount: 2, wasCold: true },
};

const mockRunLocalAiWarmup = jest.fn();
const mockWithDetectionOperation = jest.fn();

jest.mock('../../src/background/system-check-runtime', () => ({
  applyCriticalRecommendation: jest.fn(),
  dismissCriticalLocalAiModal: jest.fn(),
  ensureSystemCheckResult: jest.fn(),
  rerunSystemCheck: jest.fn(),
  setLocalAiDetection: jest.fn(),
}));

jest.mock('../../src/background/local-ai-runtime', () => ({
  persistResolvedNerModel: jest.fn(),
  runLocalAiWarmup: (...args: unknown[]) => mockRunLocalAiWarmup(...args),
}));

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  cancelDetectionBestEffort: jest.fn(),
  isDetectionDocumentOpen: jest.fn(),
  withDetectionOperation: (...args: unknown[]) => mockWithDetectionOperation(...args),
}));

interface FakeSessionArea {
  get: jest.Mock;
  set: jest.Mock;
  remove: jest.Mock;
  stored: () => Record<string, unknown>;
}

function sessionArea(initial: Record<string, unknown> = {}): FakeSessionArea {
  let stored: Record<string, unknown> = { ...initial };
  return {
    get: jest.fn(async (key: string) => ({ [key]: stored[key] })),
    set: jest.fn(async (value: Record<string, unknown>) => {
      stored = { ...stored, ...value };
    }),
    remove: jest.fn(async (key: string) => {
      delete stored[key];
    }),
    stored: () => stored,
  };
}

function installChrome(options: {
  session?: FakeSessionArea;
  nerProvider?: string;
  sendMessage?: jest.Mock;
}): void {
  const session = options.session ?? sessionArea();
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async () => ({
          [SETTINGS_KEY]: {
            ...DEFAULT_SETTINGS,
            nerProvider: options.nerProvider ?? 'transformers',
          },
        })),
      },
      session,
    },
    runtime: {
      sendMessage: options.sendMessage ?? jest.fn(),
    },
  };
}

/** Load fresh routes over fresh cache module state, as a restarted worker would. */
async function loadHandlers(): Promise<
  (typeof import('../../src/background/background-routes'))['BACKGROUND_HANDLERS']
> {
  jest.resetModules();
  const routes = await import('../../src/background/background-routes');
  return routes.BACKGROUND_HANDLERS;
}

function sender(): chrome.runtime.MessageSender {
  return { id: 'test-extension-id' } as chrome.runtime.MessageSender;
}

describe('GET_CACHED_NER_STATUS', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    mockRunLocalAiWarmup.mockReset();
    mockWithDetectionOperation.mockReset();
  });

  test('answers from the recorded status without opening the document', async () => {
    installChrome({ session: sessionArea({ pg_ner_status: readyStatus }) });
    const handlers = await loadHandlers();
    const sendResponse = jest.fn();

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({ type: 'NER_STATUS', payload: readyStatus });
    expect(mockWithDetectionOperation).not.toHaveBeenCalled();
  });

  test('reports idle when nothing has been recorded yet', async () => {
    installChrome({});
    const handlers = await loadHandlers();
    const sendResponse = jest.fn();

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({
      type: 'NER_STATUS',
      payload: notLoadedNerStatus('transformers', DEFAULT_SETTINGS.nerModel),
    });
    expect(mockWithDetectionOperation).not.toHaveBeenCalled();
  });

  test('reports the shared not-loaded answer when the record describes another provider mode', async () => {
    const offStatus: NerStatus = { mode: 'off', state: 'unavailable' };
    installChrome({ session: sessionArea({ pg_ner_status: offStatus }) });
    const handlers = await loadHandlers();
    const sendResponse = jest.fn();

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({
      type: 'NER_STATUS',
      payload: notLoadedNerStatus('transformers', DEFAULT_SETTINGS.nerModel),
    });
  });

  test('reports the shared off answer without reading the record when detection is off', async () => {
    const session = sessionArea({ pg_ner_status: readyStatus });
    installChrome({ session, nerProvider: 'off' });
    const handlers = await loadHandlers();
    const sendResponse = jest.fn();

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), sendResponse);

    expect(sendResponse).toHaveBeenCalledWith({
      type: 'NER_STATUS',
      payload: providerOffNerStatus(DEFAULT_SETTINGS.nerModel),
    });
    expect(session.get).not.toHaveBeenCalled();
  });

  test('reports the warm-up result recorded before the reply', async () => {
    installChrome({});
    mockRunLocalAiWarmup.mockResolvedValue(readyStatus);
    const handlers = await loadHandlers();
    const warmUp = jest.fn();
    const cached = jest.fn();

    await handlers.WARM_UP_LOCAL_AI({ type: 'WARM_UP_LOCAL_AI' }, sender(), warmUp);

    expect(warmUp).toHaveBeenCalledWith({ type: 'NER_STATUS', payload: readyStatus });

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), cached);
    expect(cached).toHaveBeenCalledWith({ type: 'NER_STATUS', payload: readyStatus });
  });

  test('records the live status a GET_NER_STATUS read reports', async () => {
    const sendMessage = jest.fn(async () => ({ type: 'NER_STATUS', payload: readyStatus }));
    installChrome({ sendMessage });
    mockWithDetectionOperation.mockImplementation(async (operation: () => Promise<unknown>) =>
      operation(),
    );
    const handlers = await loadHandlers();
    const live = jest.fn();
    const cached = jest.fn();

    await handlers.GET_NER_STATUS({ type: 'GET_NER_STATUS' }, sender(), live);

    expect(live).toHaveBeenCalledWith({ type: 'NER_STATUS', payload: readyStatus });

    await handlers.GET_CACHED_NER_STATUS({ type: 'GET_CACHED_NER_STATUS' }, sender(), cached);
    expect(cached).toHaveBeenCalledWith({ type: 'NER_STATUS', payload: readyStatus });
  });
});
