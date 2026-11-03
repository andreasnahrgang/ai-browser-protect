/**
 * Settings schema: the single place that turns an arbitrary stored record into
 * a valid {@link Settings} value. Every context (popup, options, content
 * script, background) reads settings through {@link parseSettings}, so this
 * module is deliberately free of storage I/O — `storage.ts` owns reading and
 * writing the record, this file owns what the record may contain.
 */

import {
  isCancelDetectionBehavior,
  isEntrySource,
  NER_PROVIDER_MODES,
  REPLACEMENT_MODES,
  SENSITIVITY_MODES,
  THEME_SETTINGS,
  type AllowlistEntry,
  type BlocklistEntry,
  type LocalAiUnloadTimeoutMs,
  type NerModelKey,
  type Settings,
} from '../protocol/settings-types';

import {
  GROUP_DEFAULT_ON,
  GROUP_NAMES,
  isEntityType,
  type GroupName,
} from '../protocol/entity-types';

import {
  MAX_CACHE_AGE_HOURS,
  MAX_SYNC_INTERVAL_MINUTES,
  type CompanySecretsConfig,
} from '../protocol/company-secrets';
import {
  DEFAULT_CURATED_URLS,
  DEFAULT_SETTINGS,
  LOCAL_AI_UNLOAD_TIMEOUT_CHOICES,
} from '../protocol/constants';
import {
  isCatalogNerModelKey,
  isNerWebGpuDtype,
  runtimeNerModelKey,
} from '../protocol/ner-catalog';
import { isAllowlistEntry } from '../protocol/allowlist-validation';

function normalizeGroupsEnabled(raw: unknown): Record<GroupName, boolean> {
  const base: Record<GroupName, boolean> = {} as Record<GroupName, boolean>;
  for (const group of GROUP_NAMES) {
    const stored =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[group] : undefined;
    base[group] = typeof stored === 'boolean' ? stored : GROUP_DEFAULT_ON[group];
  }
  return base;
}

/**
 * Validate the enterprise company-secrets sub-object. Stored settings can be
 * anything a user (or a buggy extension version) wrote, and values like a
 * zero or negative sync interval would create a hot alarm loop.
 */
function normalizeCompanySecretsConfig(raw: unknown): CompanySecretsConfig {
  const base: CompanySecretsConfig = { ...DEFAULT_SETTINGS.companySecrets };
  if (!raw || typeof raw !== 'object') return base;
  const candidate = raw as Partial<CompanySecretsConfig>;
  if (typeof candidate.enabled === 'boolean') base.enabled = candidate.enabled;
  if (typeof candidate.fallbackToCache === 'boolean')
    base.fallbackToCache = candidate.fallbackToCache;
  if (
    typeof candidate.syncIntervalMinutes === 'number' &&
    Number.isFinite(candidate.syncIntervalMinutes) &&
    candidate.syncIntervalMinutes >= 1 &&
    candidate.syncIntervalMinutes <= MAX_SYNC_INTERVAL_MINUTES
  ) {
    base.syncIntervalMinutes = candidate.syncIntervalMinutes;
  }
  if (
    typeof candidate.maxCacheAgeHours === 'number' &&
    Number.isFinite(candidate.maxCacheAgeHours) &&
    candidate.maxCacheAgeHours >= 1 &&
    candidate.maxCacheAgeHours <= MAX_CACHE_AGE_HOURS
  ) {
    base.maxCacheAgeHours = candidate.maxCacheAgeHours;
  }
  return base;
}

function normalizeGroupSensitivityPositions(raw: unknown): Partial<Record<GroupName, number>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<GroupName, number>> = {};
  for (const group of GROUP_NAMES) {
    const val = (raw as Record<string, unknown>)[group];
    if (typeof val === 'number' && val >= 0 && val <= 1) {
      result[group] = val;
    }
  }
  return result;
}

export function isLocalAiUnloadTimeoutMs(value: unknown): value is LocalAiUnloadTimeoutMs {
  return (LOCAL_AI_UNLOAD_TIMEOUT_CHOICES as readonly unknown[]).includes(value);
}

function normalizeAllowlist(raw: unknown): AllowlistEntry[] {
  return Array.isArray(raw) ? raw.filter(isAllowlistEntry) : [];
}

function normalizeBlocklist(raw: unknown): BlocklistEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is BlocklistEntry =>
      entry !== null &&
      typeof entry === 'object' &&
      typeof entry.pattern === 'string' &&
      entry.pattern.trim() !== '' &&
      (entry.scope === 'any' || isEntityType(entry.scope)) &&
      typeof entry.addedAt === 'number' &&
      isEntrySource(entry.source),
  );
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function numberInRangeOr(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && value >= min && value <= max ? value : fallback;
}

function integerInRangeOr(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}

function normalizeNerModel(value: unknown): NerModelKey {
  return isCatalogNerModelKey(value) ? runtimeNerModelKey(value) : DEFAULT_SETTINGS.nerModel;
}

function mergeCuratedUrls(stored: unknown): string[] {
  // Union the stored list with the current defaults so a chat site added in a
  // later release reaches users who already have settings. A stored array
  // otherwise shadows the defaults for good: `isSupportedPageUrl` never
  // matches the new host, so the toolbar icon stays inactive and Local AI
  // warm-up is gated off there, while the content script — matched from the
  // manifest rather than from settings — still runs.
  //
  // This only ever adds. Entries the defaults do not know about survive, so
  // additions keep working if the list becomes user-editable (#19), but
  // nothing is ever dropped: a default a user removed would come back, and a
  // host retired from DEFAULT_CURATED_URLS stays curated for everyone who
  // already has settings. Both cases need a record of which defaults a user
  // has been offered, worth adding alongside the UI that edits the list.
  const storedUrls = Array.isArray(stored)
    ? stored.filter((value): value is string => typeof value === 'string')
    : [];
  return [...new Set([...storedUrls, ...DEFAULT_CURATED_URLS])];
}

