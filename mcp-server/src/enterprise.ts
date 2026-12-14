/**
 * Enterprise gate for company-rule bundles in the MCP server.
 *
 * A bundle is accepted only when its detached Ed25519 signature verifies
 * against a key from the host-local trust root (ADR 0010). The pack cannot
 * declare its own trust: its keyId only selects a key that must already exist
 * in the trust root, and the file name of that key must equal the key's
 * fingerprint. Every rejection carries a stable error class, never pack,
 * pattern, or key material.
 */
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { KeyObject } from 'node:crypto';

import { validateCompanyRuleBundle } from '../../src/shared/company-rule-bundle';
import type {
  CompanySecretEntityType,
  CompanySecretRule,
  CompanySecretSeverity,
  WasmCompanyRule,
} from '../../src/shared/company-secrets';

export const MAX_PACK_BYTES = 4 << 20;
export const MAX_PACK_RULES = 1000;
export const MAX_PACK_PATTERN_LENGTH = 512;

export type CompanyBundleErrorCode =
  | 'PACK_SIGNATURE_MISSING'
  | 'PACK_SIGNATURE_INVALID'
  | 'PACK_KEY_UNKNOWN'
  | 'PACK_REVOKED'
  | 'PACK_MALFORMED'
  | 'PACK_UNSUPPORTED'
  | 'PACK_BUNDLE_MISSING'
  | 'ENTERPRISE_RULES_UNVERIFIED';

/** Error with a stable class; the message never echoes input content. */
export class CompanyBundleError extends Error {
  constructor(
    readonly code: CompanyBundleErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'CompanyBundleError';
  }
}

export interface CompanyBundleInput {
  /** Exact pack file bytes (UTF-8 text as delivered). */
  pack: string | Buffer;
  /** Detached signature file content (`PG-SIG-1 <keyId> <base64>`). */
  signature?: string;
  /** Host-local trust root; never caller-controlled in the MCP path. */
  trustRootDir?: string;
  /** Defaults to `<trustRootDir>/revoked.json` when omitted. */
  revokedPath?: string;
}

export interface VerifiedCompanyBundle {
  packId: string;
  packVersion: string;
  publisher: string;
  keyId: string;
  rules: WasmCompanyRule[];
  appliedRuleIds: string[];
}

interface TrustedKey {
  keyId: string;
  key: KeyObject;
}

interface ParsedPack {
  packId: string;
  packVersion: string;
  publisher: string;
  keyId: string;
  rules: WasmCompanyRule[];
  appliedRuleIds: string[];
}

const PACK_ID_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const KEY_ID_PATTERN = /^[0-9a-f]{32}$/;
const SIGNATURE_PATTERN = /^PG-SIG-1 ([0-9a-f]{32}) ([A-Za-z0-9+/=]+)$/;
const KEY_ID_LENGTH = 32;

/** First 16 bytes of SHA-256 over the raw 32-byte Ed25519 key. */
export function keyIdOfRawPublicKey(raw: Buffer): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, KEY_ID_LENGTH);
}

function rawEd25519PublicKey(key: KeyObject): Buffer {
  const jwk = key.export({ format: 'jwk' }) as { x?: string };
  if (!jwk.x) throw new Error('Ed25519 public key has no JWK x coordinate.');
  return Buffer.from(jwk.x, 'base64url');
}

function bundleError(code: CompanyBundleErrorCode, message: string): CompanyBundleError {
  return new CompanyBundleError(code, message);
}

function decodeSignature(value: string): Buffer {
  if (!/^[A-Za-z0-9+/=]+$/.test(value)) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle signature is not valid base64.');
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length !== 64) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle signature has the wrong length.');
  }
  return decoded;
}

/**
 * Parses the key-aware signature format. A bare base64 value is the legacy
 * host format: it names no key, so it is tried against every trusted key.
 */
