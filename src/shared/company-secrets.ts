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
   * Replacement template (e.g. `ANON_PROJECT_CODE_$1`). Carried through the
   * sync pipeline and WASM wire format for contract compatibility, but the
   * anonymizer currently always applies vault placeholders/synthetics;
   * templates are not yet substituted at insert time.
   */
  replacementTemplate: string;
  priority: number;
  enabled: boolean;

  // ─── PG extensions ───
  source: 'intune';
  lastSynced: number;
  version: number;
}

export type CompanySecretEntityType =
  | 'PROJECT_CODE'
  | 'TICKET_ID'
  | 'INTERNAL_REF'
  | 'CUSTOM_SECRET';

export interface CompanySecretsConfig {
  enabled: boolean;
  syncIntervalMinutes: number;
  fallbackToCache: boolean;
  maxCacheAgeHours: number;
}

export interface CompanySecretsCache {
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
  source: 'intune' | 'cache';
}

/**
 * Wire shape sent to the offscreen document / WASM pipeline. The Rust struct
 * ignores unknown fields, so the extra `replacement`/`source` entries are
 * tolerated by the pipeline without being used.
 */
export interface WasmCompanyRule {
  pattern: string;
  entity_type: string;
  replacement: string;
  priority: number;
  source: 'company-secret';
}

/** A rule the Rust pipeline rejected, with the reason it was dropped. */
export interface CompanyRulesRejectedRule {
  /** Zero-based index of the rule in the submitted array. */
  index: number;
  /** The submitted pattern, for the audit trail. */
  pattern: string;
  /** "unsupported entity type" | "invalid regex". */
  reason: string;
}

/** Report returned by the WASM `update_company_rules` call. */
export interface CompanyRulesUpdateReport {
  accepted: number;
  rejected: CompanyRulesRejectedRule[];
  /** Set when the submitted payload itself could not be processed. */
  error?: string;
}

export const COMPANY_SECRET_DEFAULTS: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
};

/** Maximum accepted pattern length; longer patterns are rejected before they
 * reach either regex engine (defense against pathological policy input). */
export const COMPANY_SECRET_MAX_PATTERN_LENGTH = 512;

export const COMPANY_SECRET_STORAGE_KEYS = {
  CONFIG: 'companySecretsConfig',
  CACHE: 'companySecretsCache',
  MANAGED: 'companySecrets',
} as const;
