import type {
  CancelDetectionBehavior,
  GroupName,
  LocalAiUnloadTimeoutMs,
  NerModelKey,
  NerProviderMode,
  NerWebGpuDtype,
  ReplacementModeSetting,
  Settings,
  SiemConfig,
  ThemeSetting,
  TypingReviewMode,
} from './message-types';
import {
  isCompanySecretSeverity,
  type CompanySecretsBaseline,
  type CompanySecretsConfig,
} from './company-secrets';
import { GROUP_NAMES } from './category-groups';
import { DEFAULT_AI_SITE_SHIELD_POLICY, normalizeAiSiteShieldPolicy } from './ai-site-shield/policy';
import { MAX_COMPANY_RULE_PATTERN_LENGTH, MAX_COMPANY_RULES, checkCompanyRulePattern } from './regex-safety';
import { isValidCustomEntityType } from './custom-entity-types';
import { isEnforcementMode, isValidSiteKey } from './enforcement';
import { LOCAL_AI_UNLOAD_TIMEOUT_CHOICES, NER_WEBGPU_DTYPE_CHOICES } from './constants';

/**
 * Result of reading `chrome.storage.managed`.
 *
 * `policy` holds only validated values, `locked` names the settings those
 * values control, and `errors` keeps every rejected key so a broken rollout is
 * visible instead of silently falling back.
 */
export interface ManagedPolicyState {
  active: boolean;
  policy: Partial<Settings>;
  locked: (keyof Settings)[];
  errors: string[];
  /** Set when the state comes from a signed policy bundle. */
  source?: 'managed' | 'signed';
}

export const EMPTY_MANAGED_POLICY_STATE: ManagedPolicyState = {
  active: false,
  policy: {},
  locked: [],
  errors: [],
};

// Avoid re-logging the same rejected policy on every settings read.
let lastPolicyErrorSignature = '';

type Validator = (value: unknown) => boolean;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isBoolean(value: unknown): boolean {
  return typeof value === 'boolean';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isEntityList(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => isPlainObject(entry) && typeof entry.pattern === 'string');
}

const NER_PROVIDERS: readonly NerProviderMode[] = ['off', 'fixture', 'transformers'];
const NER_MODELS: readonly NerModelKey[] = ['ai4privacy', 'bardsai', 'hikmaai'];
const REPLACEMENT_MODES: readonly ReplacementModeSetting[] = ['placeholder', 'synthetic'];
const THEMES: readonly ThemeSetting[] = ['dark', 'light'];
const CANCEL_BEHAVIORS: readonly CancelDetectionBehavior[] = ['ask', 'paste-original', 'drop'];
const TYPING_REVIEW_MODES: readonly TypingReviewMode[] = ['off', 'assistive', 'warn', 'block'];
const COMPANY_SECRET_BASELINES: readonly CompanySecretsBaseline[] = ['none', 'core10', 'extended20'];

const GROUP_ENTITY_TYPES = ['PROJECT_CODE', 'TICKET_ID', 'INTERNAL_REF', 'CUSTOM_SECRET'];

function isGroupName(value: string): value is GroupName {
  return (GROUP_NAMES as readonly string[]).includes(value);
}

function validateGroupsEnabled(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== GROUP_NAMES.length) return false;
  return GROUP_NAMES.every((group) => typeof value[group] === 'boolean');
}

function validateGroupThresholds(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  return Object.entries(value).every(
    ([group, threshold]) => isGroupName(group) && isFiniteNumber(threshold) && threshold >= 0 && threshold <= 1,
  );
}