/**
 * Coerce a stored settings record into {@link Settings}.
 *
 * Every read path goes through here — cold load, the read-modify-write in
 * `saveSettings`, and each context's `storage.onChanged` adoption — so a
 * record written by another version or a buggy build cannot reach the UI or
 * the pipeline with off-contract values.
 */
export function parseSettings(raw: unknown): Settings {
  const candidate =
    raw && typeof raw === 'object'
      ? (raw as Partial<Settings> & { minConfidence?: unknown; groupThresholds?: unknown })
      : {};
  const settings = { ...DEFAULT_SETTINGS, ...candidate };
  // Inclusive [0, 1]: both popup and options sensitivity sliders have
  // min="0", so 0 is a reachable user value and must survive a reload
  // (previously it snapped back to the default, fighting the UI).
  //
  // `minConfidence` is the pre-rename key. Read it once so an existing install
  // keeps its slider position, then drop the extra key from the normalized
  // record so the next save writes only `globalSensitivityPosition`.
  const legacyPosition =
    candidate.globalSensitivityPosition !== undefined
      ? candidate.globalSensitivityPosition
      : candidate.minConfidence;
  settings.globalSensitivityPosition = numberInRangeOr(
    legacyPosition,
    0,
    1,
    DEFAULT_SETTINGS.globalSensitivityPosition,
  );
  delete (settings as { minConfidence?: unknown }).minConfidence;
  settings.enabled = booleanOr(settings.enabled, DEFAULT_SETTINGS.enabled);
  settings.debug = booleanOr(settings.debug, DEFAULT_SETTINGS.debug);
  settings.contextBoost = numberInRangeOr(
    settings.contextBoost,
    0,
    1,
    DEFAULT_SETTINGS.contextBoost,
  );
  settings.contextWindow = integerInRangeOr(
    settings.contextWindow,
    0,
    1000,
    DEFAULT_SETTINGS.contextWindow,
  );
  settings.nerProvider = oneOf(
    settings.nerProvider,
    NER_PROVIDER_MODES,
    DEFAULT_SETTINGS.nerProvider,
  );
  settings.nerModel = normalizeNerModel(settings.nerModel);
  settings.nerWebGpuDtype = isNerWebGpuDtype(settings.nerWebGpuDtype)
    ? settings.nerWebGpuDtype
    : DEFAULT_SETTINGS.nerWebGpuDtype;
  settings.sensitivityMode = oneOf(
    settings.sensitivityMode,
    SENSITIVITY_MODES,
    DEFAULT_SETTINGS.sensitivityMode,
  );
  settings.defaultReplacementMode = oneOf(
    settings.defaultReplacementMode,
    REPLACEMENT_MODES,
    DEFAULT_SETTINGS.defaultReplacementMode,
  );
  settings.identityVaultEnabled = booleanOr(
    settings.identityVaultEnabled,
    DEFAULT_SETTINGS.identityVaultEnabled,
  );
  settings.theme = oneOf(settings.theme, THEME_SETTINGS, DEFAULT_SETTINGS.theme);
  settings.clipboardInterceptEnabled = booleanOr(
    settings.clipboardInterceptEnabled,
    DEFAULT_SETTINGS.clipboardInterceptEnabled,
  );
  settings.groupsEnabled = normalizeGroupsEnabled(candidate.groupsEnabled);
  // `groupThresholds` is the pre-rename key. Read it once so an existing
  // install keeps its per-group slider positions, then drop the extra key from
  // the normalized record so the next save writes only the new name.
  const legacyGroupPositions =
    candidate.groupSensitivityPositions !== undefined
      ? candidate.groupSensitivityPositions
      : candidate.groupThresholds;
  settings.groupSensitivityPositions = normalizeGroupSensitivityPositions(legacyGroupPositions);
  delete (settings as { groupThresholds?: unknown }).groupThresholds;
  settings.companySecrets = normalizeCompanySecretsConfig(candidate.companySecrets);
  settings.allowlist = normalizeAllowlist(candidate.allowlist);
  settings.blocklist = normalizeBlocklist(candidate.blocklist);
  settings.skipCodeBlocks = booleanOr(settings.skipCodeBlocks, DEFAULT_SETTINGS.skipCodeBlocks);
  settings.cancelDetectionBehavior = isCancelDetectionBehavior(settings.cancelDetectionBehavior)
    ? settings.cancelDetectionBehavior
    : DEFAULT_SETTINGS.cancelDetectionBehavior;
  settings.localAiUnloadTimeoutMs = isLocalAiUnloadTimeoutMs(settings.localAiUnloadTimeoutMs)
    ? settings.localAiUnloadTimeoutMs
    : DEFAULT_SETTINGS.localAiUnloadTimeoutMs;
  settings.keepLocalAiLoadedWhileActive = booleanOr(
    settings.keepLocalAiLoadedWhileActive,
    DEFAULT_SETTINGS.keepLocalAiLoadedWhileActive,
  );
  settings.autoWarmLocalAiOnActiveSupportedPage = booleanOr(
    settings.autoWarmLocalAiOnActiveSupportedPage,
    DEFAULT_SETTINGS.autoWarmLocalAiOnActiveSupportedPage,
  );
  settings.curatedUrls = mergeCuratedUrls(settings.curatedUrls);
  return settings;
}
