import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { Settings } from '../../src/shared/message-types';
import { createNavigationModel } from '../../src/popup/models/navigation-model';
import { status } from '../../src/popup/models/status-pill';
import { createCategoriesModel } from '../../src/popup/models/categories-model';

describe('popup navigation and status', () => {
  test('navigation switches tabs', () => {
    const navigation = createNavigationModel();
    expect(get(navigation.activeTab)).toBe('protect');
    navigation.setActiveTab('settings');
    expect(get(navigation.activeTab)).toBe('settings');
  });

  test('status pill keeps label, tone and title', () => {
    expect(status('Ready', 'ok', 'Model loaded')).toEqual({
      label: 'Ready',
      tone: 'ok',
      title: 'Model loaded',
    });
  });
});

describe('popup categories model', () => {
  function setup() {
    let settings: Settings = { ...DEFAULT_SETTINGS };
    const saveAndBroadcast = jest.fn(async (partial: Partial<Settings>) => {
      settings = { ...settings, ...partial };
    });
    const kit = createCategoriesModel({
      getSettings: () => settings,
      saveAndBroadcast,
    });
    return { kit, saveAndBroadcast, settings: () => settings };
  }

  test('applies settings into category and sensitivity stores', () => {
    const { kit } = setup();
    kit.applySettings({
      ...DEFAULT_SETTINGS,
      sensitivityMode: 'individual',
      groupsEnabled: { ...DEFAULT_SETTINGS.groupsEnabled, Identity: false },
    });

    expect(get(kit.model.sensitivityMode)).toBe('individual');
    expect(get(kit.model.categories).find((c) => c.id === 'Identity')?.enabled).toBe(false);
  });

  test('toggles a category and restores defaults through saveAndBroadcast', async () => {
    const { kit, saveAndBroadcast } = setup();
    kit.applySettings({ ...DEFAULT_SETTINGS });

    kit.model.toggleCategory('Identity');
    await Promise.resolve();
    expect(saveAndBroadcast).toHaveBeenCalledWith({
      groupsEnabled: expect.objectContaining({ Identity: false }),
    });

    await kit.model.restoreDefaults();
    expect(saveAndBroadcast).toHaveBeenCalledWith({
      groupsEnabled: expect.objectContaining({ Identity: true }),
    });
  });
});