function validateCompanySecretRules(value: unknown): string[] {
  if (!Array.isArray(value)) return ['companySecrets.rules must be an array.'];
  if (value.length > MAX_COMPANY_RULES) {
    return [`companySecrets.rules exceeds the ${MAX_COMPANY_RULES}-rule limit.`];
  }
  const errors: string[] = [];
  value.forEach((rule, index) => {
    if (!isPlainObject(rule)) {
      errors.push(`companySecrets.rules[${index}] must be an object.`);
      return;
    }
    if (typeof rule.id !== 'string' || rule.id.length === 0) {
      errors.push(`companySecrets.rules[${index}].id must be a non-empty string.`);
    }
    if (typeof rule.pattern !== 'string' || rule.pattern.length === 0) {
      errors.push(`companySecrets.rules[${index}].pattern must be a non-empty string.`);
    } else if (rule.pattern.length > MAX_COMPANY_RULE_PATTERN_LENGTH) {
      errors.push(
        `companySecrets.rules[${index}].pattern exceeds ${MAX_COMPANY_RULE_PATTERN_LENGTH} characters.`,
      );
    } else {
      const safety = checkCompanyRulePattern(rule.pattern);
      if (!safety.ok) {
        errors.push(`companySecrets.rules[${index}].pattern is unsafe: ${safety.reason}.`);
      }
    }
    if (typeof rule.entityType !== 'string' || !GROUP_ENTITY_TYPES.includes(rule.entityType)) {
      errors.push(`companySecrets.rules[${index}].entityType is invalid.`);
    }
    if (typeof rule.replacementTemplate !== 'string' || rule.replacementTemplate.length === 0) {
      errors.push(`companySecrets.rules[${index}].replacementTemplate must be a non-empty string.`);
    }
    if (!isFiniteNumber(rule.priority) || rule.priority < 100 || rule.priority > 200) {
      errors.push(`companySecrets.rules[${index}].priority must be between 100 and 200.`);
    }
    if (typeof rule.enabled !== 'boolean') {
      errors.push(`companySecrets.rules[${index}].enabled must be a boolean.`);
    }
    if (rule.source !== 'intune') {
      errors.push(`companySecrets.rules[${index}].source must be "intune".`);
    }
    if (!isFiniteNumber(rule.version) || rule.version < 1) {
      errors.push(`companySecrets.rules[${index}].version must be a positive integer.`);
    }
    if (rule.description !== undefined && typeof rule.description !== 'string') {
      errors.push(`companySecrets.rules[${index}].description must be a string.`);
    }
    if (
      rule.tags !== undefined
      && (!Array.isArray(rule.tags) || rule.tags.some((tag) => typeof tag !== 'string'))
    ) {
      errors.push(`companySecrets.rules[${index}].tags must be an array of strings.`);
    }
    if (rule.customEntityType !== undefined && !isValidCustomEntityType(rule.customEntityType)) {
      errors.push(`companySecrets.rules[${index}].customEntityType is invalid.`);
    }
    if (rule.customEntityType !== undefined && rule.entityType !== 'CUSTOM_SECRET') {
      errors.push(`companySecrets.rules[${index}].customEntityType requires entityType CUSTOM_SECRET.`);
    }
    if (rule.severity !== undefined && !isCompanySecretSeverity(rule.severity)) {
      errors.push(`companySecrets.rules[${index}].severity must be high, medium, or low.`);
    }
  });
  return errors;
}

