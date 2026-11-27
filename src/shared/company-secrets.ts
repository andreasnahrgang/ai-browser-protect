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
  source: 'intune';
  lastSynced: number;
  version: number;

  /** Optional v2 metadata; never used for matching. */
  description?: string;
  tags?: string[];
  /** Custom label for CUSTOM_SECRET rules, e.g. EMPLOYEE_ID. */
  customEntityType?: string;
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
}

export const COMPANY_SECRET_DEFAULTS: CompanySecretsConfig = {
  enabled: true,
  syncIntervalMinutes: 60,
  fallbackToCache: true,
  maxCacheAgeHours: 168,
};

export const COMPANY_SECRETS_SYNC_LOG_KEY = 'companySecretsSyncLog';

export const COMPANY_SECRET_STORAGE_KEYS = {
  CONFIG: 'companySecretsConfig',
  CACHE: 'companySecretsCache',
  MANAGED: 'companySecrets',
} as const;