import type { SiemConfig, SiemConfigValidation, SiemStatus } from '../shared/message-types';

/**
 * Read-only SIEM forwarding status from the native messaging host (ADR 0021
 * §8). The extension can observe forwarding health but can never change it:
 * configuration is policy or installer territory, and the host returns no
 * token, key, certificate body or file path.
 */
const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';

/** Only the opt-in and the auth mode travel over the wire (ADR 0021 §2). */
function wireConfig(siem: SiemConfig | undefined) {
  return { enabled: siem?.enabled ?? false, authMode: siem?.authMode ?? 'bearer' };
}

export interface SiemStatusResult {
  status: SiemStatus | null;
  error?: string;
}

export async function fetchSiemStatus(settings: { siem?: SiemConfig }): Promise<SiemStatusResult> {
  try {
    const response = await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
      type: 'GET_SIEM_STATUS',
      siem: wireConfig(settings.siem),
    });
    if (response?.success && response.siemStatus) {
      return { status: response.siemStatus as SiemStatus };
    }
    return { status: null, error: response?.error || 'the host did not report a SIEM status' };
  } catch (error) {
    return { status: null, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function validateSiemConfig(settings: { siem?: SiemConfig }): Promise<SiemConfigValidation | null> {
  try {
    const response = await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
      type: 'VALIDATE_SIEM_CONFIG',
      siem: wireConfig(settings.siem),
    });
    return (response?.siemValidation as SiemConfigValidation | undefined) ?? null;
  } catch {
    return null;
  }
}
