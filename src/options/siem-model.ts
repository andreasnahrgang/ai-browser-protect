import { writable, type Writable } from 'svelte/store';
import type { SiemConfigValidation, SiemStatus } from '../shared/message-types';

export type SiemModel = {
  siemStatus: Writable<SiemStatus | null>;
  siemError: Writable<string | null>;
  siemValidation: Writable<SiemConfigValidation | null>;
  siemValidationError: Writable<string | null>;
  refreshSiemStatus: () => Promise<void>;
  validateSiemConfig: () => Promise<void>;
};

export function createSiemModel(): SiemModel {
  const siemStatus = writable<SiemStatus | null>(null);
  const siemError = writable<string | null>(null);
  const siemValidation = writable<SiemConfigValidation | null>(null);
  const siemValidationError = writable<string | null>(null);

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

  async function validateSiemConfig(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'VALIDATE_SIEM_CONFIG' });
      if (response?.type !== 'SIEM_VALIDATION') {
        siemValidation.set(null);
        siemValidationError.set('SIEM config validation is unavailable.');
        return;
      }
      siemValidation.set(response.payload?.validation ?? null);
      siemValidationError.set(response.payload?.error ?? null);
    } catch (error) {
      siemValidation.set(null);
      siemValidationError.set(error instanceof Error ? error.message : String(error));
    }
  }

  return {
    siemStatus,
    siemError,
    siemValidation,
    siemValidationError,
    refreshSiemStatus,
    validateSiemConfig,
  };
}
