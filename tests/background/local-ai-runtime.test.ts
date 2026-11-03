import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type {
  DetectionOptions,
  ForwardedDetectPiiRequest,
  NerStatus,
} from '../../src/shared/protocol/message-types';
import { Settings } from '../../src/shared/protocol/settings-types';
import { detectionOptionsFromSettings } from '../../src/shared/detection/detection-config';
import { BACKGROUND_DETECTION_SCOPE } from '../../src/shared/detection/detection-owner-scope';

import {
  SYSTEM_CHECK_STORAGE_KEY,
  buildSystemCheckResult,
  loadSystemCheckResult,
} from '../../src/shared/persistence/system-check-storage';

jest.mock('../../src/shared/persistence/storage', () => ({
  loadSettings: jest.fn(),
  saveSettings: jest.fn(),
}));

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  closeOffscreenBestEffort: jest.fn(),
  scheduleOffscreenIdleUnload: jest.fn(),
  withDetectionOperation: jest.fn(),
}));

jest.mock('../../src/shared/protocol/runtime-transport', () => ({
  ...jest.requireActual('../../src/shared/protocol/runtime-transport'),
  sendMessageTyped: jest.fn(),
}));

import * as lifecycle from '../../src/background/offscreen-documents/offscreen-lifecycle';
import * as storage from '../../src/shared/persistence/storage';
import { sendMessageTyped } from '../../src/shared/protocol/runtime-transport';
import {
  isLocalAiWarmupInFlight,
  persistResolvedNerModel,
  runLocalAiWarmup,
  startLocalAiWarmup,
} from '../../src/background/local-ai-runtime';

const mockedLifecycle = lifecycle as jest.Mocked<typeof lifecycle>;
const mockedStorage = storage as jest.Mocked<typeof storage>;
const mockedSendMessage = sendMessageTyped as jest.MockedFunction<typeof sendMessageTyped>;

const READY_STATUS: NerStatus = {
  mode: 'transformers',
  state: 'ready',
  model: DEFAULT_SETTINGS.nerModel,
};