function normalizeCompanySecrets(value: unknown): { config?: CompanySecretsConfig; errors: string[] } {
  if (!isPlainObject(value)) return { errors: ['companySecrets must be an object.'] };

  const errors: string[] = [];
  const config: Partial<CompanySecretsConfig> = {};

  if (value.schemaVersion !== undefined && value.schemaVersion !== 1 && value.schemaVersion !== 2) {
    errors.push('companySecrets.schemaVersion must be 1 or 2.');
  }
  if (value.enabled !== undefined) {
    if (typeof value.enabled === 'boolean') config.enabled = value.enabled;
    else errors.push('companySecrets.enabled must be a boolean.');
  }
  if (value.syncIntervalMinutes !== undefined) {
    if (isFiniteNumber(value.syncIntervalMinutes) && value.syncIntervalMinutes >= 5 && value.syncIntervalMinutes <= 1440) {
      config.syncIntervalMinutes = value.syncIntervalMinutes;
    } else {
      errors.push('companySecrets.syncIntervalMinutes must be between 5 and 1440.');
    }
  }
  if (value.fallbackToCache !== undefined) {
    if (typeof value.fallbackToCache === 'boolean') config.fallbackToCache = value.fallbackToCache;
    else errors.push('companySecrets.fallbackToCache must be a boolean.');
  }
  if (value.maxCacheAgeHours !== undefined) {
    if (isFiniteNumber(value.maxCacheAgeHours) && value.maxCacheAgeHours >= 1 && value.maxCacheAgeHours <= 8760) {
      config.maxCacheAgeHours = value.maxCacheAgeHours;
    } else {
      errors.push('companySecrets.maxCacheAgeHours must be between 1 and 8760.');
    }
  }
  if (value.enforceSeverity !== undefined) {
    if (value.enforceSeverity === 'high' || value.enforceSeverity === 'medium') {
      config.enforceSeverity = value.enforceSeverity;
    } else {
      errors.push('companySecrets.enforceSeverity must be "high" or "medium".');
    }
  }
  if (value.baseline !== undefined) {
    if (COMPANY_SECRET_BASELINES.includes(value.baseline as CompanySecretsBaseline)) {
      config.baseline = value.baseline as CompanySecretsBaseline;
    } else {
      errors.push('companySecrets.baseline must be "none", "core10", or "extended20".');
    }
  }
  if (value.rules !== undefined) {
    errors.push(...validateCompanySecretRules(value.rules));
  }
  const readUrl = (key: 'rulesUrl' | 'rulesSignatureUrl'): string | undefined => {
    const raw = value[key];
    if (raw === undefined) return undefined;
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
      errors.push(`companySecrets.${key} must be an HTTPS URL.`);
      return undefined;
    }
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
        errors.push(`companySecrets.${key} must be an HTTPS URL.`);
        return undefined;
      }
      return raw;
    } catch {
      errors.push(`companySecrets.${key} must be an HTTPS URL.`);
      return undefined;
    }
  };
  const rulesUrl = readUrl('rulesUrl');
  const rulesSignatureUrl = readUrl('rulesSignatureUrl');
  if ((rulesUrl && !rulesSignatureUrl) || (!rulesUrl && rulesSignatureUrl)) {
    errors.push('companySecrets.rulesUrl and rulesSignatureUrl must be configured together.');
  }
  if (rulesUrl) config.rulesUrl = rulesUrl;
  if (rulesSignatureUrl) config.rulesSignatureUrl = rulesSignatureUrl;

  return { config: config as CompanySecretsConfig, errors };
}

function normalizeSiem(value: unknown): { config?: SiemConfig; errors: string[] } {
  if (!isPlainObject(value)) return { errors: ['siem must be an object.'] };

  const errors: string[] = [];
  const config: SiemConfig = { enabled: false };

  if (value.enabled !== undefined) {
    if (typeof value.enabled === 'boolean') config.enabled = value.enabled;
    else errors.push('siem.enabled must be a boolean.');
  }
  if (value.endpoint !== undefined) {
    if (typeof value.endpoint !== 'string' || value.endpoint.length === 0 || value.endpoint.length > 2048) {
      errors.push('siem.endpoint must be an HTTPS URL.');
    } else {
      try {
        const parsed = new URL(value.endpoint);
        if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
          errors.push('siem.endpoint must be an HTTPS URL.');
        } else {
          config.endpoint = value.endpoint;
        }
      } catch {
        errors.push('siem.endpoint must be an HTTPS URL.');
      }
    }
  }
  if (value.authToken !== undefined) {
    if (typeof value.authToken === 'string' && value.authToken.length > 0 && value.authToken.length <= 4096) {
      config.authToken = value.authToken;
    } else {
      errors.push('siem.authToken must be a non-empty string of at most 4096 characters.');
    }
  }
  if (value.authMode !== undefined) {
    if (value.authMode === 'bearer' || value.authMode === 'mtls') config.authMode = value.authMode;
    else errors.push('siem.authMode must be "bearer" or "mtls".');
  }
  const knownSiemKeys = new Set(['enabled', 'endpoint', 'authToken', 'authMode']);
  for (const key of Object.keys(value)) {
    if (!knownSiemKeys.has(key)) errors.push(`Unknown siem key "${key}".`);
  }

  return { config: errors.length === 0 ? config : undefined, errors };
}

