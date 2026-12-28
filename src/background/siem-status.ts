import type { Settings, SiemStatus } from '../shared/message-types';
import { sendNativeMessage } from '../shared/native-messaging';

export interface SiemStatusResult {
  status: SiemStatus | null;
  error?: string;
}

/**
 * Read-only SIEM forwarding status from the native host (ADR 0021 §8).
 * Only `enabled` and `authMode` go on the wire (ADR 0021 §2); the response is
 * whitelisted to the metadata fields the settings page renders, so a stray
 * field can never reach the page.
 */
export async function getSiemStatus(settings: Settings): Promise<SiemStatusResult> {
  const siem = settings.siem;
  const wire: Record<string, unknown> = { enabled: siem?.enabled === true };
  if (siem?.authMode) wire.authMode = siem.authMode;

  const result = await sendNativeMessage({ type: 'GET_SIEM_STATUS', siem: wire });
  if (result.kind !== 'ok') {
    return {
      status: null,
      error: result.kind === 'error' ? result.error : 'native messaging is unavailable',
    };
  }
  const response = result.response;
  if (response.success !== true) {
    return {
      status: null,
      error: typeof response.error === 'string' && response.error.length > 0
        ? response.error
        : 'the host did not return a SIEM status',
    };
  }
  const status = sanitizeSiemStatus(response.siemStatus);
  if (!status) return { status: null, error: 'the host returned an invalid SIEM status' };
  return { status };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Whitelist the host status fields; unknown keys (paths, tokens) are dropped. */
function sanitizeSiemStatus(value: unknown): SiemStatus | null {
  if (!isRecord(value)) return null;
  const authMode = value.authMode === 'bearer' || value.authMode === 'mtls' ? value.authMode : null;
  if (typeof value.enabled !== 'boolean' || authMode === null) return null;

  const status: SiemStatus = {
    enabled: value.enabled,
    authMode,
    certPresent: value.certPresent === true,
    certDaysLeft: finiteNumber(value.certDaysLeft) ?? 0,
    rotationWarning: value.rotationWarning === true,
    spoolEntries: finiteNumber(value.spoolEntries) ?? 0,
    spoolDropped: finiteNumber(value.spoolDropped) ?? 0,
  };
  if (typeof value.endpointHost === 'string') status.endpointHost = value.endpointHost;
  if (typeof value.certSubject === 'string') status.certSubject = value.certSubject;
  if (typeof value.certNotAfter === 'string') status.certNotAfter = value.certNotAfter;
  if (typeof value.lastErrorKind === 'string') status.lastErrorKind = value.lastErrorKind;
  if (typeof value.nextRetry === 'string') status.nextRetry = value.nextRetry;
  return status;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
