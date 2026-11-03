import { detectPii, WasmBridgeError } from '../../src/offscreen/wasm-bridge';
import type {
  DetectionOptions,
  NerStatus,
  NerTimingInfo,
  PiiSpan,
} from '../../src/shared/protocol/message-types';
import {
  detectWithExternalNer,
  getNerStatus,
  nerStatusEqual,
  resetNerProviderStateForTests,
  setNerProviderFactoryForTests,
} from '../../src/offscreen/detection';
import { NerProviderUnavailableError, type NerProvider } from '../../src/offscreen/ner-provider';
import {
  detectionOptionsFromSettings,
  providerOffNerStatus,
  unavailableNerStatus,
} from '../../src/shared/detection/detection-config';
import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';

jest.mock('../../src/offscreen/wasm-bridge', () => ({
  detectPii: jest.fn().mockResolvedValue([]),
  WasmBridgeError: jest.requireActual<typeof import('../../src/offscreen/wasm-bridge')>(
    '../../src/offscreen/wasm-bridge',
  ).WasmBridgeError,
}));

describe('offscreen detection flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetNerProviderStateForTests();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetNerProviderStateForTests();
  });

  function silenceExpectedNerFailureLogs(): jest.SpyInstance {
    return jest.spyOn(console, 'error').mockImplementation(() => undefined);
  }

  test('reports invalid transformer model requests as BardsAI before first detection', () => {
    expect(getNerStatus({ ner_provider: 'transformers', ner_model: 'banana' as any })).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'idle',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
        message: 'BardsAI EU multilingual will load on first detection.',
      }),
    );
  });

  test('caller overrides cannot claim the resolved thresholds', () => {
    // A caller names the provider, model and dtype it wants. Detector tuning is
    // resolved from settings, so those fields are not part of its contract and
    // are ignored even if a caller sends them anyway.
    const overrides: DetectionOptions = {
      ner_provider: 'transformers',
      ner_model: 'bardsai',
      // @ts-expect-error thresholds are resolved config, not caller intent
      min_confidence: 0.01,
      context_boost: 0,
      context_window: 0,
    };

    const resolved = detectionOptionsFromSettings(DEFAULT_SETTINGS, overrides);

    expect(resolved.min_confidence).toBe(
      detectionOptionsFromSettings(DEFAULT_SETTINGS).min_confidence,
    );
    expect(resolved.context_boost).toBe(DEFAULT_SETTINGS.contextBoost);
    expect(resolved.context_window).toBe(DEFAULT_SETTINGS.contextWindow);
  });

  test('passes fixture NER candidates into the WASM detector', async () => {
    const text = 'My name is Ada Lovelace and I work at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };

    await detectWithExternalNer(text, config);

    expect(detectPii).toHaveBeenCalledWith(
      text,
      config,
      expect.arrayContaining([
        expect.objectContaining({
          entity_type: 'PERSON',
          text: 'Ada Lovelace',
          source: 'ner',
        }),
        expect.objectContaining({
          entity_type: 'ORGANIZATION',
          text: 'Acme Corp',
          source: 'ner',
        }),
      ]),
    );
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({ mode: 'fixture', state: 'ready' }),
    );
  });

  test('carries the runtime status the run produced on its result', async () => {
    const text = 'My name is Ada Lovelace.';
    const config = { ner_provider: 'transformers' as const, ner_model: 'bardsai' as const };
    const provider: NerProvider = {
      mode: 'transformers',
      model: 'hikmaai',
      modelLabel: 'HikmaAI DistilBERT PII',
      detect: jest.fn().mockResolvedValue([]),
      getDevice: () => 'wasm',
      getLastTiming: () => ({ totalMs: 5 }),
    };
    setNerProviderFactoryForTests(() => provider);

    const result = await detectWithExternalNer(text, config);

    expect(result.nerStatus).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'ready',
        model: 'hikmaai',
        device: 'wasm',
      }),
    );
  });

  test('re-joins raw NER labels onto the pipeline result without mutating it', async () => {
    const text = 'My name is Ada Lovelace.';
    const config = { ner_provider: 'fixture' as const };
    const providerSpan: PiiSpan = {
      start: 11,
      end: 23,
      entity_type: 'PERSON',
      score: 0.9,
      text: 'Ada Lovelace',
      source: 'ner',
      nerRawLabel: 'B-PER',
    };
    setNerProviderFactoryForTests(() => ({
      mode: 'fixture',
      detect: jest.fn().mockResolvedValue([providerSpan]),
    }));
    // The Rust span has no nerRawLabel field, so this is what crosses back.
    const wireSpan: PiiSpan = {
      start: providerSpan.start,
      end: providerSpan.end,
      entity_type: providerSpan.entity_type,
      score: providerSpan.score,
      text: providerSpan.text,
      source: providerSpan.source,
    };
    jest.mocked(detectPii).mockResolvedValueOnce([wireSpan]);

    const result = await detectWithExternalNer(text, config);

    expect(result.spans).toEqual([{ ...wireSpan, nerRawLabel: 'B-PER' }]);
    // Decoration returns a new object; the pipeline's own span stays untouched.
    expect(result.spans[0]).not.toBe(wireSpan);
    expect(wireSpan).not.toHaveProperty('nerRawLabel');
  });

  test('off mode skips external NER candidates and answers with the shared off status', async () => {
    const text = 'My name is Ada Lovelace.';
    const config = { ner_provider: 'off' as const };

    const result = await detectWithExternalNer(text, config);

    expect(detectPii).toHaveBeenCalledWith(
      text,
      expect.objectContaining({ ner_provider: 'off' }),
      [],
    );
    expect(result.nerStatus).toEqual(providerOffNerStatus());
    expect(getNerStatus(config)).toEqual(providerOffNerStatus());
  });

  test('a mode with no provider answers with the shared unavailable status', async () => {
    const config = { ner_provider: 'transformers' as const };
    setNerProviderFactoryForTests(() => null);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const result = await detectWithExternalNer('My name is Ada Lovelace.', config);

    const expected = unavailableNerStatus(
      'transformers',
      'bardsai',
      'No NER provider is available for the selected mode.',
    );
    expect(result.nerFailure).toEqual({ state: 'unavailable', message: expected.message });
    expect(result.nerStatus).toEqual(expected);
    expect(getNerStatus(config)).toEqual(expected);
  });

  test('regex-only detections do not clear a ready transformer model status', async () => {
    const text = 'John Smith lives in Berlin.';
    const staleConfig = {
      ner_provider: 'transformers' as const,
      ner_model: 'bardsai' as const,
    };
    const hikmaAiProvider: NerProvider = {
      mode: 'transformers',
      model: 'hikmaai',
      modelLabel: 'HikmaAI DistilBERT PII',
      detect: jest.fn().mockResolvedValue([]),
    };

    setNerProviderFactoryForTests(({ modelKey: model }) => {
      if (model === 'bardsai') {
        return { ...hikmaAiProvider, model: 'bardsai', modelLabel: 'BardsAI EU multilingual' };
      }
      return null;
    });

    await detectWithExternalNer(text, staleConfig);
    await detectWithExternalNer('test', { ner_provider: 'off' });

    expect(getNerStatus(staleConfig)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'ready',
        model: 'bardsai',
      }),
    );
  });

  test('a ready snapshot for another model does not answer for the requested one', async () => {
    // The provider is the only seam that can produce a snapshot whose model
    // differs from the requested one; the status lookup must key on it.
    setNerProviderFactoryForTests(() => ({
      mode: 'transformers',
      model: 'hikmaai',
      modelLabel: 'HikmaAI DistilBERT PII',
      detect: jest.fn().mockResolvedValue([]),
    }));

    await detectWithExternalNer('My name is Ada Lovelace.', {
      ner_provider: 'transformers',
      ner_model: 'bardsai',
    });

    expect(getNerStatus({ ner_provider: 'transformers', ner_model: 'bardsai' })).toEqual({
      mode: 'transformers',
      state: 'idle',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      message: 'BardsAI EU multilingual will load on first detection.',
    });
  });

  test('transformers mode reports failed after the real runtime fails', async () => {
    const text = 'My name is Ada Lovelace.';
    const config = { ner_provider: 'transformers' as const };
    const consoleError = silenceExpectedNerFailureLogs();

    await detectWithExternalNer(text, config);

    expect(consoleError).toHaveBeenCalledWith(
      '[PG:offscreen] NER provider failed:',
      expect.any(Error),
    );
    expect(detectPii).toHaveBeenCalledWith(
      text,
      expect.objectContaining({ ner_provider: 'transformers' }),
      [],
    );
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'failed',
      }),
    );
  });

  test('falls back to regex-only detection when NER inference fails', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };
    const failingProvider: NerProvider = {
      mode: 'fixture',
      detect: jest.fn().mockRejectedValue(new Error('fixture failure')),
    };

    setNerProviderFactoryForTests(() => failingProvider);
    const consoleError = silenceExpectedNerFailureLogs();

    const result = await detectWithExternalNer(text, config);

    expect(consoleError).toHaveBeenCalledWith(
      '[PG:offscreen] NER provider failed:',
      expect.any(Error),
    );
    expect(failingProvider.detect).toHaveBeenCalledWith(text, undefined);
    expect(detectPii).toHaveBeenCalledWith(
      text,
      expect.objectContaining({ ner_provider: 'fixture' }),
      [],
    );
    expect(result.nerFailure).toEqual({ state: 'failed', message: 'fixture failure' });
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'fixture',
        state: 'failed',
        message: 'fixture failure',
      }),
    );
  });

  test('returns NER overhead timing distinct from total detection', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };

    const result = await detectWithExternalNer(text, config);

    expect(result.spans).toEqual([]);
    expect(result.nerFailure).toBeUndefined();
    expect(typeof result.nerMs).toBe('number');
    expect(result.nerMs!).toBeGreaterThanOrEqual(0);
  });

  test('surfaces provider timing metadata through NER status', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'transformers' as const };
    const timing = {
      totalMs: 42,
      loadMs: 20,
      inferenceMs: 22,
      chunkCount: 3,
      textBytes: 128,
      wasCold: true,
    };
    const timedProvider: NerProvider = {
      mode: 'transformers',
      detect: jest.fn().mockResolvedValue([]),
      getLastTiming: jest.fn().mockReturnValue(timing),
      getDevice: jest.fn().mockReturnValue('wasm'),
    };

    setNerProviderFactoryForTests(() => timedProvider);

    await detectWithExternalNer(text, config);

    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'ready',
        device: 'wasm',
        timings: timing,
      }),
    );
  });

  test('uses BardsAI for invalid transformer model requests', async () => {
    const text = 'John Smith lives in Berlin.';
    const config = {
      ner_provider: 'transformers' as const,
      ner_model: 'banana' as any,
    };
    const bardsAiProvider: NerProvider = {
      mode: 'transformers',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      detect: jest.fn().mockResolvedValue([]),
    };
    const providerFactory = jest.fn(({ modelKey: model }) => {
      if (model === 'bardsai') return bardsAiProvider;
      return null;
    });

    setNerProviderFactoryForTests(providerFactory);

    await detectWithExternalNer(text, config);

    expect(providerFactory).toHaveBeenCalledTimes(1);
    expect(providerFactory).toHaveBeenCalledWith({
      mode: 'transformers',
      modelKey: 'bardsai',
      webGpuDtypePreference: undefined,
    });
    expect(bardsAiProvider.detect).toHaveBeenCalledWith(text, undefined);
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'ready',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
      }),
    );
  });

  test('forwards the q4f16 WebGPU dtype preference from config to the provider factory', async () => {
    const text = 'John Smith lives in Berlin.';
    const config = {
      ner_provider: 'transformers' as const,
      ner_model: 'bardsai' as const,
      ner_webgpu_dtype: 'q4f16' as const,
    };
    const bardsAiProvider: NerProvider = {
      mode: 'transformers',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      detect: jest.fn().mockResolvedValue([]),
    };
    const providerFactory = jest.fn(() => bardsAiProvider);

    setNerProviderFactoryForTests(providerFactory);

    await detectWithExternalNer(text, config);

    expect(providerFactory).toHaveBeenCalledWith({
      mode: 'transformers',
      modelKey: 'bardsai',
      webGpuDtypePreference: 'q4f16',
    });
  });

  test('does not fall back to deprecated transformer models when the standard model is unavailable', async () => {
    const text = 'John Smith lives in Berlin.';
    const config = {
      ner_provider: 'transformers' as const,
      ner_model: 'bardsai' as const,
    };
    const bardsAiProvider: NerProvider = {
      mode: 'transformers',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      detect: jest.fn().mockRejectedValue(new Error('missing bardsai assets')),
    };
    const providerFactory = jest.fn(({ modelKey: model }) => {
      if (model === 'bardsai') return bardsAiProvider;
      return null;
    });

    setNerProviderFactoryForTests(providerFactory);
    const consoleError = silenceExpectedNerFailureLogs();

    await detectWithExternalNer(text, config);

    expect(consoleError).toHaveBeenCalledWith(
      '[PG:offscreen] NER provider failed:',
      expect.any(Error),
    );
    expect(providerFactory).toHaveBeenCalledTimes(1);
    expect(providerFactory).toHaveBeenCalledWith({
      mode: 'transformers',
      modelKey: 'bardsai',
      webGpuDtypePreference: undefined,
    });
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'failed',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
      }),
    );
  });

  test('reports unavailable only for packaged-asset failures', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'transformers' as const };
    const provider: NerProvider = {
      mode: 'transformers',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      detect: jest
        .fn()
        .mockRejectedValue(new NerProviderUnavailableError('Missing transformer NER assets')),
    };

    setNerProviderFactoryForTests(() => provider);
    const consoleError = silenceExpectedNerFailureLogs();

    await detectWithExternalNer(text, config);

    expect(consoleError).toHaveBeenCalledWith(
      '[PG:offscreen] NER provider failed:',
      expect.any(NerProviderUnavailableError),
    );
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'transformers',
        state: 'unavailable',
        model: 'bardsai',
      }),
    );
  });

  test('maps a WASM engine that failed to initialize to the unavailable status', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };
    jest
      .mocked(detectPii)
      .mockRejectedValueOnce(
        new WasmBridgeError('initialization', 'WASM module is not initialized'),
      );

    await expect(detectWithExternalNer(text, config)).rejects.toThrow(
      'WASM module is not initialized',
    );
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({
        mode: 'fixture',
        state: 'unavailable',
        message: 'WASM module is not initialized',
      }),
    );
  });

  test('leaves a malformed-output failure as an ordinary failed run', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };
    jest
      .mocked(detectPii)
      .mockRejectedValueOnce(new WasmBridgeError('malformed-output', 'bad spans payload'));

    await expect(detectWithExternalNer(text, config)).rejects.toThrow('bad spans payload');
    // A pipeline bug is not an environment problem: the provider itself is
    // still loaded, so the status must not fall back to 'unavailable'.
    expect(getNerStatus(config).state).toBe('ready');
  });

  test('falls back to regex-only without blocking when transformer assets are missing', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'transformers' as const };
    const provider: NerProvider = {
      mode: 'transformers',
      detect: jest
        .fn()
        .mockRejectedValue(new NerProviderUnavailableError('Missing transformer NER assets')),
    };

    setNerProviderFactoryForTests(() => provider);
    const consoleError = silenceExpectedNerFailureLogs();

    const result = await detectWithExternalNer(text, config);

    expect(consoleError).toHaveBeenCalledWith(
      '[PG:offscreen] NER provider failed:',
      expect.any(Error),
    );
    expect(detectPii).toHaveBeenCalledWith(
      text,
      expect.objectContaining({ ner_provider: 'transformers' }),
      [],
    );
    expect(result.spans).toEqual([]);
    expect(result.nerFailure).toEqual({
      state: 'unavailable',
      message: 'Missing transformer NER assets',
    });
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({ mode: 'transformers', state: 'unavailable' }),
    );
  });

  test('reports loading while a provider is still running', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };
    let resolveDetect: (spans: []) => void = () => {};
    const pendingProvider: NerProvider = {
      mode: 'fixture',
      detect: jest.fn(
        () =>
          new Promise<[]>((resolve) => {
            resolveDetect = resolve;
          }),
      ),
    };

    setNerProviderFactoryForTests(() => pendingProvider);
    const detection = detectWithExternalNer(text, config);

    // The run awaits the debug-flag read before it starts the provider, so the
    // loading transition lands after the storage promise chain. A macrotask
    // waits past it instead of racing the first-read path when this test runs
    // before any test that already primed that cache.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getNerStatus(config)).toEqual(
      expect.objectContaining({ mode: 'fixture', state: 'loading' }),
    );

    resolveDetect([]);
    await detection;
  });

  test('cancels before starting provider work', async () => {
    const abortController = new AbortController();
    abortController.abort();

    await expect(
      detectWithExternalNer('Ada Lovelace', { ner_provider: 'fixture' }, abortController.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(detectPii).not.toHaveBeenCalled();
  });

  test('cancels after NER before handing off to WASM', async () => {
    const text = 'Ada Lovelace works at Acme Corp.';
    const config = { ner_provider: 'fixture' as const };
    const abortController = new AbortController();
    const cancelingProvider: NerProvider = {
      mode: 'fixture',
      detect: jest.fn().mockImplementation(() => {
        abortController.abort();
        return Promise.resolve([]);
      }),
    };

    setNerProviderFactoryForTests(() => cancelingProvider);

    await expect(detectWithExternalNer(text, config, abortController.signal)).rejects.toMatchObject(
      {
        name: 'AbortError',
      },
    );
    expect(detectPii).not.toHaveBeenCalled();
  });

  test('nerStatusEqual treats timing-only differences as a change', () => {
    const base: NerStatus = {
      mode: 'transformers',
      state: 'ready',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      device: 'webgpu',
      message: 'BardsAI EU multilingual is ready.',
    };
    const cold: NerTimingInfo = { totalMs: 10, loadMs: 8, wasCold: true };
    const warm: NerTimingInfo = { totalMs: 20, loadMs: 0, wasCold: false };

    // Status changes only by timing → NOT equal → setNerStatus broadcasts.
    expect(nerStatusEqual({ ...base, timings: cold }, { ...base, timings: warm })).toBe(false);
    // Identical timings (including absent on both sides) → equal → no broadcast.
    expect(nerStatusEqual({ ...base, timings: cold }, { ...base, timings: { ...cold } })).toBe(
      true,
    );
    expect(nerStatusEqual(base, base)).toBe(true);
    // Timing presence-only changes are also changes.
    expect(nerStatusEqual({ ...base, timings: cold }, base)).toBe(false);
  });

  test('a ready→ready timing refresh still broadcasts NER_STATUS_CHANGED', async () => {
    const text = 'My name is Ada Lovelace.';
    const config = { ner_provider: 'fixture' as const };

    const sendMessageCalls: unknown[] = [];
    jest.spyOn(chrome.runtime, 'sendMessage').mockImplementation((message: unknown) => {
      sendMessageCalls.push(message);
      return Promise.resolve({});
    });

    const firstTimings = { totalMs: 10, loadMs: 8, wasCold: true };
    const secondTimings = { totalMs: 20, loadMs: 0, wasCold: false };
    let currentTimings = firstTimings;
    setNerProviderFactoryForTests(() => ({
      mode: 'fixture' as const,
      detect: jest.fn().mockResolvedValue([]),
      getLastTiming: () => currentTimings,
    }));

    await detectWithExternalNer(text, config);
    const broadcastsBeforeSecondRun = sendMessageCalls.filter(
      (m) => (m as { type?: string }).type === 'NER_STATUS_CHANGED',
    ).length;

    currentTimings = secondTimings;
    await detectWithExternalNer(text, config);

    const broadcasts = sendMessageCalls.filter(
      (m) => (m as { type?: string }).type === 'NER_STATUS_CHANGED',
    ) as Array<{ type: string; payload: { state: string; timings?: { totalMs: number } } }>;

    // With the fix the second run broadcasts both a loading state and a
    // ready state whose timings carry the refreshed values.
    expect(broadcasts.length).toBeGreaterThan(broadcastsBeforeSecondRun);
    expect(broadcasts.at(-1)?.payload.state).toBe('ready');
    expect(broadcasts.at(-1)?.payload.timings).toStrictEqual(secondTimings);
    expect(broadcasts.at(-2)?.payload.state).toBe('loading');
  });
});