function parseSignature(raw: string | undefined): { keyId: string; signature: Buffer } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    throw bundleError('PACK_SIGNATURE_MISSING', 'Company bundle has no detached signature.');
  }
  const match = SIGNATURE_PATTERN.exec(trimmed);
  if (match) {
    return { keyId: match[1], signature: decodeSignature(match[2]) };
  }
  if (trimmed.startsWith('PG-SIG-1')) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle signature header is malformed.');
  }
  return { keyId: '', signature: decodeSignature(trimmed) };
}

/** Reads `<trustRootDir>/<keyId>.pub` files; an unreadable key fails closed. */
function loadTrustedKeys(dir: string | undefined): TrustedKey[] {
  if (!dir) return [];
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const keys: TrustedKey[] = [];
  for (const name of entries) {
    if (!name.endsWith('.pub')) continue;
    try {
      const pem = fs.readFileSync(path.join(dir, name), 'utf8');
      const key = createPublicKey({ key: pem, format: 'pem' });
      if (key.asymmetricKeyType !== 'ed25519') throw new Error('not an Ed25519 key');
      const keyId = keyIdOfRawPublicKey(rawEd25519PublicKey(key));
      // A renamed key must not be usable: the file name is the fingerprint.
      if (name !== `${keyId}.pub`) throw new Error('key file name is not its fingerprint');
      keys.push({ keyId, key });
    } catch {
      throw bundleError('PACK_MALFORMED', 'Company trust root contains an unreadable key.');
    }
  }
  return keys;
}

function selectKey(
  keys: TrustedKey[],
  parsed: { keyId: string; signature: Buffer },
  bytes: Buffer
): TrustedKey {
  if (parsed.keyId) {
    const key = keys.find((entry) => entry.keyId === parsed.keyId);
    if (!key) {
      throw bundleError('PACK_KEY_UNKNOWN', 'Company bundle names a key the trust root does not hold.');
    }
    return key;
  }
  if (keys.length === 0) {
    throw bundleError('PACK_KEY_UNKNOWN', 'Company trust root holds no keys.');
  }
  const key = keys.find((entry) => verifySignature(null, bytes, entry.key, parsed.signature));
  if (!key) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle signature does not verify.');
  }
  return key;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformed(): CompanyBundleError {
  return bundleError('PACK_MALFORMED', 'Company bundle does not match the pack contract.');
}

/** Maps pack rules to the shared rule shape and validates them atomically. */
function parseRules(raw: unknown): { rules: WasmCompanyRule[]; appliedRuleIds: string[] } {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_PACK_RULES) {
    throw malformed();
  }
  const rules: CompanySecretRule[] = raw.map((entry) => {
    if (!isRecord(entry)) throw malformed();
    if (typeof entry.pattern !== 'string' || entry.pattern.length > MAX_PACK_PATTERN_LENGTH) {
      throw malformed();
    }
    const rule: CompanySecretRule = {
      id: entry.id as string,
      pattern: entry.pattern,
      entityType: entry.entityType as CompanySecretEntityType,
      replacementTemplate: entry.replacementTemplate as string,
      priority: entry.priority as number,
      enabled: entry.enabled as boolean,
      source: 'pack',
      lastSynced: 0,
      version: 1,
    };
    // Copy optional fields as-is; the shared validator decides whether they
    // are well-formed. Dropping them here would silently accept invalid input.
    if (entry.description !== undefined) rule.description = entry.description as string;
    if (entry.tags !== undefined) rule.tags = entry.tags as string[];
    if (entry.customEntityType !== undefined) {
      rule.customEntityType = entry.customEntityType as string;
    }
    if (entry.displayLabel !== undefined) rule.displayLabel = entry.displayLabel as string;
    if (entry.severity !== undefined) rule.severity = entry.severity as CompanySecretSeverity;
    if (entry.context !== undefined) rule.context = entry.context as CompanySecretRule['context'];
    if (entry.allowlist !== undefined) rule.allowlist = entry.allowlist as string[];
    return rule;
  });

  const validation = validateCompanyRuleBundle(rules);
  if (!validation.valid) throw malformed();
  return { rules: validation.wasmRules, appliedRuleIds: validation.appliedRuleIds };
}

