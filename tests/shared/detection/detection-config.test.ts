import {
  decodeNerStatusFailure,
  detectionOptionsFromSettings,
  fallbackNerStatus,
  notLoadedNerStatus,
  providerOffNerStatus,
  unavailableNerStatus,
} from '../../../src/shared/detection/detection-config';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { DEFAULT_NER_MODEL } from '../../../src/shared/protocol/ner-catalog';
import type { DetectionOptions } from '../../../src/shared/protocol/message-types';
import { minResolvedThreshold } from '../../../src/shared/detection/sensitivity-resolver';

describe('detection config from settings', () => {
  test('maps persisted NER provider and detector thresholds into request config', () => {
    const overrides = {
      ...DEFAULT_SETTINGS,
      globalSensitivityPosition: 0.72,
      contextBoost: 0.2,
      contextWindow: 9,
      nerProvider: 'fixture' as const,
      nerModel: 'bardsai' as const,
      nerWebGpuDtype: 'q4f16' as const,
    };
    const config = detectionOptionsFromSettings(overrides);

    expect(config).toEqual(
      expect.objectContaining({
        // min_confidence is the lowest resolved threshold across all entity types so WASM
        // never pre-filters a span that the per-entity resolver wants to keep.
        min_confidence: minResolvedThreshold(overrides),
        context_boost: 0.2,
        context_window: 9,
        ner_provider: 'fixture',
        ner_model: 'bardsai',
        ner_webgpu_dtype: 'q4f16',
      }),
    );
  });

  test('defaults the WebGPU dtype to the persisted low-memory preference', () => {
    const config = detectionOptionsFromSettings(DEFAULT_SETTINGS);

    expect(config.ner_webgpu_dtype).toBe('q4f16');
  });

  test('lets explicit request config override the persisted provider mode', () => {
    const config = detectionOptionsFromSettings(
      { ...DEFAULT_SETTINGS, nerProvider: 'fixture' },
      { ner_provider: 'off' },
    );

    expect(config).toEqual(
      expect.objectContaining({
        ner_provider: 'off',
      }),
    );
  });

  test('ignores caller-supplied thresholds so settings stay the detector authority', () => {
    const settings = { ...DEFAULT_SETTINGS, globalSensitivityPosition: 0.8, contextBoost: 0.35 };
    // An untyped wire payload can still carry these fields; settings must win.
    const config = detectionOptionsFromSettings(settings, {
      min_confidence: 0.01,
      context_boost: 0,
      context_window: 1,
      ner_model: 'hikmaai',
    } as DetectionOptions);

    expect(config).toEqual({
      min_confidence: minResolvedThreshold(settings),
      context_boost: 0.35,
      context_window: settings.contextWindow,
      ner_provider: settings.nerProvider,
      ner_model: 'hikmaai',
      ner_webgpu_dtype: settings.nerWebGpuDtype,
    });
  });

  test('builds a failed fallback status that names the model', () => {
    expect(fallbackNerStatus('fixture', DEFAULT_NER_MODEL, 'status check failed')).toEqual({
      mode: 'fixture',
      state: 'failed',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      message: 'status check failed',
    });
  });

  test('names the provider-off answer once', () => {
    expect(providerOffNerStatus()).toEqual({
      mode: 'off',
      state: 'unavailable',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      message: 'Local AI detection is turned off.',
    });
  });

  test('describes an unloaded transformer model and when it will load', () => {
    expect(notLoadedNerStatus('transformers')).toEqual({
      mode: 'transformers',
      state: 'idle',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      message: 'BardsAI EU multilingual will load on first detection.',
    });
  });

  test('an unloaded fixture or off mode carries no load message', () => {
    expect(notLoadedNerStatus('fixture')).toEqual({
      mode: 'fixture',
      state: 'idle',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
    });
    expect(notLoadedNerStatus('off')).toEqual(providerOffNerStatus());
  });

  test('honours an explicit catalog model when constructing statuses', () => {
    expect(unavailableNerStatus('transformers', 'hikmaai', 'assets missing')).toEqual({
      mode: 'transformers',
      state: 'unavailable',
      model: 'hikmaai',
      modelLabel: 'HikmaAI DistilBERT PII',
      message: 'assets missing',
    });
    expect(providerOffNerStatus('hikmaai').model).toBe('hikmaai');
  });

  test('an unknown model resolves to the active one', () => {
    expect(providerOffNerStatus('not-a-model' as any).model).toBe('bardsai');
  });

  test('decodes a real pipeline error as a non-transient failure', () => {
    expect(decodeNerStatusFailure('transformers', 'WASM init failed')).toEqual({
      status: {
        mode: 'transformers',
        state: 'failed',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
        message: 'WASM init failed',
      },
      transient: false,
    });
  });

  test('decodes an unrecognised message as a non-transient load failure', () => {
    // Only the known messaging errors are transient. Opaque pipeline text is
    // the common case here, so an unfamiliar message must not read as
    // "retry forever" — the caller persists it as a load failure.
    const message = 'Model weights could not be downloaded';

    expect(decodeNerStatusFailure('transformers', message)).toEqual({
      status: {
        mode: 'transformers',
        state: 'failed',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
        message,
      },
      transient: false,
    });
  });

  test('decodes a torn-down channel as transient and reports idle', () => {
    const message = 'Could not establish connection. Receiving end does not exist.';

    expect(decodeNerStatusFailure('transformers', message)).toEqual({
      status: {
        mode: 'transformers',
        state: 'idle',
        model: 'bardsai',
        modelLabel: 'BardsAI EU multilingual',
        message,
      },
      transient: true,
    });
  });
});
