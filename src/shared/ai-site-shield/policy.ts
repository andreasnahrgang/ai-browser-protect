import { normalizeDomain } from './registry';

export type AiSiteShieldMode = 'block' | 'warn' | 'mixed';

/** Managed-policy namespace `aiSiteShield`. */
export interface AiSiteShieldPolicy {
  enabled: boolean;
  mode: AiSiteShieldMode;
  allowlist: string[];
  customBlocklist: string[];
  syncIntervalMinutes: number;
}

export const MIN_SYNC_INTERVAL_MINUTES = 60;
export const MAX_SYNC_INTERVAL_MINUTES = 1440;
export const DEFAULT_SYNC_INTERVAL_MINUTES = 720;

export const DEFAULT_AI_SITE_SHIELD_POLICY: AiSiteShieldPolicy = {
  enabled: false,
  mode: 'mixed',
  allowlist: [],
  customBlocklist: [],
  syncIntervalMinutes: DEFAULT_SYNC_INTERVAL_MINUTES,
};

function domainList(value: unknown, field: string, errors: string[]): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array.`);
    return [];
  }
  const domains = new Set<string>();
  for (const item of value) {
    const domain = typeof item === 'string' ? normalizeDomain(item) : null;
    if (!domain) {
      errors.push(`${field} contains an invalid domain.`);
      continue;
    }
    domains.add(domain);
  }
  return [...domains].sort();
}

export function normalizeAiSiteShieldPolicy(value: unknown): {
  config: AiSiteShieldPolicy;
  errors: string[];
} {
  const errors: string[] = [];
  if (value === undefined) {
    return { config: { ...DEFAULT_AI_SITE_SHIELD_POLICY }, errors };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      config: { ...DEFAULT_AI_SITE_SHIELD_POLICY },
      errors: ['aiSiteShield must be an object.'],
    };
  }
  const input = value as Record<string, unknown>;

  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
    errors.push('enabled must be a boolean.');
  }
  const mode = input.mode === 'block' || input.mode === 'warn' || input.mode === 'mixed'
    ? input.mode
    : DEFAULT_AI_SITE_SHIELD_POLICY.mode;
  if (input.mode !== undefined && input.mode !== 'block' && input.mode !== 'warn' && input.mode !== 'mixed') {
    errors.push('mode must be block, warn or mixed.');
  }

  let syncIntervalMinutes = DEFAULT_SYNC_INTERVAL_MINUTES;
  if (input.syncIntervalMinutes !== undefined) {
    if (
      typeof input.syncIntervalMinutes !== 'number'
      || !Number.isInteger(input.syncIntervalMinutes)
      || input.syncIntervalMinutes < MIN_SYNC_INTERVAL_MINUTES
      || input.syncIntervalMinutes > MAX_SYNC_INTERVAL_MINUTES
    ) {
      errors.push(`syncIntervalMinutes must be an integer between ${MIN_SYNC_INTERVAL_MINUTES} and ${MAX_SYNC_INTERVAL_MINUTES}.`);
    } else {
      syncIntervalMinutes = input.syncIntervalMinutes;
    }
  }

  return {
    config: {
      enabled: input.enabled === true,
      mode,
      allowlist: domainList(input.allowlist, 'allowlist', errors),
      customBlocklist: domainList(input.customBlocklist, 'customBlocklist', errors),
      syncIntervalMinutes,
    },
    errors,
  };
}

/** Customer allowlist may exempt tier 1/2, never tier 0. */
export function isAiSiteAllowed(domain: string, allowlist: string[]): boolean {
  return allowlist.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}
