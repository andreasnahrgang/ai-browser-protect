import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { createSettingsModel } from '../../src/popup/models/settings-model';

jest.mock('../../src/shared/storage', () => ({
  saveSettings: jest.fn(async () => undefined),
}));
jest.mock('../../src/shared/project-links', () => ({
  PUBLIC_PROJECT_LINKS: {
    newIssue: 'https://example.test/issues',
    security: 'https://example.test/security',
    support: 'https://example.test/support',
    privacy: 'https://example.test/privacy',
    impressum: 'https://example.test/impressum',
  },
  packagedTermsUrl: () => 'chrome-extension://test/legal/terms.html',
}));

const { saveSettings } = jest.requireMock('../../src/shared/storage');

function setup() {
  const settings = { ...DEFAULT_SETTINGS, nerModel: 'bardsai' as const };
  const saveAndBroadcast = jest.fn(async () => undefined);
  const warmUpNer = jest.fn(async () => undefined);
  const refreshNerStatus = jest.fn(async () => undefined);
  const nerStatus = { set: jest.fn() } as any;
  const cpuFallback = { set: jest.fn() } as any;
  (globalThis as any).chrome = {
    runtime: { openOptionsPage: jest.fn() },
    tabs: { create: jest.fn() },
  };
  const kit = createSettingsModel({
    getSettings: () => settings,
    saveAndBroadcast,
    warmUpNer,
    refreshNerStatus,
    nerStatus,
    cpuFallback,
  });
  return { kit, saveAndBroadcast, warmUpNer, refreshNerStatus, nerStatus, cpuFallback };
}

describe('popup settings model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('applies settings to the stores', () => {
    const { kit } = setup();
    kit.applySettings({
      ...DEFAULT_SETTINGS,
      minConfidence: 0.7,
      debug: true,
      clipboardInterceptEnabled: false,
    });

    expect(get(kit.model.minConfidence)).toBe(0.7);
    expect(get(kit.model.debug)).toBe(true);
    expect(get(kit.model.clipboardInterceptEnabled)).toBe(false);
  });

  test('writes settings through saveAndBroadcast', async () => {
    const { kit, saveAndBroadcast } = setup();

    await kit.model.setMinConfidence(0.6);
    await kit.model.setClipboardInterceptEnabled(false);
    expect(saveAndBroadcast).toHaveBeenCalledWith({ minConfidence: 0.6 });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ clipboardInterceptEnabled: false });
  });

  test('persists debug directly and updates the store', async () => {
    const { kit } = setup();
    await kit.model.setDebug(true);

    expect(saveSettings).toHaveBeenCalledWith({ debug: true });
    expect(get(kit.model.debug)).toBe(true);
  });

  test('warming a new model updates status and triggers NER warm-up', async () => {
    const { kit, saveAndBroadcast, warmUpNer, refreshNerStatus, nerStatus, cpuFallback } = setup();
    await kit.model.setNerModelChoice('bardsai#q4f16');

    expect(saveAndBroadcast).toHaveBeenCalledWith(
      expect.objectContaining({ nerModel: expect.any(String) }),
    );
    expect(warmUpNer).toHaveBeenCalled();
    expect(refreshNerStatus).toHaveBeenCalled();
    expect(nerStatus.set).toHaveBeenCalled();
    expect(cpuFallback.set).toHaveBeenCalledWith(false);
  });

  test('opens options and external links', () => {
    const { kit } = setup();
    kit.model.openOptions();
    kit.model.openIssueReport();

    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled();
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://example.test/issues' });
  });
});
