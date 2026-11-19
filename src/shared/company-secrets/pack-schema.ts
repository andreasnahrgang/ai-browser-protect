import {
  COMPANY_SECRET_MAX_PATTERN_LENGTH,
  COMPANY_SECRET_MAX_RULES,
  isCompanySecretEntityType,
  type CompanySecretRuleV2,
  type CompanySecretsPack,
  type CompanySecretsPackMeta,
  type CompanySecretsSignatureState,
} from '../protocol/company-secrets';
import { validateCompanySecretsPack } from './pack-validation';

/**
 * Pure reading and normalization of a Company Secrets pack.
 *
 * The reader accepts two shapes:
 *
 * - **v2 pack** — the versioned, signable contract described in ADR-0002.
 *   Structural validation lives in `pack-validation.ts`.
 * - **legacy rules file** — the current `{ "rules": [...] }` shape, normalized
 *   to an `unsigned-legacy` v1 pack.
 */

export type CompanySecretsPackRead =
  { ok: true; pack: CompanySecretsPack; legacy: boolean } | { ok: false; errors: string[] };

const LEGACY_META: Omit<CompanySecretsPackMeta, 'signatureState'> = {
  schemaVersion: 1,
  packId: 'legacy',
  packVersion: '0.0.0',
  publisher: 'Legacy local rules',
  createdAt: new Date(0).toISOString(),
  minExtensionVersion: '0.0.0',
  keyId: '',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function normalizeLegacyRule(value: unknown, index: number): CompanySecretRuleV2 | null {
  if (!isRecord(value)) return null;
  if (!isString(value.pattern, 1, COMPANY_SECRET_MAX_PATTERN_LENGTH)) return null;
  if (!isCompanySecretEntityType(value.entityType)) return null;
  if (typeof value.replacementTemplate !== 'string') return null;
  if (typeof value.priority !== 'number' || !Number.isFinite(value.priority)) return null;
  if (typeof value.enabled !== 'boolean') return null;

  const id = isString(value.id, 1, 64) ? value.id : `legacy-rule-${index + 1}`;
  return {
    id,
    name: id,
    pattern: value.pattern,
    entityType: value.entityType,
    replacementTemplate: value.replacementTemplate,
    priority: value.priority,
    enabled: value.enabled,
  };
}

/**
 * Normalize the legacy rules file. Invalid entries are dropped rather than
 * failing the pack: that is the current sync boundary's behavior, and a
 * single bad tenant rule must not hide the rest.
 */
export function normalizeLegacyPack(
  value: unknown,
  signatureState: CompanySecretsSignatureState = 'unsigned-legacy',
): CompanySecretsPack | null {
  if (!isRecord(value) || !Array.isArray(value.rules)) return null;
  if (value.rules.length > COMPANY_SECRET_MAX_RULES) return null;
  const rules = value.rules
    .map((rule, index) => normalizeLegacyRule(rule, index))
    .filter((rule): rule is CompanySecretRuleV2 => rule !== null);
  return { ...LEGACY_META, signatureState, rules };
}

/**
 * Read either pack shape. A v2 pack is validated strictly; a legacy file is
 * normalized. `signatureState` is supplied by the host for v2 packs and is
 * ignored for legacy, which is always `unsigned-legacy`.
 */
export function readCompanySecretsPack(
  value: unknown,
  signatureState: CompanySecretsSignatureState = 'unknown',
): CompanySecretsPackRead {
  if (!isRecord(value)) {
    return { ok: false, errors: ['pack is not an object'] };
  }

  if (value.schemaVersion !== undefined) {
    const validation = validateCompanySecretsPack(value);
    if (!validation.ok) return validation;
    return {
      ok: true,
      legacy: false,
      pack: {
        schemaVersion: 2,
        packId: value.packId as string,
        packVersion: value.packVersion as string,
        publisher: value.publisher as string,
        tenantId: value.tenantId as string | undefined,
        createdAt: value.createdAt as string,
        minExtensionVersion: value.minExtensionVersion as string,
        keyId: value.keyId as string,
        signatureState,
        rules: value.rules as CompanySecretRuleV2[],
      },
    };
  }

  const pack = normalizeLegacyPack(value);
  if (!pack) {
    return { ok: false, errors: ['legacy pack must be an object with a rules array'] };
  }
  return { ok: true, legacy: true, pack };
}
