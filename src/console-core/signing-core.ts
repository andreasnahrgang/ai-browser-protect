/**
 * Signing core: pure signed policy-bundle envelope shared by the admin CLI,
 * the console API, and the console signer (ADR 0022, step 3.1).
 *
 * No Node, filesystem, CLI, or chrome APIs: the envelope is validated as data.
 * The bundle is a managed-policy object plus version, expiry, and rollback
 * metadata. A detached Ed25519 signature over the exact bundle bytes is
 * verified before the policy is applied; the private key never enters this
 * module. Errors name the field and never echo policy or secret values.
 */

import type { Settings } from '../shared/message-types';
import { validateManagedPolicy, type ManagedPolicyState } from '../shared/managed-policy';

export const SIGNED_POLICY_STORAGE_KEY = 'pg_signed_policy';
export const POLICY_BUNDLE_SCHEMA_VERSION = 1;
export const POLICY_BUNDLE_MAX_BYTES = 256 * 1024;

export interface PolicyBundle {
  schemaVersion: number;
  policyVersion: number;
  issuedAt: number;
  expiresAt: number;
  rollbackCounter: number;
  policy: Record<string, unknown>;
}

export interface StoredSignedPolicy extends PolicyBundle {
  keyId: string | null;
  verifiedAt: number;
  signatureRequired: boolean;
}

export interface SignedPolicyState extends ManagedPolicyState {
  source?: 'signed';
  bundle?: StoredSignedPolicy;
}

export class SignedPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SignedPolicyError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value);
}

export function parsePolicyBundle(raw: unknown): PolicyBundle {
  if (!isRecord(raw)) throw new SignedPolicyError('policy bundle must be an object');
  if (raw.schemaVersion !== POLICY_BUNDLE_SCHEMA_VERSION) {
    throw new SignedPolicyError(`unsupported policy bundle schemaVersion ${String(raw.schemaVersion)}`);
  }
  if (!isInteger(raw.policyVersion) || raw.policyVersion < 1) {
    throw new SignedPolicyError('policyVersion must be a positive integer');
  }
  if (!isInteger(raw.issuedAt) || raw.issuedAt <= 0) {
    throw new SignedPolicyError('issuedAt must be a positive epoch timestamp');
  }
  if (!isInteger(raw.expiresAt) || raw.expiresAt <= raw.issuedAt) {
    throw new SignedPolicyError('expiresAt must be after issuedAt');
  }
  if (!isInteger(raw.rollbackCounter) || raw.rollbackCounter < 0) {
    throw new SignedPolicyError('rollbackCounter must be a non-negative integer');
  }
  if (!isRecord(raw.policy)) throw new SignedPolicyError('policy must be an object');
  if (new TextEncoder().encode(JSON.stringify(raw.policy)).length > POLICY_BUNDLE_MAX_BYTES) {
    throw new SignedPolicyError('policy exceeds the size limit');
  }

  return {
    schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
    policyVersion: raw.policyVersion,
    issuedAt: raw.issuedAt,
    expiresAt: raw.expiresAt,
    rollbackCounter: raw.rollbackCounter,
    policy: raw.policy,
  };
}

export function policyBundleErrors(
  bundle: PolicyBundle,
  now: number,
  lastRollbackCounter: number | null,
): string[] {
  const errors: string[] = [];
  if (now > bundle.expiresAt) {
    errors.push('policy bundle is expired');
  }
  if (lastRollbackCounter !== null && bundle.rollbackCounter < lastRollbackCounter) {
    errors.push(
      `policy rollback rejected: bundle counter ${bundle.rollbackCounter} is below ${lastRollbackCounter}`,
    );
  }
  const { errors: policyErrors } = validateManagedPolicy(bundle.policy);
  errors.push(...policyErrors);
  return errors;
}

/**
 * Convert a stored bundle into the managed-policy state the settings loader
 * consumes. An expired or invalid bundle is inactive but stays stored so the
 * options page can show why it is not applied.
 */
export function signedPolicyState(raw: unknown, now = Date.now()): SignedPolicyState {
  if (raw === undefined || raw === null) {
    return { active: false, policy: {}, locked: [], errors: [] };
  }

  let bundle: StoredSignedPolicy;
  try {
    const parsed = parsePolicyBundle(raw);
    if (!isRecord(raw)) throw new SignedPolicyError('policy bundle must be an object');
    bundle = {
      ...parsed,
      keyId: typeof raw.keyId === 'string' && /^[0-9a-f]{32}$/.test(raw.keyId) ? raw.keyId : null,
      verifiedAt: isInteger(raw.verifiedAt) && raw.verifiedAt > 0 ? raw.verifiedAt : 0,
      signatureRequired: raw.signatureRequired === true,
    };
  } catch (error) {
    return {
      active: false,
      policy: {},
      locked: [],
      errors: [error instanceof Error ? error.message : String(error)],
      source: 'signed',
    };
  }

  const errors = policyBundleErrors(bundle, now, null);
  if (errors.length > 0) {
    return { active: false, policy: {}, locked: [], errors, source: 'signed', bundle };
  }

  const { policy } = validateManagedPolicy(bundle.policy);
  const locked = Object.keys(policy) as (keyof Settings)[];
  return {
    active: locked.length > 0,
    policy,
    locked,
    errors: [],
    source: 'signed',
    bundle,
  };
}

/** Prefer an active Chrome managed policy; otherwise use a signed bundle. */
export function selectPolicyState(
  chromeManaged: ManagedPolicyState,
  signed: SignedPolicyState,
): ManagedPolicyState {
  if (chromeManaged.active) return chromeManaged;
  if (signed.active || signed.errors.length > 0) return signed;
  return chromeManaged;
}

export function isPolicyBundleExpired(bundle: Pick<PolicyBundle, 'expiresAt'>, now = Date.now()): boolean {
  return now > bundle.expiresAt;
}