function parsePack(bytes: Buffer): ParsedPack {
  let raw: unknown;
  try {
    raw = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw malformed();
  }
  if (!isRecord(raw)) throw malformed();
  if (raw.schemaVersion !== 2) {
    throw bundleError('PACK_UNSUPPORTED', 'Company bundle schema version is not supported.');
  }
  if (
    typeof raw.packId !== 'string' ||
    !PACK_ID_PATTERN.test(raw.packId) ||
    typeof raw.packVersion !== 'string' ||
    raw.packVersion.length === 0 ||
    typeof raw.publisher !== 'string' ||
    raw.publisher.length === 0 ||
    typeof raw.keyId !== 'string' ||
    !KEY_ID_PATTERN.test(raw.keyId)
  ) {
    throw malformed();
  }
  const { rules, appliedRuleIds } = parseRules(raw.rules);
  return {
    packId: raw.packId,
    packVersion: raw.packVersion,
    publisher: raw.publisher,
    keyId: raw.keyId,
    rules,
    appliedRuleIds,
  };
}

/**
 * Reads the revocation list. A missing file means nothing is revoked; a
 * malformed file fails closed instead of being ignored.
 */
function loadRevocations(file: string | undefined): { keyIds: string[]; packIds: string[] } {
  if (!file) return { keyIds: [], packIds: [] };
  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return { keyIds: [], packIds: [] };
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const strings = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
    return { keyIds: strings(parsed.keyIds), packIds: strings(parsed.packIds) };
  } catch {
    throw bundleError('PACK_MALFORMED', 'Company revocation list is unreadable.');
  }
}

/** Verifies signature, trust root, revocation and pack contract. Fail-closed. */
export function verifyCompanyBundle(input: CompanyBundleInput): VerifiedCompanyBundle {
  const bytes = Buffer.isBuffer(input.pack) ? input.pack : Buffer.from(input.pack, 'utf8');
  if (bytes.length === 0) throw malformed();
  if (bytes.length > MAX_PACK_BYTES) throw malformed();

  const parsedSignature = parseSignature(input.signature);
  const trustRootDir = input.trustRootDir ?? process.env.PG_MCP_COMPANY_TRUST_ROOT ?? '';
  const key = selectKey(loadTrustedKeys(trustRootDir), parsedSignature, bytes);
  if (!verifySignature(null, bytes, key.key, parsedSignature.signature)) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle signature does not verify.');
  }

  const pack = parsePack(bytes);
  // The signature names the key; the pack must name the same fingerprint.
  if (pack.keyId !== key.keyId) {
    throw bundleError('PACK_SIGNATURE_INVALID', 'Company bundle key id does not match its signature.');
  }

  const revoked = loadRevocations(
    input.revokedPath ?? (trustRootDir ? path.join(trustRootDir, 'revoked.json') : undefined)
  );
  if (revoked.keyIds.includes(key.keyId) || revoked.packIds.includes(pack.packId)) {
    throw bundleError('PACK_REVOKED', 'Company bundle or its signing key is revoked.');
  }

  return {
    packId: pack.packId,
    packVersion: pack.packVersion,
    publisher: pack.publisher,
    keyId: key.keyId,
    rules: pack.rules,
    appliedRuleIds: pack.appliedRuleIds,
  };
}

export interface EnterpriseConfig {
  enabled: boolean;
  trustRootDir?: string;
}

/**
 * Enterprise mode is active when a host-local trust root is configured (or
 * explicitly switched on). The trust root never comes from tool input.
 */
export function enterpriseConfig(): EnterpriseConfig {
  const trustRootDir = process.env.PG_MCP_COMPANY_TRUST_ROOT?.trim() || undefined;
  const flag = process.env.PG_MCP_ENTERPRISE?.trim().toLowerCase();
  const enabled = Boolean(trustRootDir) || flag === '1' || flag === 'true';
  return { enabled, trustRootDir };
}
