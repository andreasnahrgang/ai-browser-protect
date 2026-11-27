/**
 * Fetch a signed policy bundle from the native host and store the last
 * verified bundle. The host verifies the signature, key ID, expiry, and
 * rollback counter; the extension re-checks expiry and counter and validates
 * the policy before it is applied.
 */

import {
  POLICY_BUNDLE_SCHEMA_VERSION,
  SIGNED_POLICY_STORAGE_KEY,
  parsePolicyBundle,
  policyBundleErrors,
  type StoredSignedPolicy,
} from '../shared/signed-policy';

const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';
const KEY_ID_PATTERN = /^[0-9a-f]{32}$/;

export const SIGNED_POLICY_SYNC_ALARM = 'signed-policy-sync';

interface NativePolicyResponse {
  success?: boolean;
  error?: string;
  policy?: unknown;
  policyVersion?: unknown;
  issuedAt?: unknown;
  expiresAt?: unknown;
  rollbackCounter?: unknown;
  keyId?: unknown;
  signatureValid?: unknown;
  signatureRequired?: unknown;
}

export type SignedPolicySyncStatus =
  | 'applied'
  | 'unchanged'
  | 'none'
  | 'rejected'
  | 'unavailable';

export interface SignedPolicySyncResult {
  status: SignedPolicySyncStatus;
  error?: string;
  bundle?: StoredSignedPolicy;
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value);
}

async function readStored(): Promise<StoredSignedPolicy | null> {
  const stored = await chrome.storage.local.get(SIGNED_POLICY_STORAGE_KEY);
  const value = stored[SIGNED_POLICY_STORAGE_KEY];
  if (!value || typeof value !== 'object') return null;
  const counter = (value as { rollbackCounter?: unknown }).rollbackCounter;
  if (!isInteger(counter)) return null;
  return value as StoredSignedPolicy;
}

export async function syncSignedPolicy(): Promise<SignedPolicySyncResult> {
  const stored = await readStored();
  const lastCounter = stored?.rollbackCounter ?? null;

  let response: NativePolicyResponse | undefined;
  try {
    response = (await chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, {
      type: 'GET_POLICY',
      lastRollbackCounter: lastCounter ?? 0,
    })) as NativePolicyResponse | undefined;
  } catch (error) {
    return {
      status: 'unavailable',
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (!response || response.success !== true) {
    const message = response?.error ?? 'native host rejected the policy request';
    if (/no policy bundle available/i.test(message)) {
      // The administrator removed the bundle. Stop enforcing the stored one.
      await chrome.storage.local.remove(SIGNED_POLICY_STORAGE_KEY);
      return { status: 'none' };
    }
    return { status: 'rejected', error: message };
  }

  if (response.signatureRequired === true && response.signatureValid !== true) {
    return { status: 'rejected', error: 'policy signature is required but not valid' };
  }
  if (
    !isInteger(response.policyVersion)
    || !isInteger(response.issuedAt)
    || !isInteger(response.expiresAt)
    || !isInteger(response.rollbackCounter)
  ) {
    return { status: 'rejected', error: 'policy metadata is incomplete' };
  }

  let bundle;
  try {
    bundle = parsePolicyBundle({
      schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
      policyVersion: response.policyVersion,
      issuedAt: response.issuedAt,
      expiresAt: response.expiresAt,
      rollbackCounter: response.rollbackCounter,
      policy: response.policy,
    });
  } catch (error) {
    return {
      status: 'rejected',
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const errors = policyBundleErrors(bundle, Date.now(), lastCounter);
  if (errors.length > 0) {
    return { status: 'rejected', error: errors[0] };
  }

  const verified: StoredSignedPolicy = {
    ...bundle,
    keyId: typeof response.keyId === 'string' && KEY_ID_PATTERN.test(response.keyId)
      ? response.keyId
      : null,
    verifiedAt: Date.now(),
    signatureRequired: response.signatureRequired === true,
  };

  if (
    stored
    && stored.policyVersion === verified.policyVersion
    && stored.rollbackCounter === verified.rollbackCounter
    && stored.expiresAt === verified.expiresAt
    && JSON.stringify(stored.policy) === JSON.stringify(verified.policy)
    && stored.keyId === verified.keyId
  ) {
    return { status: 'unchanged', bundle: stored };
  }

  await chrome.storage.local.set({ [SIGNED_POLICY_STORAGE_KEY]: verified });
  return { status: 'applied', bundle: verified };
}
