import type { EntityType } from './entity-types';

/**
 * Company Secret Rule — extends ai-protect's schema with PG-specific fields
 * Source: Intune device configuration profile (JSON) via Native Messaging Host
 */
export interface CompanySecretRule {
  // ─── ai-protect compatible fields ───
  id: string;
  pattern: string;
  entityType: CompanySecretEntityType;
  /**
   * Replacement template (e.g. `ANON_PROJECT_CODE_$1`). The Rust engine
   * expands `$1`/`$name` captures and returns the finished text on the span;
   * an empty value keeps the normal vault placeholder path.
   */
  replacementTemplate: string;
  priority: number;
  enabled: boolean;
  /** Label shown in the review overlay, without adding a Rust entity type. */
  displayLabel?: string;
  /** Advisory review ordering; never blocks a detection. */
  severity?: CompanySecretSeverity;
  /** Keyword/window gate that must hold for a match to count. */
  context?: CompanySecretRuleContext;
  /** Exact match values suppressed for this rule only. */
  allowlist?: string[];

  // ─── PG extensions ───
  /** Where this rule was read from: the native host or the local cache. */
  source: 'native' | 'cache';
  lastSynced: number;
  version: number;
}

/**
 * The entity types tenant rules may target. The tuple is the source and must
 * stay inside the canonical union; the type is derived from it.
 */
export const COMPANY_SECRET_ENTITY_TYPES = [
  'PROJECT_CODE',
  'TICKET_ID',
  'INTERNAL_REF',
  'CUSTOM_SECRET',
] as const satisfies readonly EntityType[];

export type CompanySecretEntityType = (typeof COMPANY_SECRET_ENTITY_TYPES)[number];

export function isCompanySecretEntityType(value: unknown): value is CompanySecretEntityType {
  return (
    typeof value === 'string' && (COMPANY_SECRET_ENTITY_TYPES as readonly string[]).includes(value)
  );
}

export interface CompanySecretsConfig {
  enabled: boolean;
  syncIntervalMinutes: number;
  fallbackToCache: boolean;
  maxCacheAgeHours: number;
  /**
   * Consumer evaluation switch for the bundled starter pack. Off by default:
   * a managed host delivers active policy, while a consumer must opt in.
   */
  starterPackEnabled: boolean;
}

/** Company-secret severities; advisory ordering only, never blocking. */
export const COMPANY_SECRET_SEVERITIES = ['high', 'medium', 'low'] as const;
export type CompanySecretSeverity = (typeof COMPANY_SECRET_SEVERITIES)[number];

export interface CompanySecretRuleContext {
  /** Keywords that must appear within `window` characters of a match. */
  keywords: string[];
  /** Characters on each side of the match to search for a keyword. */
  window: number;
}

export interface CompanySecretRuleExamples {
  positive: string[];
  negative: string[];
}

/**
 * Pack schema v2 rule. It keeps every v1 detection field and adds display,
 * context, allowlist, severity, and example metadata. The Rust pipeline
 * receives display label, severity, context, allowlist, and the replacement
 * template too; only `examples` stays extension-side validation data.
 */
export interface CompanySecretRuleV2 {
  id: string;
  name: string;
  description?: string;
  pattern: string;
  entityType: CompanySecretEntityType;
  displayLabel?: string;
  replacementTemplate?: string;
  priority: number;
  enabled: boolean;
  severity?: CompanySecretSeverity;
  context?: CompanySecretRuleContext;
  allowlist?: string[];
  examples?: CompanySecretRuleExamples;
}

/**
 * How a pack's signature was established. `unsigned-legacy` is accepted for
 * the v1 rules file; v2 packs must reach `verified` once the trust chain lands.
 */
export type CompanySecretsSignatureState = 'verified' | 'unsigned-legacy' | 'invalid' | 'unknown';

/** The schema versions the reader understands: legacy v1 and pack v2. */
export type CompanySecretsSchemaVersion = 1 | 2;

/** Pack identity and trust metadata, without the rules themselves. */
export interface CompanySecretsPackMeta {
  schemaVersion: CompanySecretsSchemaVersion;
  packId: string;
  packVersion: string;
  publisher: string;
  tenantId?: string;
  createdAt: string;
  minExtensionVersion: string;
  keyId: string;
  signatureState: CompanySecretsSignatureState;
}

export interface CompanySecretsPack extends CompanySecretsPackMeta {
  rules: CompanySecretRuleV2[];
}

export interface CompanySecretsCache {
  rules: CompanySecretRule[];
  lastSuccessfulSync: number;
  /** SHA-256 fingerprint of the config the cache was written under. */
  configVersion: string;
  /** Identity of the pack the cached rules came from, when known. */
  pack?: CompanySecretsPackMeta | null;
}

/**
 * Wire shape sent to the offscreen document / WASM pipeline. Field names are
 * snake_case because the Rust struct deserializes them directly.
 */
export interface WasmCompanyRule {
  pattern: string;
  entity_type: CompanySecretEntityType;
  /** Raw template; the Rust engine expands captures per match. */
  replacement: string;
  priority: number;
  source: 'company-secret';
  display_label?: string;
  severity?: CompanySecretSeverity;
  context?: CompanySecretRuleContext;
  allowlist?: string[];
}

