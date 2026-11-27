import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { createVaultModel } from '../../src/popup/models/vault-model';

jest.mock('../../src/shared/storage', () => ({
  clearEntityMaps: jest.fn(async () => undefined),
}));

const { clearEntityMaps } = jest.requireMock('../../src/shared/storage');

function setup() {
  const saveAndBroadcast = jest.fn(async () => undefined);
  const refreshStats = jest.fn(async () => undefined);
  (globalThis as any).chrome = {
    runtime: { getURL: jest.fn((path: string) => `chrome-extension://test/${path}`) },
    tabs: { create: jest.fn() },
  };
  const kit = createVaultModel({ saveAndBroadcast, refreshStats });
  return { kit, saveAndBroadcast, refreshStats };
}

describe('popup vault model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('applies vault settings and exposes lock/count state', () => {
    const { kit } = setup();

    kit.applySettings({ ...DEFAULT_SETTINGS, identityVaultEnabled: false });
    kit.setMappingCount(4);
    kit.setVaultLocked(true);

    expect(get(kit.model.memoryEnabled)).toBe(false);
    expect(get(kit.model.mappingCount)).toBe(4);
    expect(get(kit.model.vaultLocked)).toBe(true);
  });

  test('writes memory and replacement settings through saveAndBroadcast', async () => {
    const { kit, saveAndBroadcast } = setup();

    await kit.model.setMemoryEnabled(false);
    await kit.model.setReplacementMode('synthetic');

    expect(saveAndBroadcast).toHaveBeenCalledWith({ identityVaultEnabled: false });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ defaultReplacementMode: 'synthetic' });
  });

  test('clears mappings and opens the vault options section', async () => {
    const { kit, refreshStats } = setup();

    await kit.model.clearMappings();
    expect(clearEntityMaps).toHaveBeenCalled();
    expect(refreshStats).toHaveBeenCalled();

    kit.model.openVaultOptions();
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'chrome-extension://test/options/options.html#vault-section',
    });
  });
});
