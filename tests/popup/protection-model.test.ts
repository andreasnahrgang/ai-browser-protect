import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { NerStatus, Settings } from '../../src/shared/message-types';

function setupChrome(sendMessage: jest.Mock = jest.fn(async () => ({}))): void {
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async () => ({})),
        set: jest.fn(async () => undefined),
        remove: jest.fn(async () => undefined),
      },
      onChanged: { addListener: jest.fn() },
    },
    runtime: {
      sendMessage,
      getManifest: jest.fn(() => ({ version: '1.2.3' })),
      getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      onMessage: { addListener: jest.fn() },
    },
    tabs: { query: jest.fn(async () => []), sendMessage: jest.fn() },
  };
}

async function createKit(sendMessage?: jest.Mock) {
  setupChrome(sendMessage);
  const settings: Settings = { ...DEFAULT_SETTINGS };
  const { createProtectionModel } = await import('../../src/popup/models/protection-model');
  return createProtectionModel({
    getSettings: () => settings,
    getNerModel: () => settings.nerModel,
    saveAndBroadcast: jest.fn(async () => undefined),
    refreshStats: jest.fn(async () => undefined),
    onSettingsLoaded: jest.fn(),
  });
}

describe('protection model — NER status', () => {
  test('initializes the status pills and manifest version', async () => {
    const kit = await createKit();

    expect(get(kit.model.version)).toBe('1.2.3');
    expect(get(kit.model.wasmStatus)).toEqual({ label: 'Loading...', tone: 'muted', title: undefined });
    expect(get(kit.model.nerStatus)).toEqual({ label: 'Loading...', tone: 'muted', title: undefined });
    expect(get(kit.model.cpuFallback)).toBe(false);
    expect(get(kit.model.modelLabel)).toBe('');
  });

  test('renders a ready GPU model with the shortened label and full title', async () => {
    const kit = await createKit();

    kit.renderNerStatus({
      mode: 'transformers',
      state: 'ready',
      model: 'bardsai',
      modelLabel: 'BardsAI EU multilingual',
      message: 'loaded in 1200ms',
      device: 'webgpu',
    } as NerStatus);

    expect(get(kit.model.nerStatus)).toEqual({
      label: 'Ready: BardsAI',
      tone: 'ok',
      title: 'BardsAI EU multilingual: loaded in 1200ms',
    });
    expect(get(kit.model.modelLabel)).toBe('BardsAI EU multilingual');
    expect(get(kit.model.cpuFallback)).toBe(false);
  });

  test('marks a ready WASM fallback', async () => {
    const kit = await createKit();

    kit.renderNerStatus({ mode: 'transformers', state: 'ready', device: 'wasm' } as NerStatus);

    expect(get(kit.model.cpuFallback)).toBe(true);
    expect(get(kit.model.nerStatus).label).toBe('Ready');
  });

  test.each([
    ['idle', 'Not loaded', 'muted'],
    ['loading', 'Loading...', 'muted'],
    ['failed', 'Failed', 'danger'],
    ['unavailable', 'Unavailable', 'muted'],
  ] as const)('renders %s as %s', async (state, label, tone) => {
    const kit = await createKit();

    kit.renderNerStatus({ mode: 'transformers', state } as NerStatus);

    expect(get(kit.model.nerStatus)).toEqual({ label, tone, title: undefined });
  });

  test('fetchNerStatus returns the payload and tolerates a failed request', async () => {
    const sendMessage = jest.fn(async () => ({
      type: 'NER_STATUS',
      payload: { mode: 'transformers', state: 'idle' },
    }));
    const kit = await createKit(sendMessage);

    await expect(kit.fetchNerStatus()).resolves.toEqual({ mode: 'transformers', state: 'idle' });

    sendMessage.mockRejectedValueOnce(new Error('no receiver'));
    await expect(kit.fetchNerStatus()).resolves.toBeNull();
  });

  test('warmUpNer sends a detection request unless Local AI is off', async () => {
    const sendMessage = jest.fn(async () => ({}));
    const kit = await createKit(sendMessage);

    await kit.warmUpNer({ ner_provider: 'transformers', ner_model: 'bardsai' });
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'DETECT_PII',
      payload: expect.objectContaining({
        text: 'warmup',
        config: expect.objectContaining({ ner_provider: 'transformers' }),
      }),
    });

    sendMessage.mockClear();
    await kit.warmUpNer({ ner_provider: 'off' });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