/**
 * Per-key validators. `false` rejects the managed value and records an error;
 * the field is then neither applied nor locked, so local settings stay in
 * charge for it.
 */
const FIELD_VALIDATORS: Record<keyof Settings, Validator> = {
  enabled: isBoolean,
  debug: isBoolean,
  minConfidence: (value) => isFiniteNumber(value) && value >= 0.05 && value <= 1,
  sensitivityMode: (value) => value === 'global' || value === 'individual',
  groupThresholds: validateGroupThresholds,
  contextBoost: (value) => isFiniteNumber(value) && value >= 0 && value <= 1,
  contextWindow: (value) => isFiniteNumber(value) && Number.isInteger(value) && value >= 0 && value <= 20,
  curatedUrls: isStringArray,
  allowlist: isEntityList,
  blocklist: isEntityList,
  nerProvider: (value) => NER_PROVIDERS.includes(value as NerProviderMode),
  nerModel: (value) => NER_MODELS.includes(value as NerModelKey),
  nerWebGpuDtype: (value) => NER_WEBGPU_DTYPE_CHOICES.includes(value as NerWebGpuDtype),
  groupsEnabled: validateGroupsEnabled,
  defaultReplacementMode: (value) => REPLACEMENT_MODES.includes(value as ReplacementModeSetting),
  identityVaultEnabled: isBoolean,
  theme: (value) => THEMES.includes(value as ThemeSetting),
  clipboardInterceptEnabled: isBoolean,
  skipCodeBlocks: isBoolean,
  failClosed: isBoolean,
  enforcementMode: isEnforcementMode,
  typingReview: (value) => TYPING_REVIEW_MODES.includes(value as TypingReviewMode),
  siteEnforcement: (value) =>
    isPlainObject(value)
    && Object.entries(value).every(([site, mode]) => isValidSiteKey(site) && isEnforcementMode(mode)),
  customSites: (value) =>
    Array.isArray(value)
    && value.length <= 20
    && new Set(value).size === value.length
    && value.every((site) => isValidSiteKey(site)),
  killSwitch: isBoolean,
  policySyncIntervalMinutes: (value) =>
    isFiniteNumber(value) && Number.isInteger(value) && value >= 5 && value <= 1440,
  auditEnabled: isBoolean,
  auditRetentionDays: (value) => isFiniteNumber(value) && Number.isInteger(value) && value >= 0 && value <= 3650,
  auditMaxEntries: (value) => isFiniteNumber(value) && Number.isInteger(value) && value >= 100 && value <= 100_000,
  vaultAutoLockMinutes: (value) => isFiniteNumber(value) && Number.isInteger(value) && value >= 0 && value <= 1440,
  cancelDetectionBehavior: (value) => CANCEL_BEHAVIORS.includes(value as CancelDetectionBehavior),
  localAiUnloadTimeoutMs: (value) =>
    value === null || LOCAL_AI_UNLOAD_TIMEOUT_CHOICES.includes(value as LocalAiUnloadTimeoutMs),
  keepLocalAiLoadedWhileActive: isBoolean,
  autoWarmLocalAiOnActiveSupportedPage: isBoolean,
  companySecrets: isPlainObject,
  siem: isPlainObject,
  aiSiteShield: isPlainObject,
};

const SETTINGS_KEYS = Object.keys(FIELD_VALIDATORS) as (keyof Settings)[];

