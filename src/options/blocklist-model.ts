import { writable, type Writable } from 'svelte/store';
import type { BlocklistEntry, EntityType, Settings } from '../shared/message-types';
import { findConflictingPattern } from '../shared/list-conflicts';
import type { ListError } from './list-error';

export type BlocklistModel = {
  blocklistError: Writable<ListError>;
  addBlocklistEntry: (pattern: string, scope: EntityType) => Promise<boolean>;
  removeBlocklistEntry: (index: number) => Promise<void>;
  updateBlocklistCategory: (index: number, scope: EntityType) => Promise<void>;
  clearBlocklistError: () => void;
};

export function createBlocklistModel(deps: {
  getSettings: () => Settings | null;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): BlocklistModel {
  const blocklistError = writable<ListError>(null);

  return {
    blocklistError,
    addBlocklistEntry: async (raw, scope) => {
      const pattern = raw.trim();
      const currentSettings = deps.getSettings();
      if (!pattern || !currentSettings) return false;
      const conflict = findConflictingPattern(pattern, currentSettings.allowlist);
      if (conflict) {
        blocklistError.set(`"${conflict}" is already on the allowlist. Remove it there before adding it to the blocklist.`);
        return false;
      }
      const entry: BlocklistEntry = { pattern, scope, addedAt: Date.now(), source: 'manual' };
      await deps.saveAndBroadcast({ blocklist: [...currentSettings.blocklist, entry] });
      blocklistError.set(null);
      return true;
    },
    removeBlocklistEntry: async (index) => {
      const currentSettings = deps.getSettings();
      if (!currentSettings) return;
      const next = currentSettings.blocklist.filter((_, i) => i !== index);
      await deps.saveAndBroadcast({ blocklist: next });
    },
    updateBlocklistCategory: async (index, scope) => {
      const currentSettings = deps.getSettings();
      if (!currentSettings) return;
      const next = currentSettings.blocklist.map((entry, i) =>
        i === index ? { ...entry, scope } : entry,
      );
      await deps.saveAndBroadcast({ blocklist: next });
    },
    clearBlocklistError: () => blocklistError.set(null),
  };
}
