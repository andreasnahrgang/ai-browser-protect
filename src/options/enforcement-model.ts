import type { Settings } from '../shared/message-types';
import type { EnforcementMode } from '../shared/message-types';

export type EnforcementModel = {
  setEnforcementMode: (value: EnforcementMode) => Promise<void>;
};

export function createEnforcementModel(deps: {
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): EnforcementModel {
  return {
    setEnforcementMode: (value) => deps.saveAndBroadcast({ enforcementMode: value }),
  };
}
