import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { Settings } from '../../src/shared/message-types';
import { createSettingsActionsModel } from '../../src/options/settings-actions-model';

function setup() {
  let settings: Settings = { ...DEFAULT_SETTINGS, groupThresholds: { Identity: 0.6 } };
  const saveAndBroadcast = jest.fn(async (partial: Partial<Settings>) => {
    settings = { ...settings, ...partial };
  });
  const model = createSettingsActionsModel({
    getSettings: () => settings,
    saveAndBroadcast,
  });
  return { model, saveAndBroadcast, settings: () => settings };
}

describe('options settings actions model', () => {
  test('writes scalar settings through the shared save path', async () => {
    const h = setup();

    await h.model.setSensitivityMode('individual');
    await h.model.setGlobalThreshold(0.8);
    await h.model.setCancelDetectionBehavior('drop');
    await h.model.setSkipCodeBlocks(true);
    await h.model.setDebug(true);

    expect(h.saveAndBroadcast).toHaveBeenCalledWith({ sensitivityMode: 'individual' });
    expect(h.saveAndBroadcast).toHaveBeenCalledWith({ minConfidence: 0.8 });
    expect(h.saveAndBroadcast).toHaveBeenCalledWith({ cancelDetectionBehavior: 'drop' });
    expect(h.saveAndBroadcast).toHaveBeenCalledWith({ skipCodeBlocks: true });
    expect(h.saveAndBroadcast).toHaveBeenCalledWith({ debug: true });
  });

  test('merges a group threshold into the existing map', async () => {
    const h = setup();

    await h.model.setGroupThreshold('Contact', 0.9);

    expect(h.saveAndBroadcast).toHaveBeenCalledWith({
      groupThresholds: { Identity: 0.6, Contact: 0.9 },
    });
  });
});
