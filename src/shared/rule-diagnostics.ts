/**
 * Privacy-safe rule diagnostics.
 *
 * Counters are keyed by rule ID and contain only integers. Diagnostics never
 * include patterns, replacements, matched text, prompts, or user identifiers.
 */

import type { CompanySecretRule } from './company-secrets';

export const RULE_HITS_STORAGE_KEY = 'pg_rule_hits';
export const RULE_DIAGNOSTICS_SCHEMA_VERSION = 1;
export const MAX_RULE_HITS = 1_000_000_000;

export interface RuleHitCounters {
  counts: Record<string, number>;
  updatedAt: number;
}

export interface RuleDiagnosticEntry {
  id: string;
  entityType: string;
  customEntityType?: string;
  enabled: boolean;
  version: number;
  lastSynced: number;
  hits: number;
}

export interface RuleDiagnosticsSnapshot {
  schemaVersion: number;
  generatedAt: number;
  rulesTotal: number;
  rulesEnabled: number;
  rulesSkipped: number;
  lastSyncAt: number | null;
  lastSuccessfulSyncAt: number | null;
  lastSyncSuccess: boolean | null;
  lastSyncSource: 'intune' | 'https' | 'cache' | 'none';
  errorCount: number;
  hitTotal: number;
  rules: RuleDiagnosticEntry[];
}

export interface RuleDiagnosticsInput {
  cache?: {
    rules?: CompanySecretRule[];
    lastSuccessfulSync?: number;
  };
  log?: Array<{
    success?: boolean;
    errors?: string[];
    rulesSkipped?: number;
    source?: 'intune' | 'https' | 'cache';
    timestamp?: number;
  }>;
  hits?: unknown;
  now?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validRuleId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value);
}

export function parseRuleHits(raw: unknown): RuleHitCounters {
  if (!isRecord(raw) || !isRecord(raw.counts)) {
    return { counts: {}, updatedAt: 0 };
  }
  const counts: Record<string, number> = {};
  for (const [id, count] of Object.entries(raw.counts)) {
    if (!validRuleId(id)) continue;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) continue;
    counts[id] = Math.min(count, MAX_RULE_HITS);
  }
  return {
    counts,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

/** Increment counters for the rule IDs that produced spans. */
export function recordRuleHits(
  raw: unknown,
  ruleIds: readonly string[],
  now = Date.now(),
): RuleHitCounters {
  const current = parseRuleHits(raw);
  const counts = { ...current.counts };
  for (const id of ruleIds) {
    if (!validRuleId(id)) continue;
    counts[id] = Math.min((counts[id] ?? 0) + 1, MAX_RULE_HITS);
  }
  return { counts, updatedAt: now };
}

function ruleLastSynced(rule: CompanySecretRule): number {
  return typeof rule.lastSynced === 'number' && Number.isFinite(rule.lastSynced) ? rule.lastSynced : 0;
}

export function buildRuleDiagnostics(input: RuleDiagnosticsInput = {}): RuleDiagnosticsSnapshot {
  const now = input.now ?? Date.now();
  const hits = parseRuleHits(input.hits);
  const cacheRules = Array.isArray(input.cache?.rules) ? input.cache.rules : [];
  const latest = Array.isArray(input.log) && input.log.length > 0 ? input.log[0] : null;

  const rules: RuleDiagnosticEntry[] = cacheRules.map((rule) => ({
    id: rule.id,
    entityType: rule.entityType,
    ...(rule.customEntityType ? { customEntityType: rule.customEntityType } : {}),
    enabled: rule.enabled === true,
    version: rule.version,
    lastSynced: ruleLastSynced(rule),
    hits: hits.counts[rule.id] ?? 0,
  }));

  return {
    schemaVersion: RULE_DIAGNOSTICS_SCHEMA_VERSION,
    generatedAt: now,
    rulesTotal: rules.length,
    rulesEnabled: rules.filter((rule) => rule.enabled).length,
    rulesSkipped: typeof latest?.rulesSkipped === 'number' ? latest.rulesSkipped : 0,
    lastSyncAt: typeof latest?.timestamp === 'number' ? latest.timestamp : null,
    lastSuccessfulSyncAt:
      typeof input.cache?.lastSuccessfulSync === 'number' && input.cache.lastSuccessfulSync > 0
        ? input.cache.lastSuccessfulSync
        : null,
    lastSyncSuccess: typeof latest?.success === 'boolean' ? latest.success : null,
    lastSyncSource:
      latest?.source === 'intune' || latest?.source === 'https' || latest?.source === 'cache'
        ? latest.source
        : 'none',
    errorCount: Array.isArray(latest?.errors) ? latest.errors.length : 0,
    hitTotal: rules.reduce((sum, rule) => sum + rule.hits, 0),
    rules,
  };
}
