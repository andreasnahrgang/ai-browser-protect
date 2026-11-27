/**
 * Builds and publishes the redacted fleet-status snapshot.
 *
 * The snapshot is stored locally for diagnostics and sent to the native
 * host, which writes it to a per-user file an MDM tool can read. It contains
 * no prompts, responses, URLs, rule patterns, vault data, or free text.
 */

import { COMPANY_SECRET_STORAGE_KEYS } from '../shared/company-secrets';
import {
  FLEET_STATUS_KEY,
  FLEET_STATUS_SCHEMA_VERSION,
  buildFleetStatus,
  hashPolicy,
  type FleetStatusSnapshot,
} from '../shared/fleet-status';
import { loadSettingsWithManaged } from '../shared/storage';
import { COMPANY_SECRETS_SYNC_LOG_KEY } from './company-secrets-sync';

const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';
const KEY_ID_PATTERN = /^[0-9a-f]{32}$/;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/;

interface NativeHealthResponse {
  success?: boolean;
  hostVersion?: unknown;
  rulesCount?: unknown;
  rulesSkipped?: unknown;
  schemaVersion?: unknown;
  rulesKeyId?: unknown;
  signatureValid?: unknown;
  signatureRequired?: unknown;
}

interface CachedCompanySecrets {
  rules?: unknown[];
  lastSuccessfulSync?: number;
  schemaVersion?: number;
}

interface SyncLogEntry {
  success?: boolean;
  rulesApplied?: number;
  rulesSkipped?: number;
  source?: 'intune' | 'cache';
  timestamp?: number;
}

function safeVersion(value: unknown): string | null {
  return typeof value === 'string' && VERSION_PATTERN.test(value) ? value : null;
}

function safeCount(value: unknown, max = 5000): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
    ? value
    : null;
}

function safeTimestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function safeKeyId(value: unknown): string | null {
  return typeof value === 'string' && KEY_ID_PATTERN.test(value) ? value : null;
}

async function readHealth(): Promise<NativeHealthResponse | null> {
  try {
    const response = (await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
      type: 'HEALTH',
    })) as NativeHealthResponse | undefined;
    if (!response || response.success !== true) return null;
    return response;
  } catch {
    return null;
  }
}

export async function collectFleetStatus(): Promise<FleetStatusSnapshot> {
  const { settings, managed } = await loadSettingsWithManaged();

  const stored = await chrome.storage.local.get([
    COMPANY_SECRET_STORAGE_KEYS.CACHE,
    COMPANY_SECRETS_SYNC_LOG_KEY,
  ]);
  const cache = stored[COMPANY_SECRET_STORAGE_KEYS.CACHE] as CachedCompanySecrets | undefined;
  const log = stored[COMPANY_SECRETS_SYNC_LOG_KEY] as SyncLogEntry[] | undefined;
  const latestSync = Array.isArray(log) && log.length > 0 ? log[0] : null;

  const health = await readHealth();

  // Hash only policy metadata: no allow/block-list contents, curated URL
  // values, or inline rules. The hash is a change detector, not a secret.
  const policyShape = {
    active: managed.active,
    locked: [...managed.locked].sort(),
    policy: {
      ...managed.policy,
      allowlist: managed.policy.allowlist?.length ?? 0,
      blocklist: managed.policy.blocklist?.length ?? 0,
      curatedUrls: managed.policy.curatedUrls?.length ?? 0,
    },
  };

  return buildFleetStatus({
    schemaVersion: FLEET_STATUS_SCHEMA_VERSION,
    generatedAt: Date.now(),
    extensionVersion: chrome.runtime.getManifest?.().version ?? 'unknown',
    hostVersion: safeVersion(health?.hostVersion),
    policySource: managed.source === 'signed'
      ? 'signed'
      : managed.active ? 'managed' : 'local',
    policyHash: hashPolicy(policyShape),
    policyLockedFields: managed.locked.length,
    policyErrors: managed.errors.length,
    companyRulesEnabled: settings.companySecrets.enabled,
    rulesSchemaVersion:
      safeCount(health?.schemaVersion, 2)
      ?? (cache?.schemaVersion === 1 || cache?.schemaVersion === 2 ? cache.schemaVersion : null),
    rulesCount: safeCount(health?.rulesCount) ?? (Array.isArray(cache?.rules) ? cache.rules.length : 0),
    rulesSkipped: safeCount(health?.rulesSkipped) ?? safeCount(latestSync?.rulesSkipped) ?? 0,
    rulesKeyId: safeKeyId(health?.rulesKeyId),
    signatureValid: health?.signatureValid === true,
    signatureRequired: health?.signatureRequired === true,
    lastRulesSyncAt: safeTimestamp(latestSync?.timestamp) ?? safeTimestamp(cache?.lastSuccessfulSync),
    lastRulesSyncSuccess: typeof latestSync?.success === 'boolean' ? latestSync.success : null,
    lastRulesSyncSource: latestSync?.source === 'intune' || latestSync?.source === 'cache'
      ? latestSync.source
      : 'none',
    lastSuccessfulRulesSyncAt: safeTimestamp(cache?.lastSuccessfulSync),
    protectionEnabled: settings.enabled,
    failClosed: settings.failClosed,
  });
}

/**
 * Publish the snapshot locally and to the native host.
 *
 * A missing native host is not an error: the local snapshot still exists for
 * the options page, and the next publish tries again.
 */
export async function publishFleetStatus(): Promise<FleetStatusSnapshot | null> {
  try {
    const snapshot = await collectFleetStatus();
    await chrome.storage.local.set({ [FLEET_STATUS_KEY]: snapshot });
    try {
      await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
        type: 'REPORT_STATUS',
        status: snapshot,
      });
    } catch {
      // The host is optional. Keep the local snapshot for diagnostics.
    }
    return snapshot;
  } catch (error) {
    console.warn('[PG:fleet] Failed to publish fleet status:', error);
    return null;
  }
}
