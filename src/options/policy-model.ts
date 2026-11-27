import { writable, type Writable } from 'svelte/store';
import type { Settings } from '../shared/message-types';
import { loadSettingsWithManaged } from '../shared/storage';
import {
  EMPTY_MANAGED_POLICY_STATE,
  type ManagedPolicyState,
} from '../shared/managed-policy';

export type PolicyModel = {
  managed: Writable<ManagedPolicyState>;
  /** Re-read effective settings and the managed-policy state in one pass. */
  refresh: () => Promise<Settings>;
};

export function createPolicyModel(deps: {
  applySettings: (settings: Settings) => void;
}): PolicyModel {
  const managed = writable<ManagedPolicyState>(EMPTY_MANAGED_POLICY_STATE);

  async function refresh(): Promise<Settings> {
    const { settings, managed: policy } = await loadSettingsWithManaged();
    deps.applySettings(settings);
    managed.set(policy);
    return settings;
  }

  return { managed, refresh };
}
