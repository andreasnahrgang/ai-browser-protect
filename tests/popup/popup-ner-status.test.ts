import { get } from 'svelte/store';
import type {
  DetectionOptions,
  NerStatus,
  SystemCompatibilityStatus,
} from '../../src/shared/protocol/message-types';
import type { Settings } from '../../src/shared/protocol/settings-types';

import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { NER_MODELS } from '../../src/shared/protocol/ner-catalog';
import {
  NerStatusSlice,
  NER_STATE_PRESENTATION,
  statusPill,
} from '../../src/popup/popup-ner-status';

const sendMessage = jest.fn<Promise<unknown>, [unknown]>();

beforeEach(() => {
  sendMessage.mockReset();
  (
    globalThis as unknown as { chrome: { runtime: { sendMessage: typeof sendMessage } } }
  ).chrome.runtime.sendMessage = sendMessage;
  jest.spyOn(console, 'debug').mockImplementation(() => undefined);
});

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function systemStatus(
  overrides: Partial<SystemCompatibilityStatus> = {},
): SystemCompatibilityStatus {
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

function nerStatus(overrides: Partial<NerStatus> = {}): NerStatus {
  return { mode: 'transformers', state: 'idle', ...overrides };
}

function nerReply(payload: NerStatus): { type: 'NER_STATUS'; payload: NerStatus } {
  return { type: 'NER_STATUS', payload };
}

function sliceFor(current: Settings | null = settings()): NerStatusSlice {
  return new NerStatusSlice(() => current);
}

describe('NerStatusSlice', () => {
  test('starts in the loading state with no raw status or model label', () => {
    const slice = sliceFor();

    expect(get(slice.status)).toEqual(statusPill('Loading...', 'muted'));
    expect(get(slice.raw)).toBeNull();
    expect(get(slice.cpuFallback)).toBe(false);
    expect(get(slice.modelLabel)).toBe('');
  });

  test('sends the current settings as detection intent, not resolved thresholds', () => {
    const slice = sliceFor(settings({ nerProvider: 'transformers', nerModel: 'bardsai' }));
    const options: DetectionOptions = slice.config();

    // The background owns the thresholds; the popup only states what it wants.
    expect(options).toEqual({
      ner_provider: 'transformers',
      ner_model: 'bardsai',
      ner_webgpu_dtype: DEFAULT_SETTINGS.nerWebGpuDtype,
    });
  });

  test('falls back to the default settings when none are loaded yet', () => {
    const slice = sliceFor(null);

    expect(slice.config().ner_provider).toBe(DEFAULT_SETTINGS.nerProvider);
    expect(slice.config().ner_model).toBe(DEFAULT_SETTINGS.nerModel);
  });
});

describe('NerStatusSlice.apply', () => {
  test('presents a ready model with its short label and message title', () => {
    const slice = sliceFor();

    slice.apply(
      nerStatus({
        state: 'ready',
        model: 'ai4privacy',
        modelLabel: 'AI4Privacy prototype',
        message: 'loaded',
      }),
    );

    expect(get(slice.status)).toEqual(
      statusPill('Ready: AI4Privacy', 'ok', 'AI4Privacy prototype: loaded'),
    );
    expect(get(slice.modelLabel)).toBe('AI4Privacy prototype');
    expect(get(slice.raw)?.state).toBe('ready');
  });

  test.each(NER_MODELS.map((model) => [model.key, model.label] as const))(
    'shortens the catalog label for %s',
    (key, label) => {
      const slice = sliceFor();

      slice.apply(nerStatus({ state: 'ready', model: key, modelLabel: label }));

      const definition = NER_MODELS.find((model) => model.key === key);
      expect(get(slice.status).label).toBe(`Ready: ${definition?.shortLabel}`);
      // The title keeps what the runtime reported; only the pill is compact.
      expect(get(slice.status).title).toBeUndefined();
    },
  );

  test('leaves a model label the catalog cannot resolve intact', () => {
    const slice = sliceFor();

    slice.apply(nerStatus({ state: 'ready', modelLabel: 'Custom Model' }));

    expect(get(slice.status).label).toBe('Ready: Custom Model');
  });

  test('flags the CPU/WASM fallback only for a ready transformers model', () => {
    const slice = sliceFor();

    slice.apply(nerStatus({ state: 'ready', device: 'wasm' }));
    expect(get(slice.cpuFallback)).toBe(true);

    slice.apply(nerStatus({ state: 'ready', device: 'webgpu' }));
    expect(get(slice.cpuFallback)).toBe(false);

    slice.apply(nerStatus({ state: 'failed', device: 'wasm' }));
    expect(get(slice.cpuFallback)).toBe(false);
  });

  test('uses the bare message as the title when there is no model label', () => {
    const slice = sliceFor();

    slice.apply(nerStatus({ state: 'idle', message: 'not loaded yet' }));

    expect(get(slice.status)).toEqual(statusPill('Not loaded', 'muted', 'not loaded yet'));
  });

  test.each([
    ['loading', 'Loading...', 'muted'],
    ['failed', 'Failed', 'danger'],
    ['unavailable', 'Unavailable', 'muted'],
  ] as const)('presents the %s state', (state, label, tone) => {
    const slice = sliceFor();

    slice.apply(nerStatus({ state }));

    expect(get(slice.status)).toEqual(statusPill(label, tone, undefined));
  });

  test('has a presentation row for every runtime state', () => {
    expect(Object.keys(NER_STATE_PRESENTATION).sort()).toEqual([
      'failed',
      'idle',
      'loading',
      'ready',
      'unavailable',
    ]);
  });
});

describe('NerStatusSlice.beginLoad', () => {
  test('shows loading and clears a previous CPU fallback', () => {
    const slice = sliceFor();
    slice.apply(nerStatus({ state: 'ready', device: 'wasm' }));

    slice.beginLoad();

    expect(get(slice.status)).toEqual(statusPill('Loading...', 'muted'));
    expect(get(slice.cpuFallback)).toBe(false);
  });
});

describe('NerStatusSlice.refresh', () => {
  test('applies the status the background recorded', async () => {
    const recorded = nerStatus({
      state: 'ready',
      model: 'ai4privacy',
      modelLabel: 'AI4Privacy prototype',
    });
    sendMessage.mockResolvedValue(nerReply(recorded));
    const slice = sliceFor();

    await slice.refresh();

    expect(sendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
    expect(get(slice.raw)).toEqual(recorded);
    expect(get(slice.status)).toEqual(statusPill('Ready: AI4Privacy', 'ok', undefined));
  });

  test('surfaces a failed reply instead of leaving the pill loading', async () => {
    sendMessage.mockResolvedValue({ ok: false, error: 'background said no' });
    const slice = sliceFor();

    await slice.refresh();

    expect(get(slice.status)).toEqual(statusPill('Unavailable', 'danger', 'background said no'));
  });

  test('surfaces a rejected send as an unavailable pill', async () => {
    sendMessage.mockRejectedValue(new Error('worker gone'));
    const slice = sliceFor();

    await slice.refresh();

    expect(get(slice.status)).toEqual(statusPill('Unavailable', 'danger', 'worker gone'));
  });
});

describe('NerStatusSlice.warmUp', () => {
  test('does nothing when the provider is off', async () => {
    const slice = sliceFor();

    await expect(slice.warmUp({ ...slice.config(), ner_provider: 'off' })).resolves.toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  test('applies the status the background replies with', async () => {
    const warmed = nerStatus({
      state: 'ready',
      model: 'ai4privacy',
      modelLabel: 'AI4Privacy prototype',
    });
    sendMessage.mockResolvedValue(nerReply(warmed));
    const slice = sliceFor();

    await expect(slice.warmUp()).resolves.toBe(true);

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'WARM_UP_LOCAL_AI',
      payload: { config: slice.config() },
    });
    expect(get(slice.raw)).toEqual(warmed);
    expect(get(slice.status).label).toBe('Ready: AI4Privacy');
  });

  test('returns false when the background reports an error', async () => {
    sendMessage.mockResolvedValue({ ok: false, error: 'load failed' });
    const slice = sliceFor();

    await expect(slice.warmUp()).resolves.toBe(false);

    expect(get(slice.raw)).toBeNull();
    expect(get(slice.status).label).toBe('Loading...');
  });

  test('returns false when the send rejects', async () => {
    sendMessage.mockRejectedValue(new Error('no listener'));
    const slice = sliceFor();

    await expect(slice.warmUp()).resolves.toBe(false);

    expect(get(slice.status).label).toBe('Loading...');
  });
});

describe('NerStatusSlice.load', () => {
  test('marks Local AI off without asking the background', async () => {
    const slice = sliceFor(settings({ nerProvider: 'off' }));
    slice.apply(nerStatus({ state: 'ready', device: 'wasm' }));

    await slice.load(settings({ nerProvider: 'off' }), systemStatus());

    expect(sendMessage).not.toHaveBeenCalled();
    expect(get(slice.raw)).toBeNull();
    expect(get(slice.cpuFallback)).toBe(false);
    expect(get(slice.status)).toEqual(
      statusPill('Off', 'muted', 'Local AI detection is off. Pattern detection remains active.'),
    );
  });

  test('warms the model when the system tier allows it', async () => {
    const warmed = nerStatus({ state: 'ready' });
    sendMessage.mockResolvedValue(nerReply(warmed));
    const slice = sliceFor();

    await slice.load(settings(), systemStatus());

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'WARM_UP_LOCAL_AI' }));
    expect(get(slice.raw)).toEqual(warmed);
  });

  test('reads the recorded status instead of warming when the tier is not ok', async () => {
    const recorded = nerStatus({ state: 'idle', message: 'too little memory' });
    sendMessage.mockResolvedValue(nerReply(recorded));
    const slice = sliceFor();

    await slice.load(settings(), systemStatus({ tier: 'warning', browserMemoryGb: 4 }));

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
    expect(get(slice.raw)).toEqual(recorded);
  });

  test('falls back to the recorded status when the warm-up fails', async () => {
    const recorded = nerStatus({ state: 'failed', message: 'load failed' });
    sendMessage
      .mockResolvedValueOnce({ ok: false, error: 'warm-up failed' })
      .mockResolvedValueOnce(nerReply(recorded));
    const slice = sliceFor();

    await slice.load(settings(), systemStatus());

    expect(sendMessage.mock.calls.map(([message]) => (message as { type: string }).type)).toEqual([
      'WARM_UP_LOCAL_AI',
      'GET_CACHED_NER_STATUS',
    ]);
    expect(get(slice.raw)).toEqual(recorded);
  });

  test('does not warm again when the last run already fell back to WASM', async () => {
    const recorded = nerStatus({ state: 'ready', device: 'wasm' });
    sendMessage.mockResolvedValue(nerReply(recorded));
    const slice = sliceFor();
    slice.apply(recorded);

    await slice.load(settings(), systemStatus());

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
  });

  test('reads the recorded status when no settings have loaded yet', async () => {
    sendMessage.mockResolvedValue(nerReply(nerStatus({ state: 'idle' })));
    const slice = sliceFor(null);

    await slice.load(null, systemStatus());

    expect(sendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
  });
});

