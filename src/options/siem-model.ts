import { writable, type Writable } from 'svelte/store';
import type { SiemStatus } from '../shared/message-types';

export type SiemModel = {
  siemStatus: Writable<SiemStatus | null>;
  siemError: Writable<string | null>;
  refreshSiemStatus: () => Promise<void>;
};

export function createSiemModel(): SiemModel {
  const siemStatus = writable<SiemStatus | null>(null);
  const siemError = writable<string | null>(null);

  async function refreshSiemStatus(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SIEM_STATUS' });
      if (response?.type !== 'SIEM_STATUS') {
        siemStatus.set(null);
        siemError.set('SIEM status is unavailable.');
        return;
      }
      siemStatus.set(response.payload?.status ?? null);
      siemError.set(response.payload?.error ?? null);
    } catch (error) {
      siemStatus.set(null);
      siemError.set(error instanceof Error ? error.message : String(error));
    }
  }

  return { siemStatus, siemError, refreshSiemStatus };
}