/**
 * A snapshot of the tenant-rule set the WASM pipeline should be running,
 * tagged with a monotonic token minted whenever that set is replaced. A
 * runtime report only describes the batch it was produced for, so the sink
 * compares tokens instead of guessing from the current array.
 */
export interface CompanyRuleBatch {
  readonly token: number;
  readonly rules: readonly WasmCompanyRule[];
}

/**
 * Reasons the Rust pipeline reports for a rejected rule. `unknown` is the
 * forward-compatibility member: a reason a newer pipeline introduces keeps the
 * audit entry (and its index) instead of dropping the whole report.
 */
export const COMPANY_RULE_REJECTION_REASONS = [
  'unsupported entity type',
  'invalid regex',
  'compile budget exceeded',
  'unknown',
] as const;

export type CompanyRuleRejectionReason = (typeof COMPANY_RULE_REJECTION_REASONS)[number];

export function isCompanyRuleRejectionReason(value: unknown): value is CompanyRuleRejectionReason {
  return (
    typeof value === 'string' &&
    (COMPANY_RULE_REJECTION_REASONS as readonly string[]).includes(value)
  );
}

/** A rule the Rust pipeline rejected, with the reason it was dropped. */
export interface CompanyRulesRejectedRule {
  /** Zero-based index of the rule in the submitted array. */
  index: number;
  /** The submitted pattern, for the audit trail. */
  pattern: string;
  reason: CompanyRuleRejectionReason;
}

/**
 * Normalize one rejected-rule entry. An unrecognized reason becomes `unknown`
 * rather than invalidating the entry, so a future pipeline reason still prunes
 * the right rule index.
 */
export function normalizeCompanyRulesRejectedRule(value: unknown): CompanyRulesRejectedRule | null {
  if (!value || typeof value !== 'object') return null;
  const { index, pattern, reason } = value as Record<string, unknown>;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null;
  if (typeof pattern !== 'string' || typeof reason !== 'string') return null;
  return {
    index,
    pattern,
    reason: isCompanyRuleRejectionReason(reason) ? reason : 'unknown',
  };
}

export function isCompanyRulesRejectedRule(value: unknown): value is CompanyRulesRejectedRule {
  return normalizeCompanyRulesRejectedRule(value) !== null;
}

/** Report returned by the WASM `update_company_rules` call. */
export interface CompanyRulesUpdateReport {
  accepted: number;
  rejected: CompanyRulesRejectedRule[];
  /** Set when the submitted payload itself could not be processed. */
  error?: string;
}

/**
 * Normalize the WASM report, folding unrecognized rejection reasons into
 * `unknown`. Callers that receive the report over the wire can keep using the
 * boolean guard; the bridge uses this one so the returned object matches the
 * declared vocabulary.
 */
export function normalizeCompanyRulesUpdateReport(value: unknown): CompanyRulesUpdateReport | null {
  if (typeof value !== 'object' || value === null) return null;
  const report = value as Record<string, unknown>;
  if (
    typeof report.accepted !== 'number' ||
    !Number.isInteger(report.accepted) ||
    report.accepted < 0
  ) {
    return null;
  }
  if (report.error !== undefined && typeof report.error !== 'string') return null;
  if (!Array.isArray(report.rejected)) return null;

  const rejected: CompanyRulesRejectedRule[] = [];
  for (const entry of report.rejected) {
    const normalized = normalizeCompanyRulesRejectedRule(entry);
    if (!normalized) return null;
    rejected.push(normalized);
  }
  return report.error === undefined
    ? { accepted: report.accepted, rejected }
    : { accepted: report.accepted, rejected, error: report.error };
}

export const COMPANY_SECRET_DEFAULTS: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
  starterPackEnabled: false,
};

/** Maximum accepted pattern length; longer patterns are rejected before they
 * reach either regex engine (defense against pathological policy input). */
export const COMPANY_SECRET_MAX_PATTERN_LENGTH = 512;

/** The pack schema version this build writes. The reader also accepts 1. */
export const COMPANY_SECRETS_SCHEMA_VERSION = 2;

/** Maximum rules in one pack, matching the native host's own cap. */
export const COMPANY_SECRET_MAX_RULES = 1000;

/** Maximum pack file size, matching the native host's own cap. */
export const COMPANY_SECRET_MAX_PACK_BYTES = 4 * 1024 * 1024;

/** Upper bound for the company-secrets sync interval (one day). */
export const MAX_SYNC_INTERVAL_MINUTES = 24 * 60;

/** Upper bound for the company-secrets cache age (one year). */
export const MAX_CACHE_AGE_HOURS = 365 * 24;

/**
 * Storage keys owned by the company-secrets pipeline. Tenant rule *config*
 * lives in the extension settings record (`Settings.companySecrets`); these
 * keys cover only the sync pipeline's own state.
 */
export const COMPANY_SECRET_STORAGE_KEYS = {
  CACHE: 'companySecretsCache',
  /**
   * Content-free health record for the popup and options page. It is written
   * by the background, read on worker start, and bounded by the status
   * validator; it never carries rule patterns or matched text.
   */
  STATUS: 'companySecretsStatus',
} as const;

/**
 * One active rule as the options page lists it. This is administrator-authored
 * configuration, not detection content: it names the pattern and target type
 * so an operator can see what the pipeline is running.
 */
export interface CompanySecretsRuleSummary {
  id: string;
  pattern: string;
  entityType: CompanySecretEntityType;
  priority: number;
}
