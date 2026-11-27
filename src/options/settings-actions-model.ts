import type { CancelDetectionBehavior, GroupName, Settings } from '../shared/message-types';

export type SettingsActionsModel = {
  setSensitivityMode: (mode: Settings['sensitivityMode']) => Promise<void>;
  setGlobalThreshold: (value: number) => Promise<void>;
  setGroupThreshold: (group: GroupName, value: number) => Promise<void>;
  setCancelDetectionBehavior: (value: CancelDetectionBehavior) => Promise<void>;
  setSkipCodeBlocks: (value: boolean) => Promise<void>;
  setDebug: (value: boolean) => Promise<void>;
};

export function createSettingsActionsModel(deps: {
  getSettings: () => Settings | null;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): SettingsActionsModel {
  return {
    setSensitivityMode: (mode) => deps.saveAndBroadcast({ sensitivityMode: mode }),
    setGlobalThreshold: (value) => deps.saveAndBroadcast({ minConfidence: value }),
    setGroupThreshold: async (group, value) => {
      const base = deps.getSettings()?.groupThresholds ?? {};
      await deps.saveAndBroadcast({ groupThresholds: { ...base, [group]: value } });
    },
    setCancelDetectionBehavior: (value) => deps.saveAndBroadcast({ cancelDetectionBehavior: value }),
    setSkipCodeBlocks: (value) => deps.saveAndBroadcast({ skipCodeBlocks: value }),
    setDebug: (value) => deps.saveAndBroadcast({ debug: value }),
  };
}