describe('local AI runtime', () => {
  let store: Record<string, unknown>;
  let settings: Settings;

  beforeEach(() => {
    jest.clearAllMocks();
    store = {};
    settings = { ...DEFAULT_SETTINGS, nerProvider: 'transformers' };

    (globalThis as any).chrome = {
      storage: {
        local: {
          get: jest.fn(async (key: string) => ({ [key]: store[key] })),
          set: jest.fn(async (value: Record<string, unknown>) => {
            store = { ...store, ...value };
          }),
        },
      },
    };

    mockedLifecycle.closeOffscreenBestEffort.mockResolvedValue(undefined);
    mockedLifecycle.scheduleOffscreenIdleUnload.mockResolvedValue(undefined);
    mockedLifecycle.withDetectionOperation.mockImplementation(async (operation) => operation());

    mockedStorage.loadSettings.mockImplementation(async () => settings);
    mockedStorage.saveSettings.mockImplementation(async (patch) => {
      settings = { ...settings, ...patch };
    });

    mockedSendMessage.mockImplementation((async (request: { type: string }) => {
      if (request.type === 'DETECT_PII') return detectionReply(READY_STATUS);
      return { ok: true };
    }) as never);
  });

  function detectionReply(status: NerStatus) {
    return { type: 'PII_RESULT', payload: { requestId: 'req', spans: [], nerStatus: status } };
  }

  async function seedResult(overrides: Partial<ReturnType<typeof buildSystemCheckResult>> = {}) {
    const seeded = {
      // Stored results are normalized on load, which recomputes the tier from
      // the memory signal — seed memory so the tier survives that round trip.
      ...buildSystemCheckResult({
        browserMemoryGb: overrides.browserMemoryGb ?? 8,
        webGpu: 'available',
      }),
      ...overrides,
    };
    store[SYSTEM_CHECK_STORAGE_KEY] = seeded;
    return seeded;
  }

  describe('runLocalAiWarmup', () => {
    test('answers directly when the provider is off', async () => {
      const status = await runLocalAiWarmup({ ...settings, nerProvider: 'off' });

      expect(status).toEqual(expect.objectContaining({ state: 'unavailable', mode: 'off' }));
      expect(mockedLifecycle.withDetectionOperation).not.toHaveBeenCalled();
    });

    test('runs one dummy detection and persists the resulting runtime state', async () => {
      await seedResult();

      const status = await runLocalAiWarmup(settings);

      expect(status).toEqual(READY_STATUS);
      // The warm-up is background-initiated, so it forwards the executor
      // contract — fully resolved options plus an owner scope — and not the
      // caller-facing intent shape a content script sends.
      const firstRequest = mockedSendMessage.mock.calls[0][0] as ForwardedDetectPiiRequest;
      expect(firstRequest.type).toBe('DETECT_PII');
      expect(firstRequest.payload.requestId).toMatch(/^local-ai-warmup-/);
      expect(firstRequest.payload.text).toBe('Alice from Acme visited Berlin.');
      expect(firstRequest.payload.ownerScope).toBe(BACKGROUND_DETECTION_SCOPE);
      expect(firstRequest.payload.config.ner_provider).toBe('transformers');
      expect(firstRequest.payload.config).toMatchObject({
        min_confidence: expect.any(Number),
        context_boost: settings.contextBoost,
        context_window: settings.contextWindow,
      });
      // The reply carried the status, so the run is the only round trip.
      expect(mockedSendMessage).toHaveBeenCalledTimes(1);
      expect(await loadSystemCheckResult()).toEqual(
        expect.objectContaining({ runtimeState: 'ready' }),
      );
    });

    test('treats a reply without a runtime status as nothing learned', async () => {
      await seedResult();
      mockedSendMessage.mockResolvedValue({
        type: 'PII_RESULT',
        payload: { requestId: 'req', spans: [] },
      } as never);

      const status = await runLocalAiWarmup(settings);

      expect(status.state).toBe('idle');
      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
      expect(mockedSendMessage).toHaveBeenCalledTimes(1);
    });

    test('persists a load failure by turning the provider off', async () => {
      await seedResult();
      mockedSendMessage.mockImplementation((async (request: { type: string }) => {
        if (request.type === 'DETECT_PII') {
          return { ok: false, error: 'model download failed' };
        }
        return { ok: true };
      }) as never);

      const status = await runLocalAiWarmup(settings);

      expect(status).toEqual(
        expect.objectContaining({ state: 'failed', message: 'model download failed' }),
      );
      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerProvider: 'off' });
      expect(await loadSystemCheckResult()).toEqual(
        expect.objectContaining({
          localAiState: 'off-load-failure',
          runtimeState: 'failed',
          loadFailure: expect.objectContaining({ message: 'model download failed' }),
        }),
      );
    });

    test('does not persist a failure when the message channel was torn down', async () => {
      await seedResult();
      mockedSendMessage.mockRejectedValue(
        new Error('Could not establish connection. Receiving end does not exist.'),
      );

      const status = await runLocalAiWarmup(settings);

      expect(status.state).toBe('idle');
      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
      expect(await loadSystemCheckResult()).toEqual(
        expect.objectContaining({ localAiState: 'enabled', runtimeState: 'not-loaded' }),
      );
    });
  });

  describe('startLocalAiWarmup', () => {
    test('a second caller joins the load already in flight', async () => {
      await seedResult();
      let releaseDetection: (value: unknown) => void = () => undefined;
      mockedSendMessage.mockImplementation((async (request: { type: string }) => {
        if (request.type === 'DETECT_PII') {
          return new Promise((resolve) => {
            releaseDetection = resolve;
          });
        }
        return detectionReply(READY_STATUS);
      }) as never);

      const first = startLocalAiWarmup(settings);
      const second = startLocalAiWarmup(settings);

      expect(isLocalAiWarmupInFlight()).toBe(true);
      releaseDetection(detectionReply(READY_STATUS));
      const [a, b] = await Promise.all([first, second]);

      expect(a).toEqual(READY_STATUS);
      expect(b).toEqual(READY_STATUS);
      const detections = mockedSendMessage.mock.calls.filter(
        ([request]) => (request as { type?: string }).type === 'DETECT_PII',
      );
      expect(detections).toHaveLength(1);
      expect(isLocalAiWarmupInFlight()).toBe(false);
    });

    test('starts a fresh load once the previous one settled', async () => {
      await seedResult();

      await startLocalAiWarmup(settings);
      await startLocalAiWarmup(settings);

      const detections = mockedSendMessage.mock.calls.filter(
        ([request]) => (request as { type?: string }).type === 'DETECT_PII',
      );
      expect(detections).toHaveLength(2);
    });
  });

  describe('persistResolvedNerModel', () => {
    // The call site hands over the config the background actually forwarded, so
    // the test builds it with the same resolver instead of a hand-written
    // partial: a resolved config always names a provider, a model and a dtype.
    const resolved = (overrides: DetectionOptions) =>
      detectionOptionsFromSettings(settings, overrides);
    const transformerConfig = () =>
      resolved({ ner_provider: 'transformers', ner_model: 'bardsai' });

    test('ignores configs that did not run the transformer provider', async () => {
      await persistResolvedNerModel(READY_STATUS, resolved({ ner_provider: 'off' }));
      await persistResolvedNerModel(READY_STATUS, resolved({ ner_provider: 'fixture' }));

      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
      expect(mockedSendMessage).not.toHaveBeenCalled();
    });

    test('stores the active model a stale request resolved to', async () => {
      await persistResolvedNerModel(
        { ...READY_STATUS, model: 'bardsai' },
        resolved({ ner_provider: 'transformers', ner_model: 'hikmaai' }),
      );

      expect(mockedStorage.saveSettings).toHaveBeenCalledWith({ nerModel: 'bardsai' });
    });

    test('leaves settings alone when the resolved model matches or is unknown', async () => {
      await persistResolvedNerModel({ ...READY_STATUS, model: 'bardsai' }, transformerConfig());
      await persistResolvedNerModel(undefined, transformerConfig());
      await persistResolvedNerModel({ ...READY_STATUS, state: 'idle' }, transformerConfig());

      expect(mockedStorage.saveSettings).not.toHaveBeenCalled();
    });

    test('swallows a failed settings write', async () => {
      mockedStorage.saveSettings.mockRejectedValue(new Error('quota exceeded'));

      await expect(
        persistResolvedNerModel(
          { ...READY_STATUS, model: 'bardsai' },
          resolved({ ner_provider: 'transformers', ner_model: 'hikmaai' }),
        ),
      ).resolves.toBeUndefined();
    });
  });
});
