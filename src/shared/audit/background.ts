import { loadSettings } from '../storage';
import { appendAuditEvent, type AuditConfig } from './audit-log';
import type { AuditEvent, AuditEventInput } from './types';

/** Read the effective audit configuration, including managed policy. */
export async function configuredAuditConfig(): Promise<AuditConfig> {
  const settings = await loadSettings();
  return {
    enabled: settings.auditEnabled,
    retentionDays: settings.auditRetentionDays,
    maxEntries: settings.auditMaxEntries,
  };
}

/**
 * Append from the background or another trusted context that already runs
 * outside the message channel. The caller should await this when the event
 * matters for durability.
 */
export async function appendConfiguredAuditEvent(
  input: AuditEventInput,
): Promise<AuditEvent | null> {
  return appendAuditEvent(input, await configuredAuditConfig());
}
