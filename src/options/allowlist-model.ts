import { writable, type Writable } from 'svelte/store';
import type { AllowlistEntry, Settings } from '../shared/message-types';
import { findConflictingPattern } from '../shared/list-conflicts';
import type { ListError } from './list-error';

export type AllowlistModel = {
  allowlistError: Writable<ListError>;
  addAllowlistEntry: (pattern: string) => Promise<boolean>;
  removeAllowlistEntry: (index: number) => Promise<void>;
  clearAllowlistError: () => void;
};

export function createAllowlistModel(deps: {
  getSettings: () => Settings | null;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): AllowlistModel {
  const allowlistError = writable<ListError>(null);

  return {
    allowlistError,
    addAllowlistEntry: async (raw) => {
      const pattern = raw.trim();
      const currentSettings = deps.getSettings();
      if (!pattern || !currentSettings) return false;
      const conflict = findConflictingPattern(pattern, currentSettings.blocklist);
      if (conflict) {
        allowlistError.set(`"${conflict}" is already on the blocklist. Remove it there before adding it to the allowlist.`);
        return false;
      }
      const entry: AllowlistEntry = { pattern, scope: 'any', addedAt: Date.now(), source: 'manual' };
      await deps.saveAndBroadcast({ allowlist: [...currentSettings.allowlist, entry] });
      allowlistError.set(null);
      return true;
    },
    removeAllowlistEntry: async (index) => {
      const currentSettings = deps.getSettings();
      if (!currentSettings) return;
      const next = currentSettings.allowlist.filter((_, i) => i !== index);
      await deps.saveAndBroadcast({ allowlist: next });
    },
    clearAllowlistError: () => allowlistError.set(null),
  };
}
