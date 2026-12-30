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

import { sendNativeMessage } from '../shared/native-messaging';
import { isEnterpriseBuild } from '../shared/build-flags';
const KEY_ID_PATTERN = /^[0-9a-f]{32}$/;

export const SIGNED_POLICY_SYNC_ALARM = 'signed-policy-sync';

interface NativePolicyResponse {
  success?: boolean;
  error?: string;
  policy?: unknown;
  policyVersion?: unknown;
  policyIssuedAt?: unknown;
  policyExpiresAt?: unknown;
  policyRollbackCounter?: unknown;
  policyKeyId?: unknown;
  policySignatureValid?: unknown;
  policySignatureRequired?: unknown;
  // Legacy/alternate field names accepted from older host replies.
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

  const result = await sendNativeMessage({
    type: 'GET_POLICY',
    lastRollbackCounter: lastCounter ?? 0,
  });
  if (result.kind !== 'ok') {
    return {
      status: 'unavailable',
      error: result.kind === 'error' ? result.error : 'native messaging is unavailable',
    };
  }
  const response = result.response as NativePolicyResponse;

  if (!response || response.success !== true) {
    const message = response?.error ?? 'native host rejected the policy request';
    if (/no policy bundle available/i.test(message)) {
      // The administrator removed the bundle. Stop enforcing the stored one.
      await chrome.storage.local.remove(SIGNED_POLICY_STORAGE_KEY);
      return { status: 'none' };
    }
    return { status: 'rejected', error: message };
  }

  const issuedAt = response.policyIssuedAt ?? response.issuedAt;
  const expiresAt = response.policyExpiresAt ?? response.expiresAt;
  const rollbackCounter = response.policyRollbackCounter ?? response.rollbackCounter;
  const keyId = response.policyKeyId ?? response.keyId;
  const signatureValid = response.policySignatureValid ?? response.signatureValid;
  const signatureRequired = response.policySignatureRequired ?? response.signatureRequired;
  const enterprise = isEnterpriseBuild();

  if (enterprise) {
    if (signatureRequired !== true || signatureValid !== true) {
      return { status: 'rejected', error: 'policy signature is required but not valid' };
    }
  } else if (signatureRequired === true && signatureValid !== true) {
    return { status: 'rejected', error: 'policy signature is required but not valid' };
  }
  if (
    !isInteger(response.policyVersion)
    || !isInteger(issuedAt)
    || !isInteger(expiresAt)
    || !isInteger(rollbackCounter)
  ) {
    return { status: 'rejected', error: 'policy metadata is incomplete' };
  }

  let bundle;
  try {
    bundle = parsePolicyBundle({
      schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
      policyVersion: response.policyVersion,
      issuedAt,
      expiresAt,
      rollbackCounter,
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
    keyId: typeof keyId === 'string' && KEY_ID_PATTERN.test(keyId)
      ? keyId
      : null,
    verifiedAt: Date.now(),
    signatureRequired: enterprise || signatureRequired === true,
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
