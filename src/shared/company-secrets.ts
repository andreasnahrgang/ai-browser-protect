/**
 * Company Secret Rule — extends ai-protect's schema with PG-specific fields
 * Source: Intune device configuration profile (JSON) via Native Messaging Host
 */
export interface CompanySecretRule {
  // ─── ai-protect compatible fields ───
  id: string;
  pattern: string;
  entityType: CompanySecretEntityType;
  replacementTemplate: string;
  priority: number;
  enabled: boolean;

  // ─── PG extensions ───
  /** `intune` for managed policy or HTTPS rules, `pack` for a signed pack. */
  source: 'intune' | 'pack';
  lastSynced: number;
  version: number;

  /** Optional v2 metadata; never used for matching. */
  description?: string;
  tags?: string[];
  /** Custom label for CUSTOM_SECRET rules, e.g. EMPLOYEE_ID. */
  customEntityType?: string;
  /** Optional authoring label shown in the review overlay and test console; display only. */
  displayLabel?: string;
  /** Triage metadata; drives review enforcement (high is locked), never matching. */
  severity?: CompanySecretSeverity;
  /**
   * Optional per-rule narrowing: a match only counts when at least one
   * keyword appears within `window` characters on either side of it,
   * case-insensitively. Enforced by builds 0.6.0 and newer.
   */
  context?: CompanyRuleContext;
  /** Optional per-rule suppression: a match whose exact text is listed is not reported. */
  allowlist?: string[];
}

/** Per-rule context narrowing; see CompanySecretRule.context. */
export interface CompanyRuleContext {
  keywords: string[];
  window: number;
}

export type CompanySecretSeverity = 'high' | 'medium' | 'low';

export function isCompanySecretSeverity(value: unknown): value is CompanySecretSeverity {
  return value === 'high' || value === 'medium' || value === 'low';
}

/** How the pack's enabled rules distribute across severity levels. */
export type CompanySecretsSeverityCounts = Record<CompanySecretSeverity, number>;

export type CompanySecretEntityType =
  | 'PROJECT_CODE'
  | 'TICKET_ID'
  | 'INTERNAL_REF'
  | 'CUSTOM_SECRET';

export type CompanySecretsBaseline = 'none' | 'core10' | 'extended20';

export const BASELINE_RULE_PREFIX = 'cs-';

export const BASELINE_CORE_RULE_IDS: readonly string[] = [
  'cs-contribution-margin',
  'cs-customer-revenue',
  'cs-revenue-margin',
  'cs-ma-target',
  'cs-customer-list',
  'cs-internal-pricing',
  'cs-supplier-terms',
  'cs-business-strategy',
  'cs-unreleased-financials',
  'cs-contract-terms',
];

export const BASELINE_EXTENDED_RULE_IDS: readonly string[] = [
  ...BASELINE_CORE_RULE_IDS,
  'cs-cost-structure',
  'cs-rnd-projects',
  'cs-formulas',
  'cs-manufacturing',
  'cs-engineering',
  'cs-source-code-ai',
  'cs-market-research',
  'cs-product-roadmap',
  'cs-hr-restructuring',
  'cs-it-infrastructure',
];

const BASELINE_CORE_RULE_ID_SET = new Set(BASELINE_CORE_RULE_IDS);

/** Filter baseline rules by the selected tier; non-baseline customer rules always pass. */
export function filterRulesByBaseline<T extends { id: string }>(
  rules: T[],
  baseline: CompanySecretsBaseline | undefined,
): T[] {
  return rules.filter((rule) => {
    if (!rule.id.startsWith(BASELINE_RULE_PREFIX)) return true;
    if (baseline === 'none') return false;
    if (baseline === 'extended20') return true;
    return BASELINE_CORE_RULE_ID_SET.has(rule.id);
  });
}

export interface CompanySecretsConfig {
  enabled: boolean;
  syncIntervalMinutes: number;
  fallbackToCache: boolean;
  maxCacheAgeHours: number;
  /** Selectable Company-Secrets baseline; absent defaults to 'core10'. */
  baseline?: CompanySecretsBaseline;
  /**
   * Review enforcement for company-rule severities: 'high' keeps
   * high-severity matches selected and locked in the overlay; 'medium'
   * also locks medium. Matching is unaffected.
   */
  enforceSeverity?: 'high' | 'medium';
  /** Optional HTTPS rule bundle and detached signature. */
  rulesUrl?: string;
  rulesSignatureUrl?: string;
}

export interface CompanySecretsCache {
  schemaVersion?: number;
  rules: CompanySecretRule[];
  lastSuccessfulSync: number;
  configVersion: number;
}

export interface CompanySecretsSyncResult {
  success: boolean;
  rulesApplied: number;
  rulesSkipped: number;
  errors: string[];
  durationMs: number;
  source: 'intune' | 'https' | 'cache';
}

export interface WasmCompanyRule {
  id: string;
  pattern: string;
  custom_entity_type?: string;
  entity_type: string;
  replacement: string;
  priority: number;
  source: 'company-secret';
  context?: { keywords: string[]; window: number };
  allowlist?: string[];
  display_label?: string;
  severity?: 'high' | 'medium' | 'low';
}

export const COMPANY_SECRET_DEFAULTS: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
  baseline: 'core10',
  enforceSeverity: 'high',
};

export const COMPANY_SECRETS_SYNC_LOG_KEY = 'companySecretsSyncLog';