/** Validate a raw managed-policy object field by field. */
export function validateManagedPolicy(raw: unknown): { policy: Partial<Settings>; errors: string[] } {
  const policy: Partial<Settings> = {};
  const errors: string[] = [];

  if (!isPlainObject(raw)) {
    return { policy, errors: ['Managed policy must be an object.'] };
  }

  for (const [key, value] of Object.entries(raw)) {
    if (!SETTINGS_KEYS.includes(key as keyof Settings)) {
      errors.push(`Unknown policy key "${key}".`);
      continue;
    }
    const typedKey = key as keyof Settings;
    if (!FIELD_VALIDATORS[typedKey](value)) {
      errors.push(`Invalid value for policy key "${key}".`);
      continue;
    }

    if (typedKey === 'companySecrets') {
      const { config, errors: nestedErrors } = normalizeCompanySecrets(value);
      if (nestedErrors.length > 0) {
        errors.push(...nestedErrors);
        continue;
      }
      policy.companySecrets = config;
      continue;
    }

    if (typedKey === 'aiSiteShield') {
      const { config, errors: nestedErrors } = normalizeAiSiteShieldPolicy(value);
      if (nestedErrors.length > 0) {
        errors.push(...nestedErrors);
        continue;
      }
      policy.aiSiteShield = config;
      continue;
    }

    if (typedKey === 'siem') {
      const { config, errors: nestedErrors } = normalizeSiem(value);
      if (nestedErrors.length > 0) {
        errors.push(...nestedErrors);
        continue;
      }
      policy.siem = config;
      continue;
    }

    (policy as Record<string, unknown>)[typedKey] = value;
  }

  return { policy, errors };
}

function managedStorage(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined') return null;
  return chrome.storage?.managed ?? null;
}

/**
 * Read the managed policy. A browser without managed storage (or a context
 * that cannot reach it) is treated as "no policy", never as an error.
 */
export async function loadManagedPolicyState(): Promise<ManagedPolicyState> {
  const area = managedStorage();
  if (!area?.get) return { ...EMPTY_MANAGED_POLICY_STATE };

  let raw: Record<string, unknown>;
  try {
    raw = (await area.get()) ?? {};
  } catch (error) {
    return {
      active: false,
      policy: {},
      locked: [],
      errors: [`Managed storage unavailable: ${error instanceof Error ? error.message : String(error)}`],
    };
  }

  if (!isPlainObject(raw) || Object.keys(raw).length === 0) {
    return { ...EMPTY_MANAGED_POLICY_STATE };
  }

  const { policy, errors } = validateManagedPolicy(raw);
  const locked = Object.keys(policy) as (keyof Settings)[];

  if (errors.length > 0) {
    const signature = errors.join('|');
    if (signature !== lastPolicyErrorSignature) {
      lastPolicyErrorSignature = signature;
      console.error('[PG:policy] Managed policy rejected fields:', errors);
    }
  } else {
    lastPolicyErrorSignature = '';
  }

  return { active: locked.length > 0, policy, locked, errors };
}

/** Apply managed values on top of locally normalized settings. */
export function applyManagedPolicy(local: Settings, state: ManagedPolicyState): Settings {
  if (!state.active) return local;
  const merged = { ...local, ...state.policy };
  // Nested settings are merged individually. A partial managed
  // `companySecrets` block must not erase the intervals the local config
  // already has.
  if (state.policy.companySecrets) {
    merged.companySecrets = { ...local.companySecrets, ...state.policy.companySecrets };
  }
  if (state.policy.aiSiteShield) {
    merged.aiSiteShield = {
      ...DEFAULT_AI_SITE_SHIELD_POLICY,
      ...local.aiSiteShield,
      ...state.policy.aiSiteShield,
    };
  }
  // SIEM forwarding has no local settings surface; the managed block is the
  // only source and replaces outright.
  if (state.policy.siem) {
    merged.siem = { ...state.policy.siem };
  }
  // The kill switch is authoritative even if a bundle also sets enabled.
  if (merged.killSwitch === true) merged.enabled = false;
  if (merged.customSites.length > 0) {
    merged.curatedUrls = [
      ...new Set([
        ...merged.curatedUrls,
        ...merged.customSites.map((host) => `https://${host}`),
      ]),
    ];
  }
  return merged;
}

/** Remove locked keys from a settings patch before it reaches local storage. */
export function stripLockedSettings(
  patch: Partial<Settings>,
  locked: readonly (keyof Settings)[],
): Partial<Settings> {
  if (locked.length === 0) return patch;
  const allowed: Partial<Settings> = { ...patch };
  for (const key of locked) delete allowed[key];
  return allowed;
}

/** Lock the master switch when the kill switch is active. */
export function applyKillSwitchLock(state: ManagedPolicyState): ManagedPolicyState {
  if (state.policy.killSwitch !== true || state.locked.includes('enabled')) return state;
  return { ...state, locked: [...state.locked, 'enabled'] };
}

