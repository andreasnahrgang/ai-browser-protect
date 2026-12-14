import type { Settings } from '../shared/message-types';
import type { EnforcementMode, TypingReviewMode } from '../shared/message-types';

export type EnforcementModel = {
  setEnforcementMode: (value: EnforcementMode) => Promise<void>;
  setTypingReview: (value: TypingReviewMode) => Promise<void>;
};

export function createEnforcementModel(deps: {
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): EnforcementModel {
  return {
    setEnforcementMode: (value) => deps.saveAndBroadcast({ enforcementMode: value }),
    setTypingReview: (value) => deps.saveAndBroadcast({ typingReview: value }),
  };
}