describe('NerStatusSlice.markLocalAiOff', () => {
  test('clears every derived value and explains that patterns still run', () => {
    const slice = sliceFor();
    slice.apply(nerStatus({ state: 'ready', modelLabel: 'AI4Privacy Mini', device: 'wasm' }));

    slice.markLocalAiOff();

    expect(get(slice.raw)).toBeNull();
    expect(get(slice.cpuFallback)).toBe(false);
    expect(get(slice.status)).toEqual(
      statusPill('Off', 'muted', 'Local AI detection is off. Pattern detection remains active.'),
    );
  });
});

describe('NerStatusSlice.describe', () => {
  test('prefixes the compact state with the model label and appends the message', () => {
    const slice = sliceFor();

    expect(
      slice.describe(nerStatus({ state: 'failed', modelLabel: 'AI4Privacy Mini', message: 'oom' })),
    ).toBe('AI4Privacy Mini: NER failed: oom');
  });

  test('omits the model label and message when they are absent', () => {
    const slice = sliceFor();

    expect(slice.describe(nerStatus({ state: 'idle' }))).toBe('NER not loaded');
  });

  test('keeps the model label without a message', () => {
    const slice = sliceFor();

    expect(slice.describe(nerStatus({ state: 'ready', modelLabel: 'BardsAI Small' }))).toBe(
      'BardsAI Small: NER ready',
    );
  });
});

describe('NerStatusSlice.read', () => {
  test('returns the cached status without changing the pill', async () => {
    const recorded = nerStatus({ state: 'ready' });
    sendMessage.mockResolvedValue(nerReply(recorded));
    const slice = sliceFor();

    await expect(slice.read()).resolves.toEqual({ ok: true, value: recorded });
    expect(get(slice.status).label).toBe('Loading...');
  });

  test('returns the failure envelope for a rejected read', async () => {
    sendMessage.mockRejectedValue(new Error('disconnected'));
    const slice = sliceFor();

    await expect(slice.read()).resolves.toEqual({ ok: false, error: 'disconnected' });
  });
});