export const COMPANY_SECRET_STORAGE_KEYS = {
  CONFIG: 'companySecretsConfig',
  CACHE: 'companySecretsCache',
  MANAGED: 'companySecrets',
  /**
   * Content-free health record for the popup and the options page. It is
   * written by the background, read on worker start, and bounded by the
   * parser below; it never carries rule patterns or matched text.
   */
  STATUS: 'companySecretsStatus',
  /** Developer-mode bundle applied from the options page (unsigned, local). */
  DEV_RULES: 'companySecretsDevRules',
} as const;

/** How a pack's detached signature was established. */
export type CompanySecretsSignatureState =
  | 'verified'
  | 'unknown'
  | 'invalid'
  | 'revoked'
  | 'unsupported'
  | 'malformed';

/**
 * What the extension knows about the company pack it runs.
 *
 * Administrator-authored configuration, not detection content: it names the
 * pack and counts its rules so an operator can see what the pipeline runs. It
 * never carries a rule pattern or any matched text.
 */
export interface CompanySecretsPackStatus {
  packId: string;
  packVersion: string;
  publisher: string;
  tenantId?: string;
  signatureState: CompanySecretsSignatureState;
  ruleCount: number;
  enabledCount: number;
  /** How the enabled rules distribute across severity levels, if reported. */
  severityCounts?: CompanySecretsSeverityCounts;
  /** The minimum extension version the pack declares, if it declares one. */
  minExtensionVersion?: string;
  /**
   * The pack declared a minimum extension version above the running one, so
   * its rules were not applied. Fail closed: a pack the extension cannot
   * understand is not half-applied.
   */
  versionUnsupported: boolean;
  /** Stable failure code when no pack was applied, e.g. `PACK_REVOKED`. */
  rejectionCode?: string;
  /** Human-readable reason, safe to show: no patterns, no matched text. */
  rejectionReason?: string;
  receivedAt: number;
}

const SIGNATURE_STATES: readonly CompanySecretsSignatureState[] = [
  'verified',
  'unknown',
  'invalid',
  'revoked',
  'unsupported',
  'malformed',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined;
}

function boundedCount(value: unknown, max: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
    ? value
    : undefined;
}

/** Parse a severity distribution; an incomplete record is dropped whole. */
function parseSeverityCounts(raw: unknown): CompanySecretsSeverityCounts | undefined {
  if (!isRecord(raw)) return undefined;
  const high = boundedCount(raw.high, 1000);
  const medium = boundedCount(raw.medium, 1000);
  const low = boundedCount(raw.low, 1000);
  if (high === undefined || medium === undefined || low === undefined) return undefined;
  return { high, medium, low };
}

/**
 * Parse a stored pack status defensively.
 *
 * The record is read on worker start from storage the user can edit, so every
 * field is bounded and an unknown signature state is refused rather than
 * displayed as trustworthy.
 */
export function parseCompanySecretsPackStatus(raw: unknown): CompanySecretsPackStatus | null {
  if (!isRecord(raw)) return null;

  const packId = boundedString(raw.packId, 64);
  const packVersion = boundedString(raw.packVersion, 64);
  const publisher = boundedString(raw.publisher, 128);
  const ruleCount = boundedCount(raw.ruleCount, 1000);
  const enabledCount = boundedCount(raw.enabledCount, 1000);
  const receivedAt = typeof raw.receivedAt === 'number' && Number.isFinite(raw.receivedAt) ? raw.receivedAt : 0;
  const signatureState = raw.signatureState as CompanySecretsSignatureState;
  const rejectionCode = boundedString(raw.rejectionCode, 64);
  const rejectionReason = boundedString(raw.rejectionReason, 300);
  const minExtensionVersion = boundedString(raw.minExtensionVersion, 32);
  const tenantId = boundedString(raw.tenantId, 64);
  const severityCounts = parseSeverityCounts(raw.severityCounts);

  // A rejected pack may carry no metadata at all, only the code.
  if (!rejectionCode) {
    if (!packId || !packVersion || !publisher) return null;
    if (!SIGNATURE_STATES.includes(signatureState)) return null;
  }

  return {
    packId: packId ?? '',
    packVersion: packVersion ?? '',
    publisher: publisher ?? '',
    ...(tenantId ? { tenantId } : {}),
    signatureState: SIGNATURE_STATES.includes(signatureState) ? signatureState : 'unknown',
    ruleCount: ruleCount ?? 0,
    enabledCount: enabledCount ?? 0,
    ...(severityCounts ? { severityCounts } : {}),
    ...(minExtensionVersion ? { minExtensionVersion } : {}),
    versionUnsupported: raw.versionUnsupported === true,
    ...(rejectionCode ? { rejectionCode } : {}),
    ...(rejectionReason ? { rejectionReason } : {}),
    receivedAt,
  };
}

/** Split a version into numeric parts, ignoring a pre-release or build suffix. */
function versionParts(version: string): number[] | null {
  const core = version.trim().split(/[-+]/, 1)[0];
  if (!core) return null;
  const parts = core.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;
  return parts;
}

/**
 * True when `version` is at least `required`.
 *
 * Compared part by part so `0.10.0` sorts above `0.9.9`. A version that
 * cannot be parsed is treated as too old, which is the fail-closed answer.
 */
export function isVersionAtLeast(version: string, required: string): boolean {
  const actual = versionParts(version);
  const wanted = versionParts(required);
  if (!actual || !wanted) return false;
  const length = Math.max(actual.length, wanted.length);
  for (let index = 0; index < length; index += 1) {
    const left = actual[index] ?? 0;
    const right = wanted[index] ?? 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return true;
}
